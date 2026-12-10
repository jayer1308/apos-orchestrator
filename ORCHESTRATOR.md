# ORCHESTRATOR.md — Bộ orchestration cho APOS

APOS cố tình không có orchestration: nó không start, không wake, không
watch agent nào. Repo này là phần còn thiếu đó — một vòng lặp (loop) nhỏ
chạy trên máy này, đọc trạng thái APOS, gọi đúng role agent cho bước tiếp
theo, kiểm chứng bằng lệnh APOS, và chỉ dừng hỏi human ở các gate.

Phạm vi: Solo (một work package) và Multi-WP (nhiều work package song
song — xem mục "Multi-WP" bên dưới). Không tự approve/close thay human,
không chạy nền 24/7.

## Vòng lặp (loop)

Mỗi vòng lặp làm ba việc, rồi lặp lại từ đầu:

1. **Đọc trạng thái** — `readGoalState(projectPath, goalId)` trong
   `src/state-reader.ts` gọi lệnh APOS và trả về trạng thái hiện tại của
   Goal dưới dạng JSON (`GoalState`): id, status, có setup ghim không
   (`hasSetup`), test đã khoá chưa (`testsLocked`), số lần thử đã dùng
   (`attemptsUsed`), số lần thử tối đa (`attemptsMax`), trạng thái package
   (`packageStatus`). Nguồn chính là `apos inbox --json`; xem thêm mục
   "State reader" bên dưới.
2. **Chọn bước tiếp theo** — `nextStep(state)` trong
   `src/state-machine.ts` là hàm thuần túy: cùng một trạng thái ở goal khác
   nhau cho cùng một bước tiếp theo. Bảng trạng thái → bước tiếp theo ở
   mục dưới. Với Multi-WP, `nextStepForPackage(state, packageId)` trả
   bước tiếp theo đúng cho từng package (xem mục "Multi-WP").
3. **Chạy bước đó rồi kiểm chứng** — vòng lặp gọi đúng role agent cho bước
   tiếp theo (đọc skill tương ứng trong `.apos/skills` của project đích:
   Lead propose/commit, Tester submit test, Worker viết/sửa code, Lead
   submit package), rồi quay lại bước 1 để đọc trạng thái mới và kiểm
   chứng bằng lệnh APOS.

Gặp bước có `humanGate: true` thì vòng lặp **dừng lại và báo cáo cho
human**, không tự chạy lệnh đó. Vòng lặp không bao giờ chạy bất kỳ lệnh
human-gated nào trong danh sách ở mục "Lệnh chỉ human được chạy".

## Bảng trạng thái → bước tiếp theo

Bảng này khớp với `nextStep` trong `src/state-machine.ts` (đã có test ghim
từng dòng). Khi các điều kiện chồng nhau, trạng thái package khác `none`
được ưu tiên trước nhánh tests/worker — package đã submit nghĩa là test đã
được submit rồi.

| Trạng thái Goal | Bước tiếp theo | Dừng ở human gate? |
|---|---|---|
| draft | wait-human-approve | có — chờ human approve |
| approved | wait-human-select | có — chờ human select |
| selected | lead-propose | không — Lead propose rồi lead-commit |
| testing | tests-submit | không — Tester đang viết test, submit test |
| executing, có setup, test chưa khoá, chưa có package | tests-submit | không |
| executing, chưa có package, không có code-ready (chưa có handover) | worker-write-code | không |
| executing, chưa có package, handover chưa kiểm chứng (code-ready false) | worker-write-code | không — cảnh báo ghi tên commit handover trong reason |
| executing, chưa có package, code-ready đã kiểm chứng (handover commit) | package-submit | không — submit đúng commit handover đó |
| executing, chưa có package, handover đã submit hoặc đã đỏ | worker-write-code | không — không bao giờ submit lại commit đó |
| executing, package pending | package-submit | không |
| executing, package red, còn lượt thử, handover mới đã kiểm chứng | package-submit | không — submit đúng commit handover mới đó |
| executing, package red, còn lượt thử, không có handover mới đã kiểm chứng | worker-fix | không — Worker sửa code rồi bàn giao commit mới |
| executing, package red, hết lượt thử | report-human-blocked | có — dừng, báo cáo human |
| executing, package green | wait-human-close | có — chờ human close |
| executing, package needs-human | report-human-blocked | có — dừng, báo cáo human |
| verified | wait-human-close | có — chờ human close |
| blocked | report-human-blocked | có — dừng, báo cáo human |
| closed | done | không — không còn việc gì |

