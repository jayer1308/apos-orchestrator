// Person-to-person handover (GOAL-005, R-1..R-4): the orchestration
// layer owns handover — APOS deliberately does not (Kaiser1308/APOS#189;
// FactoryMesh intervention 5 showed a second worker CAN resume from
// APOS state alone, but with no transfer record and no
// done/remaining/pitfalls note). This module is that missing record:
//
//   create  worker1 records who → whom, when, goal/package, the base +
//           delivery commits (verified with git before anything is
//           written), the handover note, and a hash of the APOS state
//           (plan entry + package list) at handover time.
//   accept  only the named recipient, once; the delivery commit must
//           still be where git says it was (branch ref unchanged) and
//           the APOS state hash must still match — any drift is an
//           explicit refusal with a readable reason, never silent.
//           Accepting records the driver lock for the goal: drive mode
//           then refuses the old driver identity instead of letting two
//           drivers overwrite each other's drive-state (the known wart).
//   show    prints the record + note in full; read-only, so worker2 can
//           start from `show` + APOS state without the original brief.
//
// Storage: append-only JSON lines next to the drive-state file,
// `$HOME/.apos-orchestrator/drive-state/<sha256(abs repo path)>-<goalId>
// .handovers.jsonl` — outside the repo, survives gate worktrees.
// Accepting APPENDS an event; earlier lines are never rewritten.
// `APOS_ORCHESTRATOR_HOME` overrides the home dir (tests, lab).
//
// This is NOT the `--handover <sha>` drive flag: that hands a COMMIT to
// the gate-submit step. This hands a half-finished PACKAGE from one
// worker to another.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { resolveAposCli } from "./apos-cli.js";
import { driveStatePath } from "./drive-state.js";

/** A handover refusal with a readable reason (never a silent failure). */
export class HandoverError extends Error {}

/** One person-to-person handover record (created, maybe accepted). */
export interface HandoverRecord {
  id: string;
  repoPath: string;
  goalId: string;
  packageId: string;
  from: string;
  to: string;
  createdAt: string;
  baseCommit: string;
  deliveryCommit: string;
  /** Branch the delivery commit was on at create (null = detached). */
  branch: string | null;
  /** The done/remaining/pitfalls note, verbatim from the note file. */
  note: string;
  /** sha256 of the normalised APOS state snapshot at create. */
  aposStateHash: string;
  status: "pending" | "accepted";
  acceptedBy?: string;
  acceptedAt?: string;
}

type StoreEvent =
  | { type: "created"; record: Omit<HandoverRecord, "status" | "acceptedBy" | "acceptedAt"> }
  | { type: "accepted"; id: string; by: string; at: string };

/** Reads the APOS state snapshot text for one goal (injectable in tests). */
export type AposStateReader = (repoPath: string, goalId: string) => Promise<string>;

export interface HandoverDeps {
  /** Home dir override (defaults to $APOS_ORCHESTRATOR_HOME or os.homedir()). */
  homeDir?: string;
  /** APOS state snapshot reader (defaults to the real APOS CLI). */
  readAposState?: AposStateReader;
  /** Clock override (tests). */
  now?: () => Date;
}

/** The home dir handovers/drive-state live under. */
export function orchestratorHome(explicit?: string): string {
  if (explicit !== undefined && explicit !== "") {
    return explicit;
  }
  const fromEnv = process.env["APOS_ORCHESTRATOR_HOME"];
  if (fromEnv !== undefined && fromEnv !== "") {
    return fromEnv;
  }
  return homedir();
}

/** The append-only handover store for one project + goal. */
export function handoverStorePath(
  repoPath: string,
  goalId: string,
  homeDir?: string,
): string {
  return driveStatePath(repoPath, goalId, orchestratorHome(homeDir)).replace(
    /\.json$/,
    ".handovers.jsonl",
  );
}

function storeDir(homeDir?: string): string {
  return join(orchestratorHome(homeDir), ".apos-orchestrator", "drive-state");
}

