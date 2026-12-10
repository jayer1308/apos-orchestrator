# EXEC-5 v1: solo-direct

Thêm src/handover.ts: bản ghi bàn giao JSON append-only trong thư mục drive-state ngoài repo (cạnh LoopRunState), create verify sha bằng git + hash output plan/package list của APOS, accept verify lại sha/trạng thái và ghi khóa driver theo goal, show in bản ghi + ghi chú. CLI handover create/accept/show trong src/index.ts (hoặc module CLI riêng nếu index đã chật). Drive mode kiểm tra khóa trước khi ghi drive-state: danh tính cũ sau accept bị từ chối rõ ràng. Live-test thêm lab can thiệp 5: worker1 nửa package, create, worker2 accept + làm nốt tới gate xanh đóng goal, ca hai driver bị từ chối. Tài liệu ORCHESTRATOR.md + README.

```json
{
  "id": "EXEC-5",
  "version": 1,
  "goalId": "GOAL-005",
  "goalVersion": 1,
  "mode": "solo-direct",
  "approach": "Thêm src/handover.ts: bản ghi bàn giao JSON append-only trong thư mục drive-state ngoài repo (cạnh LoopRunState), create verify sha bằng git + hash output plan/package list của APOS, accept verify lại sha/trạng thái và ghi khóa driver theo goal, show in bản ghi + ghi chú. CLI handover create/accept/show trong src/index.ts (hoặc module CLI riêng nếu index đã chật). Drive mode kiểm tra khóa trước khi ghi drive-state: danh tính cũ sau accept bị từ chối rõ ràng. Live-test thêm lab can thiệp 5: worker1 nửa package, create, worker2 accept + làm nốt tới gate xanh đóng goal, ca hai driver bị từ chối. Tài liệu ORCHESTRATOR.md + README.",
  "risks": [
    "hash trạng thái APOS phải ổn định giữa create và accept khi không có thay đổi thật — chuẩn hóa output trước khi hash",
    "khóa driver không được phá drive mode hiện có khi chưa có handover nào"
  ],
  "baseCommit": "e21ed6b987d2fed8ebaa49da92af59e52443d546",
  "sourceSha256": "69b7d8110f14ea4370f43ca26ac1147684d5ca27bf70e305bfa93ea0b64fe1e9",
  "estimatedCost": {
    "wallMinutes": 300
  },
  "rationale": "Một package Solo: handover store, CLI, khóa driver và lab proof dùng chung drive-state layout và CLI surface; tách gói không thêm bằng chứng.",
  "splitRationale": "Solo-direct: một package WP-MAIN, gate một lần trên delivery commit.",
  "sharedPaths": [],
  "paths": [
    "src/**",
    "ORCHESTRATOR.md",
    "package.json",
    "vitest.config.ts",
    "README.md"
  ],
  "stubPaths": [
    "src/index.ts",
    "src/drive-state.ts",
    "src/live-test.ts"
  ],
  "entries": [
    "createHandover",
    "acceptHandover",
    "showHandover",
    "loadDriveState",
    "saveDriveState",
    "runLiveTest"
  ],
  "acceptanceMapping": [
    {
      "acceptanceId": "AC-1",
      "verification": "vitest handover: create ghi bản ghi đủ trường, sha sai bị từ chối không ghi; live-test create trên repo thật."
    },
    {
      "acceptanceId": "AC-2",
      "verification": "vitest: accept đúng người thành công + khóa driver cũ; accept lại/sai người/sha lệch/trạng thái đổi đều bị chặn hoặc cảnh báo rõ."
    },
    {
      "acceptanceId": "AC-3",
      "verification": "vitest: show in đủ from/to/goal/package/sha/ghi chú/trạng thái accept, không sửa bản ghi."
    },
    {
      "acceptanceId": "AC-4",
      "verification": "live-test lab can thiệp 5 với APOS thật: worker2 từ show + trạng thái APOS làm nốt, gate xanh, goal đóng; driver cũ bị từ chối."
    },
    {
      "acceptanceId": "AC-5",
      "verification": "test tài liệu: ORCHESTRATOR.md/README chứa handover create/accept/show + ranh giới #189; dry-run exit 0."
    }
  ],
  "verificationStrategy": "npm test (unit) + build + dry-run + test:live (lab APOS thật) trong gate; delivery trên branch apos/GOAL-005, submit WP-MAIN, close merge main."
}
```