Ghi chú về `testing`: trạng thái này là phase Tester đang viết test, chỉ
gặp ở goal có setup; quyết định đã ghi cho GOAL-001 map nó sang
`tests-submit`.

Cột "Dừng ở human gate?" là giá trị `humanGate` mà `nextStep` trả về:
`true` đúng cho các bước chờ human (`wait-human-*`,
`report-human-blocked`), `false` cho các bước còn lại.

### Tín hiệu code-ready và handover commit (GOAL-002)

Đây là phần sửa lỗi kẹt vòng lặp live ngày 25/11: trước GOAL-002,
`package-submit` chỉ reachable khi `packageStatus` là `pending`, mà
`pending` chỉ xuất hiện sau khi đã submit — vòng luẩn quẩn khiến loop
kẹt ở `worker-write-code` mãi. Nay `GoalState` có thêm tín hiệu
**code-ready**:

- `handoverCommit: string | null` — SHA commit Worker đã **bàn giao**
  (handover) cho vòng lặp.
- `codeReady: boolean` — `true` chỉ khi vòng lặp đã **kiểm chứng** commit
  đó bằng git: commit tồn tại, là hậu duệ của `baseCommit` của plan,
  khác `baseCommit`, và chưa từng được submit. State machine thuần túy
  tin cờ này, không tự chạy git.
- `submittedCommits: string[]` và `redCommits: string[]` — tập commit đã
  submit / đã đỏ ở cấp vòng lặp; machine không bao giờ trả về
  `package-submit` với một commit trong hai tập này.

Luật machine (executing, chưa có package): code-ready đã kiểm chứng thì
bước tiếp theo là `package-submit` **với đúng commit handover đó**
(step mang `handoverCommit`); không có handover, hoặc handover chưa
kiểm chứng, thì `worker-write-code` — handover chưa kiểm chứng được coi
như "chưa có code", và reason của bước cảnh báo bằng cách **ghi tên SHA
commit handover** đó. Code-ready thắng nhánh tests-submit: đã có code
nghĩa là test đã submit rồi.

Vòng lặp giữ handover trong `LoopRunState` (`src/loop.ts`):
`recordHandover` ghi commit Worker bàn giao, `verifyHandover` kiểm
chứng bằng git, `applyHandover` gộp vào `GoalState` cho `nextStep`,
`consumeHandover` tiêu thụ handover sau khi `package-submit` đã chạy
(commit được ghi vào `submittedCommits`, lần đọc sau thấy package
`pending`/`red` nên machine không còn xét codeReady cho nó nữa),
`markRed` ghi commit đã đỏ. Gate đỏ → `worker-fix` sinh handover **mới**
thay commit cũ; commit đã đỏ không bao giờ được submit lại. Nếu
`package-submit` không chạy được (lỗi lệnh, không phải gate đỏ) thì
handover được giữ nguyên và vòng sau thử submit lại, trong giới hạn
`attemptsMax`.

Luật machine ở đường đỏ (GOAL-003): khi package đang `red` và còn lượt
thử, machine kiểm tra handover mới trước khi trả `worker-fix` — handover
mới đã kiểm chứng (code-ready, commit chưa submit/chưa đỏ) thì bước tiếp
theo là `package-submit` với đúng commit đó; không có handover mới đã
kiểm chứng thì vẫn `worker-fix`. Quy ước cũ không còn nữa: luật nằm
trong hàm thuần túy `nextStep` nên test được bằng vitest và dry-run, và
hành vi quan sát được giống nhau (không hỏi lại machine rồi lại nhận
`worker-fix` cho cùng một lần đỏ).

### Runner live (GOAL-002)

