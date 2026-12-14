package main

import "testing"

func TestNotificationPaletteColorsOnlyHeaderByPriority(t *testing.T) {
	normal := notificationPaletteForPriority("normal")
	important := notificationPaletteForPriority("important")
	urgent := notificationPaletteForPriority("urgent")
	if normal.HeaderBackground == important.HeaderBackground || important.HeaderBackground == urgent.HeaderBackground || normal.HeaderBackground == urgent.HeaderBackground {
		t.Fatalf("notification header colors are not distinct: normal=%s important=%s urgent=%s", normal.HeaderBackground, important.HeaderBackground, urgent.HeaderBackground)
	}
	if important.TitleForeground != "#9A5A08" || urgent.TitleForeground != "#A51D1D" {
		t.Fatalf("unexpected title colors: important=%s urgent=%s", important.TitleForeground, urgent.TitleForeground)
	}
	if important.MessageForeground != normal.MessageForeground || urgent.MessageForeground != normal.MessageForeground {
		t.Fatalf("message body should remain normal color: normal=%s important=%s urgent=%s", normal.MessageForeground, important.MessageForeground, urgent.MessageForeground)
	}
}
