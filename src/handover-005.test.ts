// Acceptance tests for GOAL-005 AC-1/AC-2/AC-3 (person-to-person
// handover, R-1..R-4): create/accept/show over a REAL temp git repo,
// with the APOS state snapshot injected (the real-CLI snapshot is
// proven in the live-test lab, AC-4). Every negative case must refuse
// explicitly: unknown sha at create (nothing written), double accept,
// wrong recipient, delivery sha drift (branch moved), APOS state
// changed since create. After accept, the old driver identity is
// locked out of drive mode; with no handover, drive is unchanged.
import { execFile } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  acceptHandover,
  assertDriverAllowed,
  createHandover,
  driverLock,
  formatHandover,
  handoverStorePath,
  listHandovers,
  showHandover,
  type HandoverDeps,
} from "./handover.js";
import { runHandoverCli } from "./handover-cli.js";
import { runLive } from "./index.js";
import type { CliExecutor } from "./state-reader.js";

const trackedDirs: string[] = [];
afterEach(() => {
  for (const dir of trackedDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function git(dir: string, args: readonly string[]): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    execFile("git", ["-C", dir, ...args], { encoding: "utf-8" }, (error, stdout, stderr) => {
      if (error !== null) {
        reject(new Error(`git ${args.join(" ")}: ${stderr.trim()}`));
      } else {
        resolvePromise(stdout.trim());
      }
    });
  });
}

interface Fixture {
  repo: string;
  home: string;
  notePath: string;
  base: string;
  delivery: string;
  deps: HandoverDeps;
  setAposState: (state: string) => void;
}

const NOTE = "done: half the package\nremaining: finish greet\npitfalls: exact string\n";

async function makeFixture(): Promise<Fixture> {
  const root = mkdtempSync(join(tmpdir(), "handover-005-"));
  trackedDirs.push(root);
  const repo = join(root, "repo");
  const home = join(root, "home");
  await git(root, ["init", "-q", "-b", "main", repo]);
  await git(repo, ["config", "user.email", "t@example.com"]);
  await git(repo, ["config", "user.name", "T"]);
  writeFileSync(join(repo, "greet.mjs"), "export const greet = () => 'hello';\n");
  await git(repo, ["add", "-A"]);
  await git(repo, ["commit", "-qm", "base"]);
  const base = await git(repo, ["rev-parse", "HEAD"]);
  writeFileSync(join(repo, "greet.mjs"), "// worker1 half\nexport const greet = () => 'hello';\n");
  await git(repo, ["add", "-A"]);
  await git(repo, ["commit", "-qm", "worker1 half"]);
  const delivery = await git(repo, ["rev-parse", "HEAD"]);
  const notePath = join(root, "note.md");
  writeFileSync(notePath, NOTE);
  let aposState = "GOAL-001 executing\nWP-MAIN pending";
  return {
    repo,
    home,
    notePath,
    base,
    delivery,
    deps: {
      homeDir: home,
      readAposState: async () => aposState,
      now: () => new Date("2026-12-10T08:00:00.000Z"),
    },
    setAposState: (state) => {
      aposState = state;
    },
  };
}

function createInput(f: Fixture) {
  return {
    repoPath: f.repo,
    goalId: "GOAL-001",
    packageId: "WP-MAIN",
    from: "worker1",
    to: "worker2",
    notePath: f.notePath,
    baseCommit: f.base,
  };
}

