# GOAL-BUG-001 v1: resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)

Status: executing

```json
{
  "id": "GOAL-BUG-001",
  "version": 1,
  "outcome": "resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)",
  "source": {
    "path": "bug-report",
    "sha256": "e720e7ec6f3f22fe99b0fe026b166b55587047270e45cb0cb3fa6f736d753af0",
    "capturedAt": "2026-12-12T00:04:59.727Z",
    "origin": "human"
  },
  "requirements": [
    {
      "id": "R-1",
      "sourceSpan": "bug report",
      "text": "resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)",
      "disposition": "acceptance"
    }
  ],
  "scope": [
    "src/apos-cli.ts"
  ],
  "exclusions": [],
  "acceptance": [
    {
      "id": "AC-1",
      "text": "resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)",
      "requirementIds": [
        "R-1"
      ],
      "examples": [],
      "boundaries": [],
      "prohibited": [],
      "checkIds": [
        "CHK-1"
      ],
      "given": "APOS installed from release tarball at ~/workspace/apos/node_modules/apos/dist/cli.js, no APOS_CLI env, no apos on PATH",
      "when": "state-reader, live-test or handover resolves the APOS CLI",
      "then": "resolution succeeds via the node_modules layout instead of throwing Could not find the APOS CLI"
    }
  ],
  "checks": [
    {
      "id": "CHK-1",
      "kind": "command",
      "command": "npm test",
      "expect": "pass",
      "runs": 1,
      "timeoutMs": 600000,
      "env": {}
    }
  ],
  "dependencies": [],
  "priority": 1,
  "kind": "bugfix",
  "reproHint": "src/apos-cli.ts"
}
```
