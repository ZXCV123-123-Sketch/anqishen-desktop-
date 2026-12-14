package main

import "strings"

type notificationPalette struct {
	OuterBorder, HeaderBackground, HeaderFade, HeaderBorder, TitleForeground string
	MessageForeground, FooterBackground, ButtonForeground, ButtonBorder      string
}

func notificationPaletteForPriority(priority string) notificationPalette {
	base := notificationPalette{OuterBorder: "#AEB9C7", HeaderBackground: "#F2F4F7", HeaderFade: "#FFFFFF", HeaderBorder: "#D7DEE7", TitleForeground: "#69737F", MessageForeground: "#2F65B0", FooterBackground: "#FBFCFE", ButtonForeground: "#2F65B0", ButtonBorder: "#78A8EA"}
	switch strings.ToLower(strings.TrimSpace(priority)) {
	case "important":
		base.HeaderBackground = "#FFE8BF"
		base.HeaderFade = "#FFFFFF"
		base.HeaderBorder = "#E8A23D"
		base.TitleForeground = "#9A5A08"
	case "urgent":
		base.HeaderBackground = "#FFD6D6"
		base.HeaderFade = "#FFFFFF"
		base.HeaderBorder = "#E46B6B"
		base.TitleForeground = "#A51D1D"
	}
	return base
}
