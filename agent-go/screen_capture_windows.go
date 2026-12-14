//go:build windows

package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/jpeg"
	"math"
	"unsafe"

	"golang.org/x/image/draw"
	"golang.org/x/sys/windows"
)

var (
	screenUser32                     = windows.NewLazySystemDLL("user32.dll")
	screenGdi32                      = windows.NewLazySystemDLL("gdi32.dll")
	procScreenSetProcessDpiAwareness = screenUser32.NewProc("SetProcessDpiAwarenessContext")
	procScreenSetProcessDPIAware     = screenUser32.NewProc("SetProcessDPIAware")
	procScreenGetDC                  = screenUser32.NewProc("GetDC")
	procScreenReleaseDC              = screenUser32.NewProc("ReleaseDC")
	procScreenGetSystemMetrics       = screenUser32.NewProc("GetSystemMetrics")
	procScreenCreateCompatibleDC     = screenGdi32.NewProc("CreateCompatibleDC")
	procScreenCreateBitmap           = screenGdi32.NewProc("CreateCompatibleBitmap")
	procScreenSelectObject           = screenGdi32.NewProc("SelectObject")
	procScreenBitBlt                 = screenGdi32.NewProc("BitBlt")
	procScreenGetDIBits              = screenGdi32.NewProc("GetDIBits")
	procScreenDeleteObject           = screenGdi32.NewProc("DeleteObject")
	procScreenDeleteDC               = screenGdi32.NewProc("DeleteDC")
)

const (
	screenSMXVirtualScreen  = 76
	screenSMYVirtualScreen  = 77
	screenSMCXVirtualScreen = 78
	screenSMCYVirtualScreen = 79
	screenSRCCOPY           = 0x00CC0020
	screenCAPTUREBLT        = 0x40000000
	screenDIBRGBColors      = 0
)

type screenBitmapInfoHeader struct {
	Size          uint32
	Width         int32
	Height        int32
	Planes        uint16
	BitCount      uint16
	Compression   uint32
	SizeImage     uint32
	XPelsPerMeter int32
	YPelsPerMeter int32
	ClrUsed       uint32
	ClrImportant  uint32
}

type screenRGBQuad struct {
	Blue     byte
	Green    byte
	Red      byte
	Reserved byte
}

type screenBitmapInfo struct {
	Header screenBitmapInfoHeader
	Colors [1]screenRGBQuad
}

// DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 is the pseudo-handle -4.
const screenDPIAwarenessPerMonitorV2 = ^uintptr(3)

func enableScreenDPIAwareness() {
	if procScreenSetProcessDpiAwareness.Find() == nil {
		result, _, _ := procScreenSetProcessDpiAwareness.Call(screenDPIAwarenessPerMonitorV2)
		if result != 0 {
			return
		}
	}
	// Fallback for Windows versions before the Per-Monitor V2 API.
	procScreenSetProcessDPIAware.Call()
}

func screenMetric(index int) int {
	value, _, _ := procScreenGetSystemMetrics.Call(uintptr(index))
	return int(int32(value))
}

func resizeScreenImage(source *image.RGBA, maxPixels, maxLongSide, maxShortSide int) *image.RGBA {
	width := source.Bounds().Dx()
	height := source.Bounds().Dy()
	if width <= 0 || height <= 0 {
		return source
	}
	longSide := width
	shortSide := height
	if height > width {
		longSide = height
		shortSide = width
	}
	scale := 1.0
	if maxPixels > 0 && width*height > maxPixels {
		scale = math.Sqrt(float64(maxPixels) / float64(width*height))
	}
	if maxLongSide > 0 && float64(longSide)*scale > float64(maxLongSide) {
		scale *= float64(maxLongSide) / (float64(longSide) * scale)
	}
	if maxShortSide > 0 && float64(shortSide)*scale > float64(maxShortSide) {
		scale *= float64(maxShortSide) / (float64(shortSide) * scale)
	}
	targetWidth := int(float64(width) * scale)
	targetHeight := int(float64(height) * scale)
	if targetWidth < 1 {
		targetWidth = 1
	}
	if targetHeight < 1 {
		targetHeight = 1
	}
	if targetWidth == width && targetHeight == height {
		return source
	}
	target := image.NewRGBA(image.Rect(0, 0, targetWidth, targetHeight))
	draw.CatmullRom.Scale(target, target.Bounds(), source, source.Bounds(), draw.Over, nil)
	return target
}

