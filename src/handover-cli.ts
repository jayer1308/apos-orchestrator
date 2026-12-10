// Handover CLI (GOAL-005, R-1..R-3): `handover create|accept|show`,
// dispatched from src/index.ts when argv starts with `handover`:
//
//   npm run live -- handover create --repo <p> --goal <id> --package <wp>
//     --from <worker> --to <worker> --note <file> [--base <sha>]
//     [--delivery <sha>]
//   npm run live -- handover accept <id> --as <worker>
//   npm run live -- handover show <id>
//
// Person → person package handover, owned by orchestration (APOS#189).
// Not the `--handover <sha>` drive flag (commit → gate submit).
import {
  acceptHandover,
  createHandover,
  formatHandover,
  showHandover,
  type HandoverDeps,
  type HandoverRecord,
} from "./handover.js";

export interface HandoverCliDeps extends HandoverDeps {
  print?: (line: string) => void;
}

const USAGE =
  "usage: handover create --repo <p> --goal <id> --package <wp> --from <worker> " +
  "--to <worker> --note <file> [--base <sha>] [--delivery <sha>] | " +
  "handover accept <id> --as <worker> | handover show <id>";

function parseFlags(argv: readonly string[]): {
  positional: string[];
  flags: Map<string, string>;
} {
  const positional: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg.startsWith("--")) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`handover: flag ${arg} needs a value\n${USAGE}`);
      }
      flags.set(arg, value);
      i += 1;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function required(flags: Map<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined) {
    throw new Error(`handover: missing ${name}\n${USAGE}`);
  }
  return value;
}

/** Run one handover subcommand; returns the record it acted on. */
export async function runHandoverCli(
  argv: readonly string[],
  deps?: HandoverCliDeps,
): Promise<HandoverRecord> {
  const print = deps?.print ?? console.log;
  const [subcommand, ...rest] = argv;
  const { positional, flags } = parseFlags(rest);
  if (subcommand === "create") {
    const record = await createHandover(
      {
        repoPath: required(flags, "--repo"),
        goalId: required(flags, "--goal"),
        packageId: required(flags, "--package"),
        from: required(flags, "--from"),
        to: required(flags, "--to"),
        notePath: required(flags, "--note"),
        ...(flags.has("--base") ? { baseCommit: flags.get("--base") as string } : {}),
        ...(flags.has("--delivery")
          ? { deliveryCommit: flags.get("--delivery") as string }
          : {}),
      },
      deps,
    );
    print(`handover created: ${record.id}`);
    print(formatHandover(record));
    print(
      `next: ${record.to} runs \`handover accept ${record.id} --as ${record.to}\` to take over.`,
    );
    return record;
  }
  if (subcommand === "accept") {
    const id = positional[0];
    if (id === undefined) {
      throw new Error(`handover accept needs a handover id\n${USAGE}`);
    }
    const record = await acceptHandover(id, required(flags, "--as"), deps);
    print(
      `handover accepted: ${record.id} — ${record.to} now drives ` +
        `${record.goalId}/${record.packageId}; driver "${record.from}" is locked out.`,
    );
    print(formatHandover(record));
    return record;
  }
  if (subcommand === "show") {
    const id = positional[0];
    if (id === undefined) {
      throw new Error(`handover show needs a handover id\n${USAGE}`);
    }
    const record = showHandover(id, deps);
    print(formatHandover(record));
    return record;
  }
  throw new Error(`handover: unknown subcommand "${subcommand ?? ""}"\n${USAGE}`);
}
