# Brief GOAL-005 — Handover người → người thuộc orchestration

Bối cảnh: người dùng quyết 10/12/2026 "để hẳn cho orchestration" và đã
file Kaiser1308/APOS#189 (APOS không nên mọc cơ chế bàn giao; trạng
thái goal/package đọc được là bề mặt để orchestration xây lên). Bằng
chứng gốc: FactoryMesh can thiệp 5 (09/12) — worker2 tiếp quản được
chỉ từ trạng thái APOS tới gate xanh, nhưng không có bản ghi chuyển
giao, không ghi chú done/remaining/pitfalls, không điểm bắt đầu chính
thức. Hiện trạng orchestrator: `--handover <sha>` là bàn giao commit
để nộp gate, không phải bàn giao người → người; wart đã biết là hai
driver cùng project+goal ghi đè drive-state của nhau.

## Yêu cầu

R-1. Lệnh `handover create --repo <p> --goal <id> --package <wp> --to <worker> --note <file>` (kèm `--from <worker>`): ghi bản ghi bàn giao gồm from/to/thời điểm, goal/package, base + delivery sha hiện tại được verify bằng git, ghi chú done/remaining/pitfalls đọc từ file note, và hash trạng thái APOS lúc bàn giao (output plan/package list). Bản ghi lưu JSON append-only trong thư mục drive-state ngoài repo, sống qua gate worktree.
R-2. Lệnh `handover accept <id> --as <worker>`: người nhận xác nhận tiếp quản; verify delivery sha còn khớp git và trạng thái APOS chưa đổi so với lúc create — lệch thì từ chối/cảnh báo tường minh, không im lặng. Từ lúc accept, driver cũ bị khóa khỏi drive-state của goal đó: chạy drive mode trên cùng goal bằng danh tính cũ bị từ chối rõ ràng thay vì ghi đè.
R-3. Lệnh `handover show <id>`: in bản ghi + ghi chú đầy đủ để worker mới bắt đầu làm tiếp mà không cần brief gốc.
R-4. Ca âm tính tường minh, không im lặng: accept bản ghi đã accept rồi, accept sai người nhận, sha đã lệch khỏi git, trạng thái APOS đã đổi sau create — mỗi ca bị chặn hoặc cảnh báo rõ với lý do đọc được.
R-5. Chứng minh bằng lab lặp lại can thiệp 5 trong live-test: worker1 làm nửa package rồi commit, `handover create` kèm ghi chú; worker2 chỉ đọc `handover show` + trạng thái APOS, làm nốt, gate xanh, đóng goal; kèm ca hai driver sau accept bị từ chối.
R-6. Tài liệu: ORCHESTRATOR.md và README mô tả lệnh handover create/accept/show, ranh giới với APOS (#189) và quan hệ với `--handover <sha>` sẵn có.

## Ngoài phạm vi

- Không sửa APOS, không đòi APOS ghi nhận chuyển giao.
- Không phân công/lịch trình tự động; ai nhận là quyết định của người
  điều phối, orchestrator chỉ ghi và khóa.
- Không đổi behaviour drive mode hiện có ngoài khóa driver sau accept.
