package main

import (
	"os"
	"runtime"
	"sort"
	"strings"
)

type fileRoot struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

func availableFileRoots() []fileRoot {
	roots := make([]fileRoot, 0, 8)
	seen := make(map[string]bool)
	add := func(name, path string) {
		path = strings.TrimSpace(path)
		if path == "" || seen[strings.ToLower(path)] {
			return
		}
		info, err := os.Stat(path)
		if err != nil || !info.IsDir() {
			return
		}
		seen[strings.ToLower(path)] = true
		roots = append(roots, fileRoot{Name: name, Path: path})
	}
	if runtime.GOOS == "windows" {
		for drive := 'A'; drive <= 'Z'; drive++ {
			letter := string(drive) + ":"
			add(letter, letter+`\`)
		}
	} else {
		add("根目录", "/")
		for _, base := range []string{"/Volumes", "/mnt", "/media"} {
			entries, err := os.ReadDir(base)
			if err != nil {
				continue
			}
			for _, entry := range entries {
				if entry.IsDir() {
					add(entry.Name(), base+"/"+entry.Name())
				}
			}
		}
	}
	sort.SliceStable(roots, func(left, right int) bool {
		return strings.ToLower(roots[left].Name) < strings.ToLower(roots[right].Name)
	})
	return roots
}