`npm run live -- --repo <project> --goal <id>` chạy entry thật trong
`src/index.ts` (`runLive`): đọc trạng thái thật qua `readGoalState`,
gọi `nextStep`, in bước tiếp theo cùng nguồn `attemptsMax`. Runner chỉ
gọi lệnh đọc của CLI; gặp human gate thì chỉ in và dừng, không chạy lệnh
human-gated nào. Không còn placeholder trong `src/index.ts`.

### Chế độ drive (GOAL-003)

`npm run live -- --repo <project> --goal <id> --drive [--handover <sha>]`
tự lái trọn một Goal: mỗi lần gọi, runner load trạng thái chạy đã lưu,
đối chiếu với trạng thái reader, nhận `--handover` nếu có, rồi in bước
tiếp theo — người lái chỉ chạy bước đó rồi gọi lại runner. Không có
`--drive` thì runner giữ nguyên hành vi chỉ-đọc (cờ `--handover` bị bỏ
qua, không tạo file trạng thái).

- **Nhận handover (`--handover <sha>`)** — người lái truyền SHA commit
  Worker vừa bàn giao. Runner kiểm chứng commit đó bằng git (tồn tại,
  là hậu duệ của `baseCommit` của plan, khác `baseCommit`, chưa từng
  submit/chưa từng đỏ) rồi mới trả `package-submit` với đúng commit đó;
  handover chưa kiểm chứng được coi như chưa có code
  (`worker-write-code`). Runner không bao giờ đoán commit handover từ
  git log.
- **Giữ trạng thái chạy (file trạng thái)** — `LoopRunState` được lưu ra
  file JSON tại
  `$HOME/.apos-orchestrator/drive-state/<sha256(đường dẫn tuyệt đối của project)>-<goalId>.json`
  (xem `src/drive-state.ts`: `driveStatePath`, `loadDriveState`,
  `saveDriveState`). File nằm ngoài repo — không nằm trong repo, nên
  không bao giờ lọt vào diff nộp gate — và tách riêng theo từng project
  + goal. Hai người lái cùng một project + goal cùng lúc có thể ghi đè
  lẫn nhau (last-write-wins); giả định một người lái tại một thời điểm.
- **Đối chiếu (reconcile)** — runner chỉ in bước, việc submit do người
  lái chạy, nên lần gọi sau suy ra submit đã chạy từ trạng thái reader:
  handover mà lần gọi trước đã in `package-submit` thì được tiêu thụ
  vào `submittedCommits` khi reader thấy package `pending`/`red`/
  `green`, và ghi thêm vào `redCommits` khi package `red` — commit đã
  submit hoặc đã đỏ không bao giờ được submit lại.
- **`baseCommit` để kiểm chứng** — đọc từ khối JSON trong file đã commit
  `<repo>/.apos/goals/<goal>/execution.md` của project đích. Nếu không
  đọc được (thiếu file, không có khối JSON, parse lỗi, không có
  `baseCommit`), runner chỉ kiểm tra commit tồn tại + chưa submit/chưa
  đỏ và in cảnh báo rõ là đã bỏ qua kiểm tra hậu duệ của `baseCommit`.
- **Đường đỏ** — xem luật machine ở mục "Tín hiệu code-ready" bên trên:
  package `red` + còn lượt thử + handover mới đã kiểm chứng thì
  `package-submit` với commit mới đó; không có handover mới thì
  `worker-fix`.
- **Human gate** — chế độ drive dừng đúng ở human gate như runner
  thường (`wait-human-approve`, `wait-human-select`,
  `wait-human-close`, `report-human-blocked`): chỉ in và dừng, không
  chạy lệnh human-gated nào và không dùng `--on-behalf`.

### Multi-WP (GOAL-004)

Một Goal có nhiều work package song song (ví dụ WP-A và WP-B trong cùng
một Goal): vòng lặp theo dõi trạng thái **theo từng package** — package
nào đã code-ready, package nào đang đỏ, package nào đã green — và trả
bước tiếp theo đúng cho từng package. Một package đỏ không chặn package
khác submit; trạng thái các package tách riêng, không lẫn nhau. Trường
hợp một package (Solo) vẫn chạy đúng như hiện tại (`nextStep` cũ, không
đổi behaviour).

**Bảng trạng thái theo từng package** — khớp với `nextStepForPackage`
trong `src/state-machine.ts` (đã có test ghim từng dòng). Ví dụ hai
package WP-A và WP-B:

