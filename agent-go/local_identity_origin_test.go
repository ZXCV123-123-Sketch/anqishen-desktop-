package main

import "testing"

func TestIsAllowedLocalOrigin(t *testing.T) {
	cases := []struct {
		name      string
		origin    string
		serverURL string
		want      bool
	}{
		{name: "loopback dev server", origin: "http://127.0.0.1:5173", want: true},
		{name: "localhost", origin: "http://localhost:5173", want: true},
		{name: "lan console", origin: "http://192.168.2.163:8787", want: true},
		{name: "ten dot network", origin: "http://10.0.0.5:8787", want: true},
		{name: "private 172 network", origin: "http://172.16.5.5:8787", want: true},
		{name: "null origin", origin: "null", want: true},
		{name: "configured server origin", origin: "https://office.example.com", serverURL: "https://office.example.com/", want: true},
		{name: "public internet origin", origin: "https://evil.example.com", want: false},
		{name: "public ip origin", origin: "http://8.8.8.8:8787", want: false},
		{name: "non http scheme", origin: "ftp://192.168.1.2", want: false},
		{name: "empty origin", origin: "", want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := isAllowedLocalOrigin(tc.origin, tc.serverURL); got != tc.want {
				t.Fatalf("isAllowedLocalOrigin(%q, %q) = %v, want %v", tc.origin, tc.serverURL, got, tc.want)
			}
		})
	}
}