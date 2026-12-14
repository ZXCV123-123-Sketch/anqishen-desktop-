package main

import "testing"

func TestEffectiveUSBModeUsesFirstRestrictivePolicy(t *testing.T) {
	payload := map[string]any{
		"policies": []any{
			map[string]any{"rules": map[string]any{"usbMode": "off"}},
			map[string]any{"rules": map[string]any{"usbMode": "readonly"}},
			map[string]any{"rules": map[string]any{"usbMode": "blocked"}},
		},
	}
	if mode := effectiveUSBMode(payload); mode != "readonly" {
		t.Fatalf("expected readonly, got %s", mode)
	}
}

func TestCollectSimulatedUSBDrives(t *testing.T) {
	t.Setenv("AGENT_USB_TEST_DRIVES_JSON", `[{"letter":"E:","label":"TESTUSB","serial":"ABCD1234"}]`)
	drives, err := collectUSBDrives()
	if err != nil {
		t.Fatal(err)
	}
	if len(drives) != 1 || drives[0].Letter != "E:" || drives[0].Serial != "ABCD1234" {
		t.Fatalf("unexpected drives: %#v", drives)
	}
}

func TestUSBEnforcementCanBeDisabled(t *testing.T) {
	t.Setenv("AGENT_USB_ENFORCEMENT", "0")
	if usbEnforcementEnabled() {
		t.Fatal("expected enforcement to be disabled")
	}
}
