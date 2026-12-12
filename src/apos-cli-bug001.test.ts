// GOAL-BUG-001 acceptance: APOS installed from a release tarball lives
// at <apos>/node_modules/apos/dist/cli.js, not <apos>/dist/cli.js.
// The resolver must find that layout (sibling and $HOME) without
// APOS_CLI being set, and keep the old repo-clone layout preferred
// when both exist.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveAposCli } from "./apos-cli.js";

const SAVED_ENV = { ...process.env };

function makeCliFile(path: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "#!/usr/bin/env node\nconsole.log('fake apos');\n");
}

describe("resolveAposCli node_modules layout (GOAL-BUG-001)", () => {
  beforeEach(() => {
    delete process.env["APOS_CLI"];
  });
  afterEach(() => {
    process.env = { ...SAVED_ENV };
  });

  it("finds sibling node_modules layout when no dist/cli.js exists", () => {
    const root = mkdtempSync(join(tmpdir(), "apos-cli-nm-sibling-"));
    const moduleDir = join(root, "repo", "src");
    const nmCli = join(root, "apos", "node_modules", "apos", "dist", "cli.js");
    makeCliFile(nmCli);
    expect(
      resolveAposCli({ moduleDir, homeDir: join(root, "home"), pathEnv: "" }),
    ).toBe(nmCli);
  });

  it("finds $HOME node_modules layout when nothing else exists", () => {
    const root = mkdtempSync(join(tmpdir(), "apos-cli-nm-home-"));
    const homeDir = join(root, "home");
    const nmCli = join(
      homeDir, "workspace", "apos", "node_modules", "apos", "dist", "cli.js",
    );
    makeCliFile(nmCli);
    expect(
      resolveAposCli({ moduleDir: join(root, "repo", "src"), homeDir, pathEnv: "" }),
    ).toBe(nmCli);
  });

  it("repo-clone layout still wins over node_modules when both exist", () => {
    const root = mkdtempSync(join(tmpdir(), "apos-cli-nm-order-"));
    const moduleDir = join(root, "repo", "src");
    const distCli = join(root, "apos", "dist", "cli.js");
    const nmCli = join(root, "apos", "node_modules", "apos", "dist", "cli.js");
    makeCliFile(distCli);
    makeCliFile(nmCli);
    expect(
      resolveAposCli({ moduleDir, homeDir: join(root, "home"), pathEnv: "" }),
    ).toBe(distCli);
  });
});