func collectPlatformScreenCapture() (screenCaptureSnapshot, error) {
	enableScreenDPIAwareness()
	left := screenMetric(screenSMXVirtualScreen)
	top := screenMetric(screenSMYVirtualScreen)
	width := screenMetric(screenSMCXVirtualScreen)
	height := screenMetric(screenSMCYVirtualScreen)
	if width <= 0 || height <= 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("无法获取屏幕尺寸")
	}
	screenDC, _, _ := procScreenGetDC.Call(0)
	if screenDC == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("获取屏幕设备上下文失败")
	}
	defer procScreenReleaseDC.Call(0, screenDC)
	memoryDC, _, _ := procScreenCreateCompatibleDC.Call(screenDC)
	if memoryDC == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("创建屏幕内存上下文失败")
	}
	defer procScreenDeleteDC.Call(memoryDC)
	bitmap, _, _ := procScreenCreateBitmap.Call(screenDC, uintptr(width), uintptr(height))
	if bitmap == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("创建屏幕位图失败")
	}
	defer procScreenDeleteObject.Call(bitmap)
	oldObject, _, _ := procScreenSelectObject.Call(memoryDC, bitmap)
	if oldObject == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("选择屏幕位图失败")
	}
	defer procScreenSelectObject.Call(memoryDC, oldObject)
	copied, _, copyErr := procScreenBitBlt.Call(memoryDC, 0, 0, uintptr(width), uintptr(height), screenDC, uintptr(left), uintptr(top), screenSRCCOPY|screenCAPTUREBLT)
	if copied == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("复制屏幕画面失败: %v", copyErr)
	}
	pixels := make([]byte, width*height*4)
	info := screenBitmapInfo{}
	info.Header.Size = uint32(unsafe.Sizeof(info.Header))
	info.Header.Width = int32(width)
	info.Header.Height = int32(-height)
	info.Header.Planes = 1
	info.Header.BitCount = 32
	info.Header.Compression = 0
	result, _, getErr := procScreenGetDIBits.Call(memoryDC, bitmap, 0, uintptr(height), uintptr(unsafe.Pointer(&pixels[0])), uintptr(unsafe.Pointer(&info)), screenDIBRGBColors)
	if result == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("读取屏幕像素失败: %v", getErr)
	}
	source := image.NewRGBA(image.Rect(0, 0, width, height))
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			sourceOffset := y*source.Stride + x*4
			targetOffset := source.PixOffset(x, y)
			source.Pix[targetOffset] = pixels[sourceOffset+2]
			source.Pix[targetOffset+1] = pixels[sourceOffset+1]
			source.Pix[targetOffset+2] = pixels[sourceOffset]
			source.Pix[targetOffset+3] = 255
		}
	}
	captured := resizeScreenImage(source, 5_200_000, 3840, 2160)
	var buffer bytes.Buffer
	if err := jpeg.Encode(&buffer, captured, &jpeg.Options{Quality: 92}); err != nil {
		return screenCaptureSnapshot{}, fmt.Errorf("编码屏幕截图失败: %w", err)
	}
	return screenCaptureSnapshot{
		Format: "jpeg", Width: captured.Bounds().Dx(), Height: captured.Bounds().Dy(),
		SourceWidth: width, SourceHeight: height,
		ImageBase64: base64.StdEncoding.EncodeToString(buffer.Bytes()),
	}, nil
}