function readEvents(path: string): StoreEvent[] {
  if (!existsSync(path)) {
    return [];
  }
  return readFileSync(path, "utf-8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as StoreEvent);
}

function appendEvent(path: string, event: StoreEvent): void {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify(event)}\n`);
}

/** Fold append-only events into records, in creation order. */
function foldRecords(events: readonly StoreEvent[]): HandoverRecord[] {
  const records = new Map<string, HandoverRecord>();
  for (const event of events) {
    if (event.type === "created") {
      records.set(event.record.id, { ...event.record, status: "pending" });
    } else {
      const record = records.get(event.id);
      if (record !== undefined) {
        record.status = "accepted";
        record.acceptedBy = event.by;
        record.acceptedAt = event.at;
      }
    }
  }
  return [...records.values()];
}

/** Every handover record for one project + goal, oldest first. */
export function listHandovers(
  repoPath: string,
  goalId: string,
  homeDir?: string,
): HandoverRecord[] {
  return foldRecords(readEvents(handoverStorePath(repoPath, goalId, homeDir)));
}

/**
 * Find one record by id, scanning the drive-state dir when the repo is
 * not given (`handover accept <id>` / `show <id>` need no repo flag).
 * Returns the record plus its store path, or null.
 */
function findHandover(
  id: string,
  deps?: HandoverDeps & { repoPath?: string; goalId?: string },
): { record: HandoverRecord; storePath: string } | null {
  const candidates: string[] = [];
  if (deps?.repoPath !== undefined && deps.goalId !== undefined) {
    candidates.push(handoverStorePath(deps.repoPath, deps.goalId, deps.homeDir));
  } else {
    const dir = storeDir(deps?.homeDir);
    if (existsSync(dir)) {
      for (const file of readdirSync(dir)) {
        if (file.endsWith(".handovers.jsonl")) {
          candidates.push(join(dir, file));
        }
      }
    }
  }
  for (const storePath of candidates) {
    const record = foldRecords(readEvents(storePath)).find((r) => r.id === id);
    if (record !== undefined) {
      return { record, storePath };
    }
  }
  return null;
}

function runGit(repoPath: string, args: readonly string[]): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    execFile(
      "git",
      ["-C", repoPath, ...args],
      { encoding: "utf-8" },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(
            new HandoverError(
              `git ${args.join(" ")} failed in ${repoPath}: ${stderr.trim() || error.message}`,
            ),
          );
        } else {
          resolvePromise(stdout.trim());
        }
      },
    );
  });
}

/** Resolve a sha to a full commit sha, refusing unknown/non-commit shas. */
async function verifyCommit(
  repoPath: string,
  sha: string,
  label: string,
): Promise<string> {
  try {
    return await runGit(repoPath, ["rev-parse", "--verify", `${sha}^{commit}`]);
  } catch {
    throw new HandoverError(
      `${label} sha "${sha}" does not exist as a commit in ${repoPath} — ` +
        "refusing to record a handover against an unverified commit; nothing was written.",
    );
  }
}

/**
 * Normalise an APOS state snapshot so unchanged state hashes equal:
 * trim each line, drop empty lines. (The snapshot itself is already
 * scoped to the one goal — see readAposStateSnapshot.)
 */
export function normaliseAposState(snapshot: string): string {
  return snapshot
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join("\n");
}

export function hashAposState(snapshot: string): string {
  return createHash("sha256").update(normaliseAposState(snapshot)).digest("hex");
}

/**
 * The default APOS state snapshot: this goal's entry from
 * `apos plan --json` plus `apos package list <goalId>`, read through
 * the real CLI. Scoped to the goal so unrelated goals changing does
 * not look like drift.
 */
export const readAposStateSnapshot: AposStateReader = async (repoPath, goalId) => {
  const cli = resolveAposCli();
  const run = (args: readonly string[]): Promise<string> =>
    new Promise((resolvePromise, reject) => {
      execFile(
        "node",
        [cli, "--repo", repoPath, ...args],
        { cwd: repoPath, encoding: "utf-8" },
        (error, stdout, stderr) => {
          if (error !== null) {
            reject(
              new HandoverError(
                `apos ${args.join(" ")} failed for ${goalId} in ${repoPath}: ` +
                  `${(stdout + stderr).trim().slice(0, 1000)}`,
              ),
            );
          } else {
            resolvePromise(stdout);
          }
        },
      );
    });
  const planRaw = await run(["plan", "--json"]);
  let planPart = planRaw;
  try {
    const plan = JSON.parse(planRaw) as { goals?: Array<{ id?: unknown }> };
    const entry = plan.goals?.find((goal) => goal.id === goalId);
    if (entry !== undefined) {
      planPart = JSON.stringify(entry);
    }
  } catch {
    // Keep the raw output; normalisation still makes it hashable.
  }
  const packages = await run(["package", "list", goalId]);
  return `${planPart}\n${packages}`;
};

/** Read the plan baseCommit from `<repo>/.apos/goals/<goal>/execution.md`. */
function readBaseCommit(repoPath: string, goalId: string): string | null {
  try {
    const content = readFileSync(
      join(repoPath, ".apos", "goals", goalId, "execution.md"),
      "utf-8",
    );
    const match = /```json\s*\n([\s\S]*?)\n```/.exec(content);
    if (match?.[1] === undefined) {
      return null;
    }
    const parsed = JSON.parse(match[1]) as Record<string, unknown>;
    return typeof parsed["baseCommit"] === "string" ? parsed["baseCommit"] : null;
  } catch {
    return null;
  }
}

export interface CreateHandoverInput {
  repoPath: string;
  goalId: string;
  packageId: string;
  from: string;
  to: string;
  /** Path to the done/remaining/pitfalls note file. */
  notePath: string;
  /** Defaults to the plan baseCommit in execution.md. */
  baseCommit?: string;
  /** Defaults to HEAD. */
  deliveryCommit?: string;
}

/**
 * Create a handover record (R-1). Verifies base + delivery commits with
 * git and reads the APOS state BEFORE writing anything: an unknown sha
 * or unreadable note/state refuses the create and writes no record.
 */
export async function createHandover(
  input: CreateHandoverInput,
  deps?: HandoverDeps,
): Promise<HandoverRecord> {
  const repoPath = resolve(input.repoPath);
  if (input.from.trim() === "" || input.to.trim() === "") {
    throw new HandoverError("handover create needs both --from <worker> and --to <worker>.");
  }
  if (input.from === input.to) {
    throw new HandoverError(
      `handover create: --from and --to are both "${input.from}" — a handover is person → person, not to yourself.`,
    );
  }
  let note: string;
  try {
    note = readFileSync(input.notePath, "utf-8");
  } catch {
    throw new HandoverError(
      `handover create: cannot read note file ${input.notePath} — nothing was written.`,
    );
  }
  if (note.trim() === "") {
    throw new HandoverError(
      `handover create: note file ${input.notePath} is empty — the note (done/remaining/pitfalls) is the point of the handover; nothing was written.`,
    );
  }
  const baseRaw = input.baseCommit ?? readBaseCommit(repoPath, input.goalId);
  if (baseRaw === null) {
    throw new HandoverError(
      `handover create: no baseCommit found in ${join(repoPath, ".apos", "goals", input.goalId, "execution.md")} — pass --base <sha> explicitly; nothing was written.`,
    );
  }
  const baseCommit = await verifyCommit(repoPath, baseRaw, "base");
  const deliveryCommit = await verifyCommit(
    repoPath,
    input.deliveryCommit ?? "HEAD",
    "delivery",
  );
  const branchRaw = await runGit(repoPath, ["branch", "--show-current"]).catch(() => "");
  const branch = branchRaw === "" ? null : branchRaw;
  const readState = deps?.readAposState ?? readAposStateSnapshot;
  const aposStateHash = hashAposState(await readState(repoPath, input.goalId));

  const storePath = handoverStorePath(repoPath, input.goalId, deps?.homeDir);
  const existing = foldRecords(readEvents(storePath));
  const repoHash = createHash("sha256").update(repoPath).digest("hex").slice(0, 8);
  const id = `HO-${repoHash}-${input.goalId}-${existing.length + 1}`;
  const created: Omit<HandoverRecord, "status" | "acceptedBy" | "acceptedAt"> = {
    id,
    repoPath,
    goalId: input.goalId,
    packageId: input.packageId,
    from: input.from,
    to: input.to,
    createdAt: (deps?.now?.() ?? new Date()).toISOString(),
    baseCommit,
    deliveryCommit,
    branch,
    note,
    aposStateHash,
  };
  appendEvent(storePath, { type: "created", record: created });
  return { ...created, status: "pending" };
}

/**
 * Accept a handover (R-2/R-4): only the named recipient, once. The
 * delivery commit must still exist and still be the tip of the branch
 * it was handed over on, and the APOS state hash must still match —
 * every mismatch is an explicit refusal naming what drifted. On
 * success an `accepted` event is appended, which is also the driver
 * lock for the goal (see assertDriverAllowed).
 */
export async function acceptHandover(
  id: string,
  as: string,
  deps?: HandoverDeps & { repoPath?: string; goalId?: string },
): Promise<HandoverRecord> {
  const found = findHandover(id, deps);
  if (found === null) {
    throw new HandoverError(
      `handover accept: no handover record "${id}" found — check the id from \`handover create\` / \`handover show\`.`,
    );
  }
  const { record, storePath } = found;
  if (record.status === "accepted") {
    throw new HandoverError(
      `handover ${id} was already accepted by ${record.acceptedBy ?? "?"} at ` +
        `${record.acceptedAt ?? "?"} — a handover is accepted once only; refusing a second accept.`,
    );
  }
  if (as !== record.to) {
    throw new HandoverError(
      `handover ${id} is addressed to "${record.to}", not "${as}" — only the named recipient can accept it.`,
    );
  }
  // Sha drift: the commit must still exist, and the branch it was
  // handed over on must not have moved since create.
  await verifyCommit(record.repoPath, record.deliveryCommit, "delivery");
  if (record.branch !== null) {
    const tip = await runGit(record.repoPath, [
      "rev-parse",
      "--verify",
      `refs/heads/${record.branch}`,
    ]).catch(() => null);
    if (tip !== record.deliveryCommit) {
      throw new HandoverError(
        `handover ${id}: delivery sha drifted — branch ${record.branch} was at ` +
          `${record.deliveryCommit} at create, now at ${tip ?? "(branch gone)"}. ` +
          "The package moved since the handover was written; refusing to accept " +
          "against a stale record — create a fresh handover instead.",
      );
    }
  }
  const readState = deps?.readAposState ?? readAposStateSnapshot;
  const currentHash = hashAposState(await readState(record.repoPath, record.goalId));
  if (currentHash !== record.aposStateHash) {
    throw new HandoverError(
      `handover ${id}: APOS state for ${record.goalId} changed since create ` +
        `(hash ${record.aposStateHash.slice(0, 12)}… at create, ` +
        `${currentHash.slice(0, 12)}… now). Refusing to accept silently against ` +
        "drifted state — re-read the goal/package state and create a fresh handover.",
    );
  }
  const at = (deps?.now?.() ?? new Date()).toISOString();
  appendEvent(storePath, { type: "accepted", id, by: as, at });
  return { ...record, status: "accepted", acceptedBy: as, acceptedAt: at };
}

