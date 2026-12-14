package main

import (
	"runtime"
	"strings"
	"testing"
)

func TestAvailableFileRoots(t *testing.T) {
	roots := availableFileRoots()
	if len(roots) == 0 {
		t.Fatal("expected at least one file root")
	}
	if runtime.GOOS == "windows" {
		found := false
		for _, root := range roots {
			if strings.HasSuffix(strings.ToLower(root.Path), ":\\") {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("expected a Windows drive root: %#v", roots)
		}
	}
}
