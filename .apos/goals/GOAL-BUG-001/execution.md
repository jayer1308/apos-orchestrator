# EXEC-BUG-001 v1: solo-direct

The Tester adds a test that reproduces the bug and is red on the code as it is; it is locked. The Worker then fixes the code until that test and the rest are green

```json
{
  "id": "EXEC-BUG-001",
  "version": 1,
  "goalId": "GOAL-BUG-001",
  "goalVersion": 1,
  "mode": "solo-direct",
  "approach": "The Tester adds a test that reproduces the bug and is red on the code as it is; it is locked. The Worker then fixes the code until that test and the rest are green",
  "risks": [
    "The test passes for another reason than the bug, or the fix reaches past the bug"
  ],
  "baseCommit": "ca65af5ae69b959f3256e1d0223501104d583502",
  "sourceSha256": "e720e7ec6f3f22fe99b0fe026b166b55587047270e45cb0cb3fa6f736d753af0",
  "rationale": "A bug is one small change: one Tester commit with the test, one Worker commit with the fix",
  "sharedPaths": [],
  "stubPaths": [
    "src/apos-cli.ts"
  ],
  "acceptanceMapping": [
    {
      "acceptanceId": "AC-1",
      "verification": "locked reproduction test: red on the base commit, green on the delivery"
    }
  ],
  "verificationStrategy": "the locked reproduction test, then the Goal check and the layers of the stage"
}
```