describe("AC-1 (GOAL-005): handover create records a verified transfer outside the repo", () => {
  it("create writes a full record, readable by show, stored append-only outside the repo", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    expect(record.id).toMatch(/^HO-[0-9a-f]{8}-GOAL-001-1$/);
    expect(record.from).toBe("worker1");
    expect(record.to).toBe("worker2");
    expect(record.baseCommit).toBe(f.base);
    expect(record.deliveryCommit).toBe(f.delivery);
    expect(record.branch).toBe("main");
    expect(record.note).toBe(NOTE);
    expect(record.aposStateHash).toMatch(/^[0-9a-f]{64}$/);
    expect(record.status).toBe("pending");
    const store = handoverStorePath(f.repo, "GOAL-001", f.home);
    expect(store.startsWith(f.home)).toBe(true);
    expect(store.startsWith(f.repo)).toBe(false);
    expect(existsSync(store)).toBe(true);
    expect(showHandover(record.id, f.deps).id).toBe(record.id);
  });

  it("create with a sha that is not in git refuses and writes nothing", async () => {
    const f = await makeFixture();
    await expect(
      createHandover(
        { ...createInput(f), deliveryCommit: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef" },
        f.deps,
      ),
    ).rejects.toThrow(/does not exist as a commit/);
    expect(listHandovers(f.repo, "GOAL-001", f.home)).toEqual([]);
    expect(existsSync(handoverStorePath(f.repo, "GOAL-001", f.home))).toBe(false);
  });

  it("create refuses same-person, missing note and empty note", async () => {
    const f = await makeFixture();
    await expect(
      createHandover({ ...createInput(f), to: "worker1" }, f.deps),
    ).rejects.toThrow(/not to yourself/);
    await expect(
      createHandover({ ...createInput(f), notePath: join(f.repo, "nope.md") }, f.deps),
    ).rejects.toThrow(/cannot read note/);
    const empty = join(f.repo, "empty.md");
    writeFileSync(empty, "  \n");
    await expect(
      createHandover({ ...createInput(f), notePath: empty }, f.deps),
    ).rejects.toThrow(/is empty/);
    expect(listHandovers(f.repo, "GOAL-001", f.home)).toEqual([]);
  });
});

describe("AC-2 (GOAL-005): accept verifies, locks the old driver, negatives are explicit", () => {
  it("accept by the named recipient succeeds once and locks the old driver", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    const accepted = await acceptHandover(record.id, "worker2", f.deps);
    expect(accepted.status).toBe("accepted");
    expect(accepted.acceptedBy).toBe("worker2");
    // Append-only: create line untouched, accept is a second line.
    const lines = readFileSync(handoverStorePath(f.repo, "GOAL-001", f.home), "utf-8")
      .trim()
      .split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0] as string).type).toBe("created");
    expect(JSON.parse(lines[1] as string).type).toBe("accepted");
    expect(driverLock(f.repo, "GOAL-001", f.home)?.holder).toBe("worker2");
    expect(() =>
      assertDriverAllowed(f.repo, "GOAL-001", "worker1", f.home),
    ).toThrow(/locked out/);
    expect(() => assertDriverAllowed(f.repo, "GOAL-001", undefined, f.home)).toThrow(
      /locked out/,
    );
    expect(() =>
      assertDriverAllowed(f.repo, "GOAL-001", "worker2", f.home),
    ).not.toThrow();
  });

  it("double accept and wrong recipient refuse explicitly", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    await expect(acceptHandover(record.id, "worker3", f.deps)).rejects.toThrow(
      /addressed to "worker2", not "worker3"/,
    );
    await acceptHandover(record.id, "worker2", f.deps);
    await expect(acceptHandover(record.id, "worker2", f.deps)).rejects.toThrow(
      /already accepted.*once only/,
    );
    await expect(acceptHandover("HO-nope", "worker2", f.deps)).rejects.toThrow(
      /no handover record/,
    );
  });

  it("accept refuses when the delivery branch moved since create (sha drift)", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    writeFileSync(join(f.repo, "greet.mjs"), "// moved on\n");
    await git(f.repo, ["add", "-A"]);
    await git(f.repo, ["commit", "-qm", "someone moved the branch"]);
    await expect(acceptHandover(record.id, "worker2", f.deps)).rejects.toThrow(
      /delivery sha drifted/,
    );
    expect(showHandover(record.id, f.deps).status).toBe("pending");
  });

  it("accept refuses when APOS state changed since create", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    f.setAposState("GOAL-001 executing\nWP-MAIN red attempts 1");
    await expect(acceptHandover(record.id, "worker2", f.deps)).rejects.toThrow(
      /APOS state .* changed since create/,
    );
    // Whitespace-only differences are NOT drift (normalised hash).
    f.setAposState("  GOAL-001 executing  \n\nWP-MAIN pending\n");
    const accepted = await acceptHandover(record.id, "worker2", f.deps);
    expect(accepted.status).toBe("accepted");
  });

  it("no handover = no lock: any driver identity (or none) is allowed", async () => {
    const f = await makeFixture();
    expect(driverLock(f.repo, "GOAL-001", f.home)).toBeNull();
    expect(() => assertDriverAllowed(f.repo, "GOAL-001", undefined, f.home)).not.toThrow();
    expect(() => assertDriverAllowed(f.repo, "GOAL-001", "anyone", f.home)).not.toThrow();
  });
});