| Trạng thái theo từng package | Bước tiếp theo | Dừng ở human gate? |
|---|---|---|
| executing, WP-A code-ready (handover đã kiểm chứng), WP-B red | package-submit cho WP-A, worker-fix cho WP-B | không — mỗi package đi bước của riêng nó |
| executing, một package green, một package chưa xong | bước của package chưa xong (không phải integration-gate, không phải wait-human-close) | không |
| executing, mọi package green | integration-gate | không — driver chạy lệnh `integration gate` |
| executing, mọi package green, integration gate đã green | integration-complete | không — driver chạy lệnh `integration complete` |
| verified (sau integration complete) | wait-human-close | có — chờ human close |

Luật chi tiết (`nextStepForPackage(state, packageId)`):

- Trạng thái Goal không phải `executing` thắng trước các package
  (verified vẫn `wait-human-close`, draft vẫn `wait-human-approve`...),
  đúng như `nextStep`.
- Solo (không có map `packages`, hoặc chỉ một package) trả đúng đáp án
  của `nextStep` cho cùng trạng thái.
- Mỗi package áp dụng đúng luật Solo nhưng scoped theo package đó:
  pending thì `package-submit` (không mang handover commit);
  red + còn lượt thử + handover mới đã kiểm chứng thì `package-submit`
  với đúng commit mới đó, red + còn lượt thử + không có handover mới
  thì `worker-fix`; red + hết lượt thử thì `report-human-blocked`;
  needs-human thì `report-human-blocked`; chưa có package + code-ready
  đã kiểm chứng thì `package-submit` với đúng commit handover đó.
- Một handover chỉ được submit khi nó không nằm trong danh sách đã
  submit / đã đỏ của **bất kỳ** package nào (hợp của mọi package):
  commit đã đỏ cho WP-A không bao giờ được submit lại cho WP-B.
- Package đã green trong khi package khác chưa xong không có bước của
  riêng nó: machine trả bước của package chưa xong, không trả
  `integration-gate` và không trả `wait-human-close`.

**Integration gate** — khi mọi package đã green riêng lẻ thì có một bước
kiểm tra hợp nhất trước khi Goal được đóng; vòng lặp **lái lệnh APOS**,
không tự làm gate riêng:

1. Driver build một integration commit là commit merge (không
   squash/rebase) chứa commit green của mọi package làm ancestor.
2. Driver chạy `apos integration gate <goalId> --commit <sha> --reason <text>`
   (lệnh `integration gate` của APOS).
3. Khi gate green, driver chạy `apos integration complete <goalId>
   --commit <sha> [--conflict-resolution <text>]` (lệnh
   `integration complete` của APOS) — Goal verified.
4. Chỉ sau đó Goal mới tới `wait-human-close`.

Lưu ý về `integrationStatus`: reader luôn báo `"none"` — không có lệnh
đọc nào của APOS lộ kết quả integration gate (`integration prepare` chỉ
chứng minh mọi package green và liệt kê commit green / conflict; `goal
show` và `metrics show` không có kết quả gate), nên reader không đoán
và không sửa tay state APOS. Driver chạy `integration gate` biết nó
green nên chạy `integration complete` ngay trong cùng bước
`integration-gate` đã in; bước `integration-complete` của machine
(`integrationStatus: "gate-green"`) được test bằng vitest. Đây là một
APOS finding (xem mục "State reader" — cần một lệnh đọc như
`integration status`).

**Drive nhiều package** — `npm run live -- --repo <project> --goal <id>
--drive [--handover <pkg>:<sha> ...]`:

- **Nhận handover theo từng package** — `--handover <pkg>:<sha>` lặp
  lại được, một handover cho mỗi package
  (ví dụ `--handover WP-A:<sha> --handover WP-B:<sha>`); dạng trơn
  `--handover <sha>` vẫn được chấp nhận và hiểu là package duy nhất
  (Solo, tương thích cũ). Runner kiểm chứng từng handover bằng git cho
  đúng package của nó (tồn tại, là hậu duệ của `baseCommit`, khác
  `baseCommit`, chưa từng submit/chưa từng đỏ ở bất kỳ package nào);
  handover của package này không bao giờ dùng cho package khác.
  Runner trả `package-submit` cho package đầu tiên có handover đã kiểm
  chứng (theo thứ tự `--handover`), với đúng commit của package đó.
