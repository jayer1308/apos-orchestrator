// Acceptance tests for GOAL-005 AC-5 (R-6): ORCHESTRATOR.md and
// README document handover create/accept/show, the APOS boundary
// (#189 — handover belongs to orchestration, APOS does not record the
// transfer) and the relation to the existing `--handover <sha>` flag.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function readDoc(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), "utf-8");
}

describe("AC-5 (GOAL-005): docs describe person-to-person handover", () => {
  it("ORCHESTRATOR.md documents handover create/accept/show", () => {
    const doc = readDoc("ORCHESTRATOR.md");
    expect(doc).toContain("handover create");
    expect(doc).toContain("handover accept");
    expect(doc).toContain("handover show");
    expect(doc).toContain("done/remaining/pitfalls");
  });

  it("ORCHESTRATOR.md states the APOS boundary (#189) without promising APOS records the transfer", () => {
    const doc = readDoc("ORCHESTRATOR.md");
    expect(doc).toContain("APOS#189");
    expect(doc.toLowerCase()).toMatch(/thuộc về\s+\*\*orchestration\*\*|thuộc orchestration/);
    expect(doc).not.toMatch(/APOS ghi nhận chuyển giao(?!.*không)/);
  });

  it("ORCHESTRATOR.md distinguishes handover commands from --handover <sha>", () => {
    const doc = readDoc("ORCHESTRATOR.md");
    expect(doc).toContain("--handover <sha>");
    expect(doc).toContain("--as");
  });

  it("README mentions the handover commands and #189", () => {
    const doc = readDoc("README.md");
    expect(doc).toContain("handover create");
    expect(doc).toContain("handover accept");
    expect(doc).toContain("handover show");
    expect(doc).toContain("APOS#189");
  });
});
