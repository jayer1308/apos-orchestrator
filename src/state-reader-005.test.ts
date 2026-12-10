// GOAL-005: APOS beta.2 `inbox --json` exits 3 (needs a Human) while
// printing valid JSON when an item awaits approval. The state reader
// must accept exit 3 with parseable stdout instead of failing the
// whole read — otherwise drive mode dies at the first human gate.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readGoalState, type CliExecutor } from "./state-reader.js";

const fixturesDir = fileURLToPath(new URL("./test-fixtures/", import.meta.url));
const fixture = (name: string) => readFileSync(join(fixturesDir, name), "utf-8");

function executorWithInboxExit(exitCode: number): CliExecutor {
  return async (args) => {
    let stdout: string | undefined;
    if (args.includes("inbox")) stdout = fixture("inbox.json");
    else if (args.includes("plan")) stdout = fixture("plan.json");
    else if (args.includes("goal") && args.includes("list")) stdout = fixture("goal-list.txt");
    else if (args.includes("goal") && args.includes("show")) {
      stdout = fixture("goal-show-GOAL-001.txt");
    } else if (args.includes("metrics")) stdout = fixture("metrics-show-GOAL-001.json");
    else if (args.includes("package")) {
      stdout = JSON.stringify({ "WP-MAIN": { status: "pending", attempts: 0 } });
    }
    if (stdout === undefined) throw new Error(`unexpected APOS call: ${args.join(" ")}`);
    return { stdout, stderr: "", exitCode: args.includes("inbox") ? exitCode : 0 };
  };
}

describe("GOAL-005: state reader accepts APOS exit 3 (needs human) with valid output", () => {
  it("inbox exit 3 with JSON still reads the goal state", async () => {
    const state = await readGoalState("/tmp/sample", "GOAL-001", executorWithInboxExit(3));
    expect(state.goalId).toBe("GOAL-001");
    expect(state.status).toBe("executing");
  });

  it("inbox exit 1 still throws", async () => {
    await expect(
      readGoalState("/tmp/sample", "GOAL-001", executorWithInboxExit(1)),
    ).rejects.toThrow(/inbox: APOS CLI exited with code 1/);
  });
});