- **Giữ drive-state theo từng package** — file trạng thái vẫn là một
  file cho mỗi project + goal (đường dẫn không đổi, xem
  `src/drive-state.ts`), nhưng nội dung tách theo từng package:
  `packages` map từng package id tới handover / code-ready / submitted /
  red của riêng nó; hai danh sách `submittedCommits` / `redCommits` ở
  cấp cao nhất là **hợp** của các package, để luật "không submit lại
  commit đã đỏ của bất kỳ package nào" kiểm tra trên hợp đó.
  `loadDriveState` / `saveDriveState` chuẩn hoá hợp này, nên state lưu
  chỉ với map theo package vẫn load ra hợp đúng; state phẳng cũ không
  có map `packages` vẫn load y nguyên.
- **Đối chiếu (reconcile) theo từng package** — như Solo nhưng cho từng
  package: handover đã in `package-submit` cho WP-A được tiêu thụ khi
  reader thấy WP-A `pending`/`red`/`green`, và ghi đỏ khi WP-A `red`.
- **Integration** — khi mọi package green, runner in `integration-gate`
  (xem trên); driver build merge commit, chạy `integration gate`, rồi
  `integration complete` khi green.

**Live test Multi-WP** — `npm run test:live` tự dựng thêm một project
mẫu có Goal thật 2 package (WP-A / WP-B, file độc lập, `package add`
qua CLI) và lái trọn Goal chỉ bằng runner drive, cả hai đường
green ngay lần nộp đầu (`multi-wp-green-first`) và đỏ một lần rồi
green sau fix ở WP-A (`multi-wp-red-then-green`); hai package phát
triển trên hai branch riêng từ plan base, integration commit là merge
commit chứa commit green của cả hai package.

### Handover người → người (GOAL-005)

Bàn giao gói việc dở dang từ worker này sang worker khác thuộc về
**orchestration**, không thuộc APOS: APOS là lớp kiểm chứng và cố tình
không có cơ chế bàn giao (Kaiser1308/APOS#189 — trạng thái goal/package
đọc được là bề mặt để orchestration xây lên, APOS không ghi nhận chuyển
giao). Bằng chứng gốc: FactoryMesh can thiệp 5 — worker2 tiếp quản được
chỉ từ trạng thái APOS tới gate xanh, nhưng không có bản ghi chuyển
giao, không ghi chú done/remaining/pitfalls, không điểm bắt đầu chính
thức. Ba lệnh sau lấp đúng khoảng đó:

```bash
npm run live -- handover create --repo <project> --goal <id> --package <wp> \
  --from <worker1> --to <worker2> --note <file> [--base <sha>] [--delivery <sha>]
npm run live -- handover show <id>
npm run live -- handover accept <id> --as <worker2>
```

- **`handover create`** ghi bản ghi bàn giao: from/to/thời điểm,
  goal/package, base commit (mặc định từ `execution.md` của goal) +
  delivery commit (mặc định HEAD) — cả hai được **verify bằng git
  trước khi ghi bất cứ thứ gì**; sha không tồn tại thì từ chối rõ ràng
  và không ghi bản ghi. Ghi chú done/remaining/pitfalls đọc nguyên văn
  từ file `--note`. Kèm hash trạng thái APOS lúc bàn giao (mục của goal
  trong `apos plan --json` + `apos package list <goal>`, đã chuẩn hoá
  để trạng thái không đổi thì hash bằng nhau). Bản ghi lưu JSON
  **append-only** tại
  `$HOME/.apos-orchestrator/drive-state/<sha256(đường dẫn repo)>-<goal>.handovers.jsonl`
  — ngoài repo, cạnh drive-state, sống qua gate worktree sạch.
  `APOS_ORCHESTRATOR_HOME` đổi thư mục home này (test/lab).
- **`handover show <id>`** in đầy đủ bản ghi + ghi chú, chỉ đọc —
  worker mới bắt đầu từ `show` + trạng thái APOS, không cần brief gốc.
