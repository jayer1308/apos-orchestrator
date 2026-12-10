# GOAL-005 v1: Handover người → người trong apos-orchestrator: create/accept/show ghi bản ghi chuyển giao kèm ghi chú, verify sha + trạng thái APOS, khóa driver cũ sau accept — chứng minh bằng lab lặp lại can thiệp 5 FactoryMesh.

Status: executing

```json
{
  "id": "GOAL-005",
  "version": 1,
  "outcome": "Handover người → người trong apos-orchestrator: create/accept/show ghi bản ghi chuyển giao kèm ghi chú, verify sha + trạng thái APOS, khóa driver cũ sau accept — chứng minh bằng lab lặp lại can thiệp 5 FactoryMesh.",
  "source": {
    "path": "brief-005.md",
    "sha256": "69b7d8110f14ea4370f43ca26ac1147684d5ca27bf70e305bfa93ea0b64fe1e9",
    "capturedAt": "2026-12-10T07:55:28.375Z",
    "origin": "human"
  },
  "requirements": [
    {
      "id": "R-1",
      "sourceSpan": "lines 15-15",
      "text": "Lệnh handover create ghi bản ghi bàn giao người → người: from/to/thời điểm, goal/package, base + delivery sha verify bằng git, ghi chú done/remaining/pitfalls từ file note, hash trạng thái APOS lúc bàn giao; lưu JSON append-only trong thư mục drive-state ngoài repo.",
      "disposition": "acceptance"
    },
    {
      "id": "R-2",
      "sourceSpan": "lines 16-16",
      "text": "Lệnh handover accept: người nhận xác nhận, verify sha khớp git và trạng thái APOS chưa đổi; từ lúc accept driver cũ bị khóa khỏi drive-state của goal, chạy drive bằng danh tính cũ bị từ chối rõ ràng.",
      "disposition": "acceptance"
    },
    {
      "id": "R-3",
      "sourceSpan": "lines 17-17",
      "text": "Lệnh handover show in bản ghi + ghi chú đầy đủ để worker mới bắt đầu mà không cần brief gốc.",
      "disposition": "acceptance"
    },
    {
      "id": "R-4",
      "sourceSpan": "lines 18-18",
      "text": "Ca âm tính tường minh: accept lại bản ghi đã accept, sai người nhận, sha lệch git, trạng thái APOS đổi sau create — bị chặn/cảnh báo rõ, không im lặng.",
      "disposition": "acceptance"
    },
    {
      "id": "R-5",
      "sourceSpan": "lines 19-19",
      "text": "Lab lặp lại can thiệp 5 trong live-test: worker1 nửa package + create, worker2 chỉ đọc show + trạng thái APOS làm nốt tới gate xanh đóng goal; hai driver sau accept bị từ chối.",
      "disposition": "acceptance"
    },
    {
      "id": "R-6",
      "sourceSpan": "lines 20-20",
      "text": "ORCHESTRATOR.md và README mô tả handover create/accept/show, ranh giới APOS (#189) và quan hệ với --handover <sha> sẵn có.",
      "disposition": "acceptance"
    }
  ],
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
  "acceptance": [
    {
      "id": "AC-1",
      "text": "handover create ghi bản ghi đầy đủ from/to/thời điểm/goal/package/sha đã verify/ghi chú/hash trạng thái APOS, lưu append-only ngoài repo.",
      "requirementIds": [
        "R-1"
      ],
      "examples": [
        {
          "input": "create với delivery sha hợp lệ + note file",
          "expected": "bản ghi có id, đọc lại được bằng show"
        },
        {
          "input": "create với sha không có trong git",
          "expected": "lỗi rõ ràng, không ghi bản ghi"
        }
      ],
      "boundaries": [
        "sha không tồn tại trong git thì create bị từ chối",
        "bản ghi sống qua gate worktree sạch"
      ],
      "prohibited": [
        "ghi bản ghi khi sha chưa verify",
        "lưu bản ghi trong repo"
      ],
      "checkIds": [
        "CHK-1",
        "CHK-4"
      ]
    },
    {
      "id": "AC-2",
      "text": "handover accept verify sha + trạng thái APOS, khóa driver cũ; mọi ca âm tính bị chặn/cảnh báo tường minh.",
      "requirementIds": [
        "R-2",
        "R-4"
      ],
      "examples": [
        {
          "input": "accept đúng người, sha khớp, trạng thái chưa đổi",
          "expected": "accept thành công, driver cũ bị khóa"
        },
        {
          "input": "accept lại / sai người / sha lệch / trạng thái đã đổi",
          "expected": "từ chối hoặc cảnh báo rõ lý do, không im lặng"
        }
      ],
      "boundaries": [
        "chỉ đúng người nhận mới accept được",
        "accept một lần duy nhất"
      ],
      "prohibited": [
        "accept im lặng khi trạng thái đã lệch",
        "driver cũ ghi đè drive-state sau accept"
      ],
      "checkIds": [
        "CHK-1",
        "CHK-4"
      ]
    },
    {
      "id": "AC-3",
      "text": "handover show in đủ bản ghi + ghi chú done/remaining/pitfalls để worker mới bắt đầu không cần brief gốc.",
      "requirementIds": [
        "R-3"
      ],
      "examples": [
        {
          "input": "show một bản ghi đã create",
          "expected": "in from/to/goal/package/sha/ghi chú/trạng thái accept"
        }
      ],
      "boundaries": [
        "show không sửa trạng thái"
      ],
      "prohibited": [
        "show làm thay đổi bản ghi"
      ],
      "checkIds": [
        "CHK-1"
      ]
    },
    {
      "id": "AC-4",
      "text": "Lab can thiệp 5: worker2 chỉ từ handover show + trạng thái APOS làm nốt package tới gate xanh, đóng goal; driver cũ sau accept bị từ chối.",
      "requirementIds": [
        "R-5"
      ],
      "examples": [
        {
          "input": "worker1 nửa package, create, worker2 accept + làm nốt",
          "expected": "gate xanh, goal đóng, bản ghi accept tồn tại"
        }
      ],
      "boundaries": [
        "worker2 không đọc brief gốc",
        "gate xanh bằng lệnh APOS thật"
      ],
      "prohibited": [
        "chứng minh bằng mock thay vì APOS thật trong live-test"
      ],
      "checkIds": [
        "CHK-4"
      ]
    },
    {
      "id": "AC-5",
      "text": "Tài liệu mô tả handover create/accept/show, ranh giới APOS và quan hệ với --handover <sha>; dry-run vẫn chạy.",
      "requirementIds": [
        "R-6"
      ],
      "examples": [
        {
          "input": "đọc ORCHESTRATOR.md/README",
          "expected": "thấy lệnh handover + ranh giới #189"
        }
      ],
      "boundaries": [
        "không phá behaviour cũ"
      ],
      "prohibited": [
        "tài liệu hứa APOS ghi nhận chuyển giao"
      ],
      "checkIds": [
        "CHK-1",
        "CHK-3"
      ]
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
    },
    {
      "id": "CHK-2",
      "kind": "command",
      "command": "npm run build",
      "expect": "pass",
      "runs": 1,
      "timeoutMs": 600000,
      "env": {}
    },
    {
      "id": "CHK-3",
      "kind": "command",
      "command": "npm run dry-run",
      "expect": "pass",
      "runs": 1,
      "timeoutMs": 600000,
      "env": {}
    },
    {
      "id": "CHK-4",
      "kind": "command",
      "command": "npm run test:live",
      "expect": "pass",
      "runs": 1,
      "timeoutMs": 600000,
      "env": {}
    }
  ],
  "dependencies": [],
  "priority": 1
}
```