/** One record by id (R-3). Read-only: never writes. */
export function showHandover(
  id: string,
  deps?: HandoverDeps & { repoPath?: string; goalId?: string },
): HandoverRecord {
  const found = findHandover(id, deps);
  if (found === null) {
    throw new HandoverError(`handover show: no handover record "${id}" found.`);
  }
  return found.record;
}

/** Print a record + note in full (R-3). */
export function formatHandover(record: HandoverRecord): string {
  const lines = [
    `handover: ${record.id}`,
    `from: ${record.from} -> to: ${record.to}`,
    `created: ${record.createdAt}`,
    `repo: ${record.repoPath}`,
    `goal: ${record.goalId}  package: ${record.packageId}`,
    `base commit: ${record.baseCommit}`,
    `delivery commit: ${record.deliveryCommit}` +
      (record.branch !== null ? ` (branch ${record.branch})` : " (detached)"),
    `apos state hash: ${record.aposStateHash}`,
    record.status === "accepted"
      ? `status: accepted by ${record.acceptedBy ?? "?"} at ${record.acceptedAt ?? "?"}`
      : "status: pending (not yet accepted)",
    "--- note (done/remaining/pitfalls) ---",
    record.note.replace(/\n$/, ""),
    "--- end note ---",
  ];
  return lines.join("\n");
}