- **`handover accept <id> --as <worker>`** chỉ đúng người nhận, một lần
  duy nhất. Accept verify lại: delivery commit còn tồn tại và branch
  lúc create chưa bị dời (sha lệch), hash trạng thái APOS chưa đổi.
  Mọi ca lệch — accept lại, sai người nhận, sha đã lệch, trạng thái
  APOS đã đổi — đều **từ chối tường minh với lý do đọc được**, không
  im lặng. Accept ghi thêm một sự kiện vào file append-only (không sửa
  dòng cũ) và đó cũng là **khóa driver** của goal: từ lúc accept, chế
  độ drive (`--drive --as <worker>`) chỉ nhận người nhận; danh tính
  driver cũ, danh tính khác, hay thiếu `--as` đều bị từ chối rõ ràng
  thay vì ghi đè drive-state của nhau (wart hai driver cùng goal).
  Chưa có handover nào được accept thì drive mode giữ nguyên hành vi
  cũ, không cần `--as`.

Phân biệt với **`--handover <sha>`** sẵn có của chế độ drive: cờ đó bàn
giao một **commit** cho bước nộp gate (`package-submit`), còn
`handover create/accept/show` bàn giao một **gói việc dở dang** từ
người sang người. Hai cơ chế độc lập, dùng cùng lúc được: worker2
accept xong vẫn dùng `--handover <sha>` khi nộp commit của mình.
Orchestrator chỉ ghi và khóa — ai nhận là quyết định của người điều
phối, không phân công/lịch trình tự động, và không đòi APOS ghi nhận
chuyển giao.

**Live test handover lab** — `npm run test:live` dựng thêm kịch bản
`handover-lab` lặp lại can thiệp 5 với APOS thật: worker1 làm nửa
package rồi commit, `handover create` kèm ghi chú; worker2 chỉ đọc
`handover show` + trạng thái APOS (không đọc brief), accept, làm nốt
tới gate xanh và goal mẫu được đóng; kèm ca sai người nhận, accept
hai lần và driver cũ bị từ chối sau accept.

### Gate đỏ và số lần thử

Khi `package submit` trả về exit 1 (gate đỏ), vòng lặp quay lại bước
worker sửa code (`worker-fix`) rồi submit lại **commit mới** — không bao
giờ submit lại cùng một commit đã đỏ. Ở chế độ drive, sau khi Worker
fix xong bàn giao handover mới, lần gọi runner tiếp theo với
`--handover <sha mới>` trả `package-submit` với commit đó (luật machine
đường đỏ, xem mục "Tín hiệu code-ready"). Hết số lần thử tối đa thì vòng lặp
dừng và báo cáo human (`report-human-blocked`).

