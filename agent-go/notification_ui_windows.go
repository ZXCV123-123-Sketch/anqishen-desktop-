package main

import (
	"encoding/base64"
	"fmt"
	"os/exec"
	"strings"
	"unicode/utf16"
)

func showWpfNotification(title, message, priority string) error {
	titleEncoded := base64.StdEncoding.EncodeToString([]byte(title))
	messageEncoded := base64.StdEncoding.EncodeToString([]byte(message))
	palette := notificationPaletteForPriority(priority)
	script := `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
$title = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__TITLE_B64__'))
$message = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__MESSAGE_B64__'))
[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        ShowInTaskbar="False" Topmost="True" ResizeMode="NoResize"
        Width="380" MinHeight="140" MaxHeight="430" SizeToContent="Height" WindowStartupLocation="CenterScreen" UseLayoutRounding="True" SnapsToDevicePixels="True"
        FontFamily="Microsoft YaHei UI">
  <Border CornerRadius="8" Background="#FFFFFF" BorderBrush="__OUTER_BORDER__" BorderThickness="1">
    <Border.Effect>
      <DropShadowEffect BlurRadius="20" ShadowDepth="4" Opacity="0.18" Color="#1A314D"/>
    </Border.Effect>
    <Grid>
      <Grid.RowDefinitions>
        <RowDefinition Height="34"/>
        <RowDefinition Height="*"/>
        <RowDefinition Height="42"/>
      </Grid.RowDefinitions>
      <Border Grid.Row="0" CornerRadius="8,8,0,0">
        <Border.Background>
          <LinearGradientBrush StartPoint="0,0" EndPoint="0,1">
            <GradientStop Color="__HEADER_BG__" Offset="0"/>
            <GradientStop Color="__HEADER_FADE__" Offset="1"/>
          </LinearGradientBrush>
        </Border.Background>
        <Grid x:Name="HeaderArea" Margin="16,0,16,0">
          <TextBlock x:Name="TitleText" VerticalAlignment="Center"
                     Foreground="__TITLE_FG__" FontSize="11.5" FontWeight="SemiBold"/>
        </Grid>
      </Border>
      <ScrollViewer Grid.Row="1" MaxHeight="270" VerticalScrollBarVisibility="Auto" HorizontalScrollBarVisibility="Disabled">
        <TextBlock x:Name="MessageText" Margin="16,12,16,10"
                   Foreground="__MESSAGE_FG__" FontSize="16" FontWeight="SemiBold"
                   TextWrapping="Wrap" VerticalAlignment="Center"/>
      </ScrollViewer>
      <Border Grid.Row="2" Background="__FOOTER_BG__" CornerRadius="0,0,8,8">
        <Grid Margin="0,0,14,0">
          <Button x:Name="CloseButton" Content="确定" Width="74" Height="29"
                  HorizontalAlignment="Right" VerticalAlignment="Center"
                  Foreground="__BUTTON_FG__" Background="#FFFFFF" BorderThickness="0"
                  FontSize="11" Cursor="Hand">
            <Button.Template>
              <ControlTemplate TargetType="Button">
                <Border Background="{TemplateBinding Background}" BorderBrush="__BUTTON_BORDER__" BorderThickness="1" CornerRadius="3">
                  <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                </Border>
              </ControlTemplate>
            </Button.Template>
          </Button>
        </Grid>
      </Border>
    </Grid>
  </Border>
</Window>
"@
$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)
$window.FindName('TitleText').Text = $title
$window.FindName('MessageText').Text = $message
$window.FindName('CloseButton').Add_Click({ $window.Close() })
$window.FindName('HeaderArea').Add_MouseLeftButtonDown({ $window.DragMove() })
$window.ShowDialog() | Out-Null
`
	script = strings.ReplaceAll(script, "__OUTER_BORDER__", palette.OuterBorder)
	script = strings.ReplaceAll(script, "__HEADER_BG__", palette.HeaderBackground)
	script = strings.ReplaceAll(script, "__HEADER_FADE__", palette.HeaderFade)
	script = strings.ReplaceAll(script, "__TITLE_FG__", palette.TitleForeground)
	script = strings.ReplaceAll(script, "__MESSAGE_FG__", palette.MessageForeground)
	script = strings.ReplaceAll(script, "__FOOTER_BG__", palette.FooterBackground)
	script = strings.ReplaceAll(script, "__BUTTON_FG__", palette.ButtonForeground)
	script = strings.ReplaceAll(script, "__BUTTON_BORDER__", palette.ButtonBorder)
	script = strings.ReplaceAll(script, "__TITLE_B64__", titleEncoded)
	script = strings.ReplaceAll(script, "__MESSAGE_B64__", messageEncoded)
	encoded := utf16.Encode([]rune(script))
	bytes := make([]byte, len(encoded)*2)
	for index, value := range encoded {
		bytes[index*2] = byte(value)
		bytes[index*2+1] = byte(value >> 8)
	}
	encodedCommand := base64.StdEncoding.EncodeToString(bytes)
	command := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", encodedCommand)
	output, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("WPF 通知显示失败: %w %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}