describe("AC-3 (GOAL-005): show prints record + note, read-only", () => {
  it("formatHandover carries from/to/goal/package/sha/note/accept status", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    const before = readFileSync(handoverStorePath(f.repo, "GOAL-001", f.home), "utf-8");
    const text = formatHandover(showHandover(record.id, f.deps));
    for (const needle of [
      record.id,
      "worker1",
      "worker2",
      "GOAL-001",
      "WP-MAIN",
      f.base,
      f.delivery,
      "done: half the package",
      "remaining: finish greet",
      "pitfalls: exact string",
      "pending",
    ]) {
      expect(text).toContain(needle);
    }
    expect(readFileSync(handoverStorePath(f.repo, "GOAL-001", f.home), "utf-8")).toBe(before);
  });

  it("CLI create/accept/show round-trips through runHandoverCli", async () => {
    const f = await makeFixture();
    const printed: string[] = [];
    const deps = { ...f.deps, print: (line: string) => printed.push(line) };
    const created = await runHandoverCli(
      [
        "create",
        "--repo", f.repo,
        "--goal", "GOAL-001",
        "--package", "WP-MAIN",
        "--from", "worker1",
        "--to", "worker2",
        "--note", f.notePath,
        "--base", f.base,
      ],
      deps,
    );
    expect(printed.join("\n")).toContain(`handover created: ${created.id}`);
    const shown = await runHandoverCli(["show", created.id], deps);
    expect(shown.id).toBe(created.id);
    const accepted = await runHandoverCli(["accept", created.id, "--as", "worker2"], deps);
    expect(accepted.status).toBe("accepted");
    expect(printed.join("\n")).toContain("locked out");
    await expect(runHandoverCli(["bogus"], deps)).rejects.toThrow(/unknown subcommand/);
  });
});

describe("AC-2 (GOAL-005): drive mode refuses the old driver after accept", () => {
  it("runLive --drive --as worker1 throws after accept; --as worker2 drives", async () => {
    const f = await makeFixture();
    const record = await createHandover(createInput(f), f.deps);
    await acceptHandover(record.id, "worker2", f.deps);
    // Fake APOS CLI executor with recorded fixtures (live-runner pattern).
    const fixturesDir = join(process.cwd(), "src", "test-fixtures");
    const fixture = (name: string) => readFileSync(join(fixturesDir, name), "utf-8");
    const executor: CliExecutor = async (args) => {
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
      return { stdout, stderr: "", exitCode: 0 };
    };
    const printed: string[] = [];
    const options = { executor, homeDir: f.home, print: (l: string) => printed.push(l) };
    await expect(
      runLive(["--repo", f.repo, "--goal", "GOAL-001", "--drive", "--as", "worker1"], options),
    ).rejects.toThrow(/drive refused.*locked out/);
    const result = await runLive(
      ["--repo", f.repo, "--goal", "GOAL-001", "--drive", "--as", "worker2"],
      options,
    );
    expect(result.goalId).toBe("GOAL-001");
    expect(printed.join("\n")).toContain("drive: driver worker2");
  });
});
