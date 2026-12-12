# WP-MAIN v1: resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)

```json
{
  "id": "WP-MAIN",
  "goalId": "GOAL-BUG-001",
  "goalVersion": 1,
  "version": 1,
  "owner": "lead",
  "outcome": "resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)",
  "scope": [
    "src/apos-cli.ts"
  ],
  "exclusions": [],
  "dependencies": [],
  "interfaces": [
    "EXEC-BUG-001@v1"
  ],
  "acceptance": [
    {
      "id": "AC-1",
      "text": "resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)",
      "goalAcceptanceId": "AC-1",
      "checkIds": [
        "CHK-1"
      ]
    }
  ],
  "integration": "Solo: the package is the whole Goal",
  "stubPaths": [
    "src/apos-cli.ts"
  ]
}
```
