package main

import (
	"context"
	"testing"
)

func TestEffectivePrintRule(t *testing.T) {
	payload := map[string]any{"policies": []any{
		map[string]any{"id": "p1", "rules": map[string]any{"printMode": "allow"}},
		map[string]any{"id": "p2", "rules": map[string]any{"printMode": "blocked"}},
	}}
	rule := effectivePrintRule(payload)
	if rule.PolicyID != "p2" || rule.Mode != "blocked" {
		t.Fatalf("unexpected rule: %#v", rule)
	}
}

func TestCollectSimulatedPrintJobs(t *testing.T) {
	t.Setenv("AGENT_PRINT_TEST_JOBS_JSON", `[{"jobId":7,"document":"secret.docx","printer":"TestPrinter","totalPages":2}]`)
	jobs, err := collectPrintJobs(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(jobs) != 1 || jobs[0].Document != "secret.docx" || jobs[0].JobID != 7 {
		t.Fatalf("unexpected jobs: %#v", jobs)
	}
}