/** The current driver lock for a goal, from the latest accepted handover. */
export interface DriverLock {
  holder: string;
  lockedOut: string;
  handoverId: string;
  acceptedAt: string;
}

export function driverLock(
  repoPath: string,
  goalId: string,
  homeDir?: string,
): DriverLock | null {
  const accepted = listHandovers(repoPath, goalId, homeDir).filter(
    (record) => record.status === "accepted",
  );
  const latest = accepted[accepted.length - 1];
  if (latest === undefined) {
    return null;
  }
  return {
    holder: latest.to,
    lockedOut: latest.from,
    handoverId: latest.id,
    acceptedAt: latest.acceptedAt ?? "",
  };
}

/**
 * Drive-mode guard (R-2): with no accepted handover, any driver (or no
 * identity at all) behaves exactly as before. Once a handover is
 * accepted, only the recipient may drive the goal — the old driver
 * identity, any other identity, and a missing identity are all refused
 * explicitly instead of overwriting the recipient's drive-state.
 */
export function assertDriverAllowed(
  repoPath: string,
  goalId: string,
  driver: string | undefined,
  homeDir?: string,
): void {
  const lock = driverLock(repoPath, goalId, homeDir);
  if (lock === null) {
    return;
  }
  if (driver === lock.holder) {
    return;
  }
  throw new HandoverError(
    `drive refused: ${goalId} was handed over (${lock.handoverId}, accepted by ` +
      `"${lock.holder}" at ${lock.acceptedAt}); driver "${driver ?? "(no --as identity)"}" ` +
      `is locked out — the old driver "${lock.lockedOut}" must not overwrite the ` +
      `recipient's drive-state. Drive as --as ${lock.holder}, or create + accept a ` +
      "new handover to transfer the goal again.",
  );
}
