# WP-MAIN v1: Handover người → người trong apos-orchestrator: create/accept/show ghi bản ghi chuyển giao kèm ghi chú, verify sha + trạng thái APOS, khóa driver cũ sau accept — chứng minh bằng lab lặp lại can thiệp 5 FactoryMesh.

```json
{
  "id": "WP-MAIN",
  "goalId": "GOAL-005",
  "goalVersion": 1,
  "version": 1,
  "owner": "lead",
  "outcome": "Handover người → người trong apos-orchestrator: create/accept/show ghi bản ghi chuyển giao kèm ghi chú, verify sha + trạng thái APOS, khóa driver cũ sau accept — chứng minh bằng lab lặp lại can thiệp 5 FactoryMesh.",
  "scope": [
    "src/",
    "ORCHESTRATOR.md",
    "package.json",
    "vitest.config.ts",
    "README.md"
  ],
  "exclusions": [
    "sửa APOS hoặc đòi APOS ghi nhận chuyển giao",
    "phân công/lịch trình tự động",
    "đổi behaviour drive mode ngoài khóa driver sau accept"
  ],
  "dependencies": [],
  "interfaces": [
    "EXEC-5@v1"
  ],
  "acceptance": [
    {
      "id": "AC-1",
      "text": "handover create ghi bản ghi đầy đủ from/to/thời điểm/goal/package/sha đã verify/ghi chú/hash trạng thái APOS, lưu append-only ngoài repo.",
      "goalAcceptanceId": "AC-1",
      "checkIds": [
        "CHK-1",
        "CHK-4"
      ]
    },
    {
      "id": "AC-2",
      "text": "handover accept verify sha + trạng thái APOS, khóa driver cũ; mọi ca âm tính bị chặn/cảnh báo tường minh.",
      "goalAcceptanceId": "AC-2",
      "checkIds": [
        "CHK-1",
        "CHK-4"
      ]
    },
    {
      "id": "AC-3",
      "text": "handover show in đủ bản ghi + ghi chú done/remaining/pitfalls để worker mới bắt đầu không cần brief gốc.",
      "goalAcceptanceId": "AC-3",
      "checkIds": [
        "CHK-1"
      ]
    },
    {
      "id": "AC-4",
      "text": "Lab can thiệp 5: worker2 chỉ từ handover show + trạng thái APOS làm nốt package tới gate xanh, đóng goal; driver cũ sau accept bị từ chối.",
      "goalAcceptanceId": "AC-4",
      "checkIds": [
        "CHK-4"
      ]
    },
    {
      "id": "AC-5",
      "text": "Tài liệu mô tả handover create/accept/show, ranh giới APOS và quan hệ với --handover <sha>; dry-run vẫn chạy.",
      "goalAcceptanceId": "AC-5",
      "checkIds": [
        "CHK-1",
        "CHK-3"
      ]
    }
  ],
  "integration": "Solo: the package is the whole Goal",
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
  ]
}
```
