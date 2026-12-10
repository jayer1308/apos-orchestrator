# apos-orchestrator

Bộ orchestration cho APOS. APOS là lớp kiểm chứng và cố tình không có
orchestration (không start/wake/watch agent) — repo này là phần còn thiếu
đó, giữ riêng ngoài repo APOS theo đúng quy ước của nó (cấm thư mục
`runtime/` và cổng runtime trong APOS).

Ba phần:

1. **State reader** — đọc trạng thái Goal/project từ lệnh APOS
   (`apos inbox --json`, `apos goal list`, `apos goal show`) thành JSON.
2. **State machine** — từ trạng thái, quyết định bước tiếp theo đúng quy
   trình APOS (approve → select → lead propose → tests submit → code →
   package submit → red thì sửa lại, green thì chờ human close).
3. **Agent loop** — lặp: đọc trạng thái → gọi đúng role agent (theo skill
   trong `.apos/skills` của project đích) → kiểm chứng bằng lệnh APOS.
   Không bao giờ tự chạy lệnh chỉ human được chạy; gặp gate human thì
   dừng lại và báo cáo. Chế độ drive (`npm run live -- --repo <project>
   --goal <id> --drive [--handover <sha>]`) giữ trạng thái chạy qua các
   lần gọi trong file `$HOME/.apos-orchestrator/drive-state/` (xem
   ORCHESTRATOR.md).

Phát triển qua chính APOS (xem `brief.md` và Goal trong `.apos/`).

Bàn giao gói việc dở dang giữa các worker thuộc orchestration (APOS
không có cơ chế này, Kaiser1308/APOS#189):
`npm run live -- handover create --repo <p> --goal <id> --package <wp> --from <w1> --to <w2> --note <file>`,
`handover show <id>`, `handover accept <id> --as <w2>` — ghi bản ghi
chuyển giao kèm ghi chú done/remaining/pitfalls, verify sha + trạng
thái APOS, khóa driver cũ sau accept. Khác với `--handover <sha>`
(bàn giao commit để nộp gate). Chi tiết: ORCHESTRATOR.md, mục
"Handover người → người (GOAL-005)".