Số lần thử tối đa (`attemptsMax`): reader quét các output CLI nó đã đọc
(`inbox --json`, `plan --json`, `goal show`, `metrics show`) để tìm
appetite lộ ra dưới khóa `maxAttempts`. **Lưu ý: tên khóa này là phỏng
đoán** — hiện chưa lệnh CLI nào lộ appetite (xem APOS #69), nên reader
tìm khóa `maxAttempts` phòng khi một bản CLI sau này lộ ra. Giá trị
hiện ra phải là số nguyên dương mới được dùng, và được báo với nguồn
`attemptsMaxSource: "cli"`. Khi không có lệnh nào lộ appetite thì dùng
mặc định là **3** với nguồn `"default"` — đúng appetite đã duyệt của
GOAL-001 — và runner live in rõ là **đang dùng mặc định** vì CLI không
lộ appetite. `options.attemptsMax` truyền trực tiếp cho `readGoalState`
vẫn thắng cả hai. Giá trị `attemptsMax` trả về luôn ít nhất bằng
`attemptsUsed` (một appetite lộ ra mà nhỏ hơn số lần đã dùng thì được
nâng lên bằng `attemptsUsed`, nguồn vẫn là `"cli"`).

## Lệnh chỉ human được chạy

Vòng lặp **không bao giờ** tự chạy các lệnh sau (R-4). Danh sách đầy đủ,
khớp với `HUMAN_GATED_COMMANDS` trong `src/state-machine.ts`; hàm
`isHumanGated(command)` nhận diện cả dạng có tham số, ví dụ
`goal approve GOAL-001`:

- `goal approve`
- `goal appetite`
- `goal select`
- `outcome close`
- `outcome revise`
- `outcome stop`
- `gate confirm`
- `gate run --base`
- `blocker resolve`
- `setup approve`
- `exception approve --human`
- `bug approve`
- `maintenance approve`
- `hotfix`

Chỉ dạng có cờ mới bị chặn trong hai trường hợp: `gate run` trơn (không có
`--base`) và `exception approve` trơn (không có `--human`) không phải lệnh
human-gated. Vòng lặp cũng không bao giờ dùng `--on-behalf` khi human chưa
đồng ý rõ ràng.

## State reader

`readGoalState(projectPath, goalId, executor?, options?)` chỉ gọi 6 lệnh
đọc sau, không bao giờ gọi lệnh human-gated:

| Lệnh | Định dạng output |
|---|---|
| `inbox --json` | JSON (nguồn chính) |
| `plan --json` | JSON |
| `goal list` | text — không có cờ `--json` |
| `goal show <goalId>` | text — không có cờ `--json` |
| `metrics show <goalId>` | JSON mặc định, không cần cờ |
| `package list <goalId>` | JSON mặc định, không cần cờ — nguồn trạng thái theo từng package (GOAL-004) |

Reader không đọc trực tiếp file journal hay SQLite trong controller home;
CLI là giao diện duy nhất. Reader reject (throw) khi CLI fail (exit code
khác 0), output không parse được, hoặc không tìm thấy goal.

Cách map từ output CLI sang `GoalState` (đã ghim bằng test với output CLI
thật đã ghi lại trong `src/test-fixtures/`):

- `status` lấy từ `goal show`.
- `hasSetup` là `false` khi `goal show` báo "không có setup".
- `testsLocked` là `false` khi `goal show` báo "không có khoá test" (goal
  không ghim setup); nếu không, theo dòng "Test đã khoá" — khoá khi giá
  trị khác "không có".
- `attemptsUsed` là tổng số lần submit package (tổng `submitsByPackage`
  trong `metrics show`); riêng `redGates` không tính là lượt thử.
- `packageStatus`: `none` khi chưa submit lần nào; `red` khi mọi package
  đã submit đều đỏ (`redGates` bằng tổng số submit và lớn hơn 0);
  `pending` khi đã submit nhưng chưa có kết quả.
- `packages` (GOAL-004): map từng package id trong `package list` sang
  trạng thái của nó — APOS `pending` (đã đăng ký, chưa submit) thành
  `none`, APOS `submitted` (đã submit, chưa có kết quả) thành `pending`,
  `green` thành `green`, `red` thành `red`, `needs-human` thành
  `needs-human`. `goal show` không in bảng package và `metrics show`
  chỉ có tổng, nên `package list` là nguồn duy nhất cho trạng thái theo
  từng package. Khi lệnh này không gọi được (executor cũ chưa biết lệnh
  này, hoặc CLI lỗi), reader bỏ qua và để `packages` trống — các trường
  scalar Solo vẫn đúng như trước; output trả về (exit 0) mà parse lỗi
  thì reader reject như mọi nguồn khác.
- `integrationStatus` luôn là `"none"` (GOAL-004 — xem mục "Multi-WP"):
  không có lệnh đọc nào của APOS lộ kết quả integration gate
  (`integration prepare` chỉ chứng minh mọi package green và liệt kê
  commit green / conflict; `goal show` và `metrics show` không có kết
  quả gate), nên reader không đoán kết quả và không sửa tay state APOS.
  Driver chạy `integration gate` biết nó green nên chạy
  `integration complete` ngay trong cùng bước; đây là một APOS finding
  — cần một lệnh đọc như `integration status`, hoặc kết quả gate mới
  nhất trong `goal show` / `metrics show`.
- `attemptsMax` và `attemptsMaxSource`: xem mục "Tín hiệu code-ready"
  bên trên — reader quét output CLI tìm `maxAttempts` (phỏng đoán theo
  APOS #69); không có thì mặc định 3, nguồn `"default"`.

### Cách resolve APOS CLI

Khi không inject executor (test inject executor giả), reader mặc định chạy
`node <cli> --repo <projectPath> <args>`, với `<cli>` được resolve như sau:

1. Biến môi trường `APOS_CLI` nếu có (đường dẫn tới entry point của CLI
   APOS, ví dụ `~/workspace/apos/dist/cli.js`).
2. Nếu không có, thử đường dẫn sibling `../apos/dist/cli.js` tương đối từ
   repo này — repo orchestrator và repo APOS nằm cạnh nhau dưới cùng một
   thư mục cha trên máy này.
3. Nếu không có, thử `$HOME/workspace/apos/dist/cli.js` — đây là đường
   tìm được CLI trong worktree mới của gate, nơi không có repo APOS
   sibling (mỗi check của gate chạy trong một worktree mới riêng, xem
   APOS #70).
4. Nếu vẫn không có, tìm lệnh `apos` thực thi được trên PATH mà chạy
   được dưới `node` (file `.js` hoặc script có shebang node); một shell
   wrapper không chạy được dưới `node` sẽ bị bỏ qua.

Nếu tất cả đều không có, `readGoalState` (và live test) reject với lỗi
liệt kê mọi đường đã thử. APOS CLI là prerequisite của môi trường như
git và node — nó không đi kèm repo này; đặt `APOS_CLI` khi CLI nằm ở
đường khác. Thứ tự resolve này dùng chung cho reader và live test
(`src/apos-cli.ts`).

## Dry run

`npm run dry-run` chạy `runDryRun()` trong `src/loop.ts` trên bốn kịch bản
mẫu Solo và một kịch bản Multi-WP, đi bộ (walk) các trạng thái mẫu qua
`nextStep` / `nextStepForPackage` thật — chuỗi bước in ra là đáp án của
state machine, không phải chuỗi hardcode — và dừng ở human gate đầu tiên
của mỗi kịch bản:

- `with-setup`: lead-propose -> lead-commit -> tests-submit ->
  package-submit -> wait-human-close
- `without-setup`: lead-propose -> lead-commit -> worker-write-code ->
  package-submit -> wait-human-close
- `red-gate`: lead-propose -> lead-commit -> worker-write-code ->
  package-submit -> worker-fix -> package-submit -> report-human-blocked
- `code-ready` (GOAL-002): lead-propose -> lead-commit ->
  worker-write-code -> package-submit -> wait-human-close — đi qua trạng
  thái code-ready thật (handover đã kiểm chứng) thay vì chèn `pending`
  từ hư không như kịch bản cũ; đây là chuỗi đã kẹt ở vòng lặp live
  trước GOAL-002.
- `multi-wp` (GOAL-004): WP-A code-ready + WP-B red ->
  package-submit (WP-A) -> worker-fix (WP-B) -> integration-gate ->
  integration-complete -> wait-human-close — đi bộ qua
  `nextStepForPackage`, các bước mang `packageId` của đúng package.

Dry run không tạo commit, không gọi lệnh human-gated nào, không sửa file
thật. `humanGatedAttempted` là `false` ở mọi kịch bản; nếu chuỗi bước sai
hoặc có human-gated, entry `src/dry-run.ts` throw và thoát với exit code
khác 0.

## Kiểm chứng

- `npm test` — vitest: state machine, state reader (với output CLI thật
  đã ghi lại), dry run, và tài liệu này.
- `npm run build` — `tsc` (strict).
- `npm run dry-run` — `node dist/dry-run.js`.
- `npm run live -- --repo <project> --goal <id>` — runner live: đọc
  trạng thái thật qua CLI và in bước tiếp theo.
- `npm run test:live` — `node dist/live-test.js`: tự dựng project mẫu
  trong thư mục tạm và lái hai Goal thật từ selected tới green chỉ bằng
  runner ở chế độ drive — kịch bản `green-first` (green ngay lần nộp
  đầu) và `red-then-green` (đỏ một lần rồi green sau fix) — rồi lái thêm
  hai Goal mẫu Multi-WP 2 package (`multi-wp-green-first`,
  `multi-wp-red-then-green`, xem mục "Multi-WP") — xem ghi chú
  provisioning pty trong `src/live-test.ts`.
