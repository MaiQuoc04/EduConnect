# Prompt cho Claude Code — 5 file test còn thiếu (5.1 phần của Anh)

> **Ghi chú 10/12/2026 (QuocMDB): cách viết test trong file này đã được thay bằng `docs/testing-guide.md` (Vitest).**
> Không dùng các ràng buộc về `node:test`, `node --test`, "KHÔNG thêm package" hay khuôn `enrollmentDrop.test.js` bên dưới:
> test mới viết bằng Vitest trong `server/tests/unit/<cùng đường dẫn như src>/*.spec.js`, theo mục 5–7 của hướng dẫn.
> Phần phân tích testcase (mục 0, 1) vẫn dùng được. **Dữ liệu seed nhỏ và fixture ghi trong file này không dùng nữa
> (11/12/2026):** test Vitest chạy trên dữ liệu seed-full (giống DB chung); đổi dữ liệu theo mục 11 của hướng dẫn (bảng
> đổi tài khoản, SQL, `check-accounts.js`). AnhNT cập nhật các prompt theo Vitest (bước 5 của kế hoạch trong hướng dẫn).

Ngày 10/12/2026. Chạy từng prompt một, theo thứ tự ở mục cuối. Mỗi prompt = khối ràng buộc chung + phần riêng.

---

## 0. Hiện trạng — đã chạy thật lúc 02:40 ngày 10/12/2026

Toàn repo **292/292 pass, 0 fail**. Ba file test thuộc phần Anh:

| File test | Tests | Kết quả | Coverage file được test |
| --- | --- | --- | --- |
| `modules/students/enrollmentDrop.test.js` | 29 | 29 pass | `students.service.js` 77.00% line / 87.18% branch |
| `utils/moderation.test.js` | 27 | 27 pass | `utils/moderation.js` 98.88% / 98.20% |
| `utils/moderationCache.test.js` | 7 | 7 pass | `utils/moderationCache.js` 100% / 93.33% |

Đối chiếu với 5 sheet trong file 5.1 thì phần có code và phần có TC lệch nhau:

| Sheet | Nhóm hàm | TC | Có code? | Coverage thật |
| --- | --- | --- | --- | --- |
| students | `transferStudent` UTC001–013 | 13 | **không** | **0%** (dòng 693–805) |
| students | `promoteStudents` UTC014–024 | 11 | có, nhưng TC tả signature cũ | phủ |
| students | `linkParent` UTC025–033 | 9 | **không** | **0%** (dòng 533–574) |
| students | `dropStudent` UTC034–040 | 7 | có | phủ |
| students | `restoreStudent` UTC041–044 | 4 | có | phủ |
| students | `promoteStudents` UC-11 + khối 12 UTC045–056 | 12 | có | phủ |
| schoolposts | `createSchoolPost` UTC001–009, `resolveAudience` UTC010–016 | 16 | **không** | 45.36% / 70.00% — chỉ là phủ vạ lây |
| uploads | `confirmUpload` UTC001–014 | 14 | **không** | 43.85% line, **0% funcs** — vạ lây |
| moderation | 7 nhóm trên 4 file service | 40 | **không** | `moderationViolations.js` 51.22% line, **0% funcs** — vạ lây |
| utils | `vietnameseNameOrder` UTC024–032 | 9 | **không** | `nameSort.js` 100% line / 66.67% branch — vạ lây |

**Một chỗ lệch ngược.** Sheet `moderation` liệt kê `moderation.service.js`, `violations.service.js`, `rules.service.js`, `utils/moderationViolations.js` — không file nào trong số đó có test. Còn 34 test đang pass của `utils/moderation.js` và `utils/moderationCache.js` thì phủ code FE-08 tới 98%, mà hai file đó **không nằm trong sheet nào cả**, cũng không nằm trong danh sách 45 functions. Tức là công đã làm nhưng không được tính.

---

## 1. Làm TRƯỚC Prompt 1: UTC014–024 đang tả signature cũ

Đừng sinh code cho `promoteStudents` UTC014–024. Mười một dòng đó viết ngày 28/11, trước khi hàm đổi signature. UTC014 ghi Expected là `summary { total: 1, promoted: 1, skipped: 0 }` — ba trường. Hàm hiện tại trả bốn: `{ total, promoted, notPromoted, skipped }`, và bắt buộc có `fromClassId`.

Nếu để Claude Code dịch nguyên văn thì nó sinh ra 11 test fail, rồi sẽ có xu hướng sửa `students.service.js` cho khớp sheet — tức là sửa code cho vừa tài liệu sai.

Ba cách, chọn một:

1. **Gộp vào UTC045–056** (khuyến nghị): UTC045–056 đã tả đúng hàm hiện tại và đã có code chạy xanh. Xoá UTC014–024, đánh số lại 045–056 thành 014–025. Sheet còn 45 TC, không dòng nào mô tả sai.
2. **Sửa 11 dòng tại chỗ**: thêm `fromClassId` vào Input, thêm `notPromoted: 0` vào `summary`, đổi lớp nguồn khỏi 10A1 cho 7 dòng không chạy được. Giữ được mã UTC cũ nếu đã in ra đâu đó.
3. **Đánh N/A kèm lý do** cho 11 dòng và chỉ dùng UTC045–056. Nhanh nhất nhưng sheet mang 11 dòng chết.

Việc này phải nói với Quốc vì nó đổi `Number of TCs`. Cách 1 làm tổng file đi từ 611 xuống 600.

---

## 2. Khối ràng buộc chung — dán vào đầu MỌI prompt

```text
Repo EduConnect, làm trong server/. Node 22, ES modules, node:test, pg + SQL viết tay, không ORM.
Hạ tầng test đã có sẵn: src/testing/localDb.js. Danh sách test case: docs/testcases-5.1-phan-cua-Anh.md

RÀNG BUỘC CỨNG — vi phạm thì DỪNG và báo, không tự xử lý:
1. KHÔNG sửa bất kỳ file nào trong server/src/ và server/scripts/. Việc duy nhất được làm là
   TẠO MỚI file *.test.js. Kể cả khi test fail vì code có bệnh: báo lại, để nguyên code.
2. KHÔNG sửa dev-local-db.js và không sửa file seed .sql. Dữ liệu nào test cần mà seed không
   có thì test tự INSERT trong transaction của chính nó.
3. KHÔNG thêm package vào package.json hay package-lock.json. Chỉ dùng node:test,
   node:assert/strict và package đã có trong package.json.
   NGOẠI LỆ: được phép chạy `npm install --no-save embedded-postgres@17.2.0-beta.15` để cài lại
   binary PostgreSQL khi dev-local-db.js báo ERR_MODULE_NOT_FOUND hoặc khi thư mục
   node_modules/@embedded-postgres/windows-x64 rỗng. Lệnh này không đổi package.json. Chạy nó
   trên Windows, từ server/.
4. KHÔNG sửa các file test đã tồn tại.
5. KHÔNG đổi một dòng nào trong docs/testcases-5.1-phan-cua-Anh.md. Nếu một TC mô tả sai so với
   code thì viết test theo CODE, để test đó fail, và báo lại chính xác chỗ lệch. Đừng tự sửa TC
   và đừng tự sửa code.

KHUÔN MẪU — theo đúng src/modules/students/enrollmentDrop.test.js:
- import src/testing/localDb.js TRƯỚC, rồi mới await import() code cần test. Thứ tự này bắt buộc:
  localDb.js đặt biến môi trường DB trước khi config/env.js đọc .env.
- Lấy từ localDb.js: skipReason, rollbackEachTest, value, userId, lastLog, actorOf, appError.
- describe('<function>', { skip: skipReason }, () => {
      rollbackEachTest({ beforeEach, afterEach, after });
      ...
  })
- MỖI it() MỞ ĐẦU bằng đúng mã UTC của sheet:
      it('UTC001 transfer a student to a class of the same grade', async () => { ... })
  Bắt buộc. Mã UTC là thứ nối sheet với code; thiếu nó thì không kiểm chéo được.
- Một describe con cho mỗi nhóm hàm, tên describe = tên hàm như trong sheet.

CÁCH VIẾT ASSERT:
- Mỗi TC phải SELECT kiểm DB thật, không chỉ kiểm giá trị trả về. Expected của sheet nói bảng nào
  đổi thì phải SELECT bảng đó. "nothing saved" => SELECT và assert số dòng không đổi.
- Lỗi: await assert.rejects(fn(), appError(status, code, details)) — dùng đúng helper này.
- Log: so sánh await lastLog('<ACTION>') với detail mong đợi bằng assert.deepEqual.
- Dùng assert.deepEqual cho object, assert.equal cho giá trị đơn. Không dùng assert.ok(x) cho
  thứ có thể so bằng.

CÔ LẬP VÀ TÍNH LẶP LẠI:
- Không phụ thuộc ngày hệ thống. TC nào liên quan năm học đã kết thúc hoặc phân công còn hiệu lực
  thì TỰ chạy UPDATE school_years SET start_date/end_date = CURRENT_DATE +/- n trong chính test đó.
  Lý do: lockOpenYear, activeClassesOfStudents và leaveParentClassGroups đều so với CURRENT_DATE,
  nên test dựa vào ngày trong seed sẽ đổi hành vi sau 31/05/2027.
- Không TC nào được phụ thuộc kết quả của TC khác. Pre-condition nào cần thì tự dựng trong test đó.
- Không hardcode id. Tra bằng student_code / username / class_name + year_name như enrollmentDrop.test.js
  đã làm (studentIdOf, yearIdOf, classIdOf, groupIdOf).

SAU KHI VIẾT XONG, tự chạy và báo lại:
  1) node scripts/dev-local-db.js          (giữ chạy, mở terminal riêng, từ server/)
  2) node --test --experimental-test-coverage <file test vừa tạo>
Báo lại: số test pass/fail, và line % + branch % của file service được test. Nếu có test fail,
liệt kê mã UTC nào fail và lý do — KHÔNG sửa code để nó pass.
```

---

## 3. Prompt 1 — `transferStudent`, 13 TC

```text
[dán khối ràng buộc chung ở trên vào đây]

Việc: tạo MỚI file server/src/modules/students/transferStudent.test.js

Code cần test: transferStudent() trong src/modules/students/students.service.js (dòng 692-805) và
hàm phụ moveClassGroups() (dòng 806-819). Hiện coverage của hai hàm này là 0%.

Test case: đọc docs/testcases-5.1-phan-cua-Anh.md, sheet students, nhóm "transferStudent()" —
UTC001 đến UTC013. Dịch mỗi dòng thành một it().

Lưu ý về fixture, đã kiểm với seed hiện tại:
- UTC001 ghi "10A2 has 3 class groups, no members" — KHÔNG đúng nữa: gvph2 đang ở trong 10A2.
  Viết test theo code, để nó fail nếu lệch, và báo lại.
- UTC003 nói hanttn có hai con trong 10A1. Trong seed hiện tại tài khoản có đúng tình huống đó là
  gvph4 (phụ huynh của HS9006 và HS9007). Dùng dữ liệu nào thì ghi rõ trong comment đầu file.
- UTC011-013 cần lớp đích có 45 và 55 học sinh (ngưỡng recommended/maximum). Seed không có lớp nào
  như vậy: test phải TỰ INSERT đủ số học sinh vào lớp đích trong transaction của nó.
- Ba tài khoản gvph1 (GV bộ môn kiêm phụ huynh, phân công còn hiệu lực) và gvph6 (phân công hết hạn
  01/10/2026) tồn tại trong seed cho đúng các nhánh của leaveParentClassGroups. Nếu UTC001-013 không
  dùng tới chúng, báo lại là có nhánh chưa có TC — đừng tự thêm TC.

Đầu file viết comment theo đúng kiểu của enrollmentDrop.test.js: use case, ngày, người viết (AnhNT),
và liệt kê dữ liệu seed mà file này dùng.
```

---

## 4. Prompt 2 — `linkParent`, 9 TC

```text
[dán khối ràng buộc chung]

Việc: tạo MỚI file server/src/modules/students/linkParent.test.js

Code cần test: linkParent() trong src/modules/students/students.service.js (dòng 533-574), cùng các
hàm phụ nó gọi: saveParentLinks (487-520), lockStudent (521-532), activeClassesOfStudents (453-466),
joinClassGroups (901-961), classGroupWarnings (962-991). Hiện tất cả 0%.

Test case: docs/testcases-5.1-phan-cua-Anh.md, sheet students, nhóm "linkParent()" — UTC025 đến UTC033.

Lưu ý:
- BẪY QUAN TRỌNG: tham số parentId là parents.parent_id, KHÔNG phải users.user_id. Tra bằng
      SELECT p.parent_id FROM parents p JOIN users u USING (user_id) WHERE u.username = $1
  Nếu truyền user_id thì code trả MSG_PARENT_NOT_FOUND và TC sẽ "pass" vì lý do sai.
- Thứ tự kiểm trong code: MSG_PARENT_NOT_FOUND -> MSG_USER_NOT_PARENT -> MSG_LINK_ALREADY_EXISTS
  -> MSG_MAX_PARENTS_REACHED. UTC029 và UTC030 đi vào hai nhánh khác nhau, đừng gộp.
- linkParent KHÔNG ghi activity_logs (business-rules §13). Cả 9 TC đều Log Message: N/A — đừng
  assert lastLog, và đừng coi việc không có log là thiếu sót.
- Hằng số MAX_PARENTS_PER_STUDENT (= 2) và RELATIONSHIP_TYPES được export từ students.service.js.
  Import chúng, đừng hardcode số. details của MSG_MAX_PARENTS_REACHED là { max: 2 }.
- TC nào về cảnh báo (warnings) thì phải assert đúng mã cảnh báo trong mảng warnings trả về, không
  chỉ assert mảng không rỗng.
- Kiểm cả bảng student_parents VÀ bảng group_members: linkParent vừa tạo liên kết vừa cho phụ huynh
  vào nhóm lớp. Dòng group_members có thể là dòng cũ được mở lại (left_at về NULL) chứ không phải
  dòng mới — kiểm member_id nếu TC nói tới.
- Đã đối chiếu cả 9 dòng TC với fixture hiện tại (10/12/2026), KHÔNG dòng nào lạc hậu:
  phthu1..phthu3 có role PARENT và chưa có con; HS9010, HS9011, HS9012 chưa có phụ huynh (seed chỉ
  gán phụ huynh cho HS9003, HS9004, HS9005, HS9006, HS9007, HS9008, HS9009, HS9014); HS9013 DROPPED
  ở 10A1; HS9016 học 10A3 và 10A3 không có nhóm nào; maitt có dòng trong bảng parents nhưng KHÔNG có
  role PARENT. Nếu vẫn gặp fail, báo lại trước khi sửa bất cứ thứ gì.
```

---

## 5. Prompt 3 — `schoolposts`, 16 TC

```text
[dán khối ràng buộc chung]

Việc: tạo MỚI file server/src/modules/schoolposts/schoolposts.test.js

Code cần test: createSchoolPost() và resolveAudience() trong
src/modules/schoolposts/schoolposts.service.js. Hiện coverage 45.36% line / 70.00% branch, và đó chỉ
là phủ vạ lây từ enrollmentDrop.test.js chứ không có test nào nhắm vào hai hàm này.

Test case: docs/testcases-5.1-phan-cua-Anh.md, sheet schoolposts:
- createSchoolPost: UTC001 đến UTC009
- resolveAudience: UTC010 đến UTC016

Lưu ý:
- resolveAudience là nền của toàn bộ quyền xem bài: nó dựng classIds + roles từ userId và activeRole.
  Mỗi TC phải assert chính xác mảng classIds (dùng assert.deepEqual sau khi sort), không assert length.
- Phần audience dùng các khối SQL dùng lại: classAudienceSql, audienceMatchSql, targetMatchSql,
  roleMatchSql, homeroomMatchSql, visibleSchoolPostsSql, recipientsSql. Nếu một TC đòi hành vi khác
  với khối SQL đó, báo lại, đừng sửa SQL.
- Các vai trò cần phủ: STUDENT, PARENT, TEACHER (GV bộ môn), homeroom teacher, SCHOOL_MANAGER.
  Tài khoản tương ứng tra trong scripts/dev-local-db.js.
```

---

## 6. Prompt 4 — `confirmUpload`, 14 TC

```text
[dán khối ràng buộc chung]

Việc: tạo MỚI file server/src/modules/uploads/uploads.test.js

Code cần test: confirmUpload() trong src/modules/uploads/uploads.service.js.
Hiện 43.85% line và 0% funcs — tức là chưa có test nào gọi vào nó.

Test case: docs/testcases-5.1-phan-cua-Anh.md, sheet uploads, UTC001 đến UTC014.

Lưu ý quan trọng:
- Luồng upload là: POST /uploads/sign cấp một ticket JWT mang purpose (KHÔNG có bảng pending), client
  PUT thẳng lên storage, rồi POST /uploads/confirm. confirmUpload đọc 4 KB đầu để nhận magic byte rồi
  gọi insertAttachments.
- localDb.js đã đặt STORAGE_DRIVER=local, nên không gọi ra mạng. Tự tạo file thật trong thư mục
  upload local nếu TC cần một file để sniff.
- Ticket JWT: dùng package jsonwebtoken đã có, ký bằng env.jwt.secret như enrollmentDrop.test.js làm.
- TC về magic byte phải dựng buffer có đúng signature của định dạng đó (PNG, JPEG, PDF...), không
  chỉ đặt tên file .png.
- Giới hạn kích thước và số lượng đọc từ getAttachmentLimits / getNumberSetting, hai hàm này truy vấn
  qua pool.query trực tiếp. rollbackEachTest đã chuyển hướng pool.query nên không cần làm gì thêm.
```

---

## 7. Prompt 5 — `moderation`, 40 TC, 4 file service

Làm theo bốn lượt nhỏ, đừng một lượt cho cả 40 TC.

```text
[dán khối ràng buộc chung]

Việc: tạo MỚI bốn file test cho khối Community Standards của FE-08. Làm LẦN LƯỢT, chạy xanh file
này rồi mới sang file sau:

(a) server/src/utils/moderationViolations.test.js
    Hàm: reportCategory() trong src/utils/moderationViolations.js
    TC: docs/testcases-5.1-phan-cua-Anh.md, sheet moderation, UTC001-UTC006
    Hàm thuần, không cần DB: dùng describe thường, KHÔNG cần skipReason và rollbackEachTest.

(b) server/src/modules/moderation/moderation.service.test.js
    Hàm: parseMessageReport() UTC007-UTC013, resolveMessageReport() UTC014-UTC020,
         readReportContext() UTC037-UTC040
    Cần DB: dùng đầy đủ khuôn mẫu localDb.js.

(c) server/src/modules/moderation/violations.service.test.js
    Hàm: unhideViolation() trong violations.service.js, UTC021-UTC025

(d) server/src/modules/moderation/rules.service.test.js
    Hàm: createRule() / updateRule() UTC026-UTC032, testRules() UTC033-UTC036

Lưu ý:
- ĐỪNG sửa và đừng trùng với hai file test đã có là src/utils/moderation.test.js (27 test) và
  src/utils/moderationCache.test.js (7 test). Hai file đó test utils/moderation.js và
  utils/moderationCache.js, là code khác, và đang pass hết.
- moderationCache không bao giờ chờ DB (fail-open): nếu nạp rule lỗi thì bộ kiểm tắt chứ không throw.
  TC nào đi qua cache phải tính tới điều đó.
- normalizeText chuẩn hoá tiếng Việt qua 6 bước; buildRuleIndex dựng ba lớp exact/folded/substituted.
  Nếu TC của createRule/testRules nói về cách khớp, đọc utils/moderation.js để hiểu rồi mới viết.
```

---

## 8. Prompt 6 — `vietnameseNameOrder`, 9 TC

```text
[dán khối ràng buộc chung — nhưng BỎ phần localDb.js, hàm này không cần DB]

Việc: tạo MỚI file server/src/utils/nameSort.test.js

Code cần test: vietnameseNameOrder() trong src/utils/nameSort.js.
Hiện 100% line nhưng chỉ 66.67% branch, và đó là phủ vạ lây — chưa có test nào nhắm vào nó.

Test case: docs/testcases-5.1-phan-cua-Anh.md, sheet utils, nhóm "vietnameseNameOrder() – nameSort.js
– Anh" — UTC024 đến UTC032. Chỉ làm nhóm này; ba nhóm còn lại trong sheet utils là của Quốc và Linh.

Hàm thuần: describe thường, không skipReason, không rollbackEachTest, không import localDb.js.
Mục tiêu là đẩy branch lên 100%: nếu sau khi viết hết 9 TC mà branch vẫn dưới 100%, báo lại nhánh
nào chưa phủ (số dòng) — đừng tự thêm TC ngoài sheet.
```

---

## 9. Thứ tự chạy và cách kiểm sau mỗi prompt

1. Chốt cách xử lý UTC014–024 với Quốc (mục 1). Chưa chốt thì vẫn chạy được Prompt 1–6, chỉ là sheet còn 11 dòng mô tả sai.
2. Copy `testcases-5.1-phan-cua-Anh.md` vào `server/docs/` để các prompt tham chiếu được.
3. Chạy Prompt 1 → 2 → 3 → 4 → 5 (a,b,c,d) → 6. Sau mỗi prompt, trước khi sang prompt sau:

```bash
# terminal 1, từ server/
node scripts/dev-local-db.js

# terminal 2, từ server/
node --test --experimental-test-coverage src/<file vừa tạo>
node --test --experimental-test-module-mocks     # cả suite, phải vẫn 292+ pass / 0 fail
```

4. Kiểm mã UTC khớp sheet — chạy lệnh này, số lượng phải đúng với sheet:

```bash
grep -ohE "UTC[0-9]{3}" src/modules/students/transferStudent.test.js | sort -u | wc -l   # phải = 13
grep -ohE "UTC[0-9]{3}" src/modules/students/linkParent.test.js | sort -u | wc -l        # phải = 9
grep -ohE "UTC[0-9]{3}" src/modules/schoolposts/schoolposts.test.js | sort -u | wc -l    # phải = 16
grep -ohE "UTC[0-9]{3}" src/modules/uploads/uploads.test.js | sort -u | wc -l            # phải = 14
grep -ohE "UTC[0-9]{3}" src/utils/nameSort.test.js | sort -u | wc -l                     # phải = 9
```

5. Mỗi lần một file chạy xanh, ghi Round 1 = Passed + ngày + Tester vào đúng các dòng UTC đó trong sheet. Đừng để dồn tới cuối.

### Hai việc phải bàn với Quốc

- **Số function của sheet `students`.** Thêm `transferStudent` và `linkParent` thì không đổi (đã có trong sheet). Nhưng `dropStudent` + `restoreStudent` đã làm `Test Cases` E11 đi từ 3 lên 5 functions, còn ghi chú `Test Statistics` B7 vẫn ghi "54 functions" và `Cover` chưa có dòng Record of change mới.
- **Cột Passed của `Test Statistics` đọc Round 3**, không đọc Round 1 (`C14 = students!B7`). Nên dù Round 1 xanh hết, "Test successful coverage" của cả file vẫn là 0.00% cho tới khi có Round 2 và Round 3. Ba vòng cùng một ngày thì hội đồng hỏi là trả lời không được, nên cần lịch chạy ba vòng thật.

---

## 10. Prompt 7 — `promoteStudents` UTC014–024, 11 TC (thêm 10/12/2026)

Mười một dòng này đã được **viết lại ngày 10/12/2026** trong `docs/testcases-5.1-phan-cua-Anh.md`: thêm `fromClassId`, `summary` 4 trường, và đổi lớp nguồn từ 10A1 sang lớp chỉ có một học sinh. Chúng kiểm **8 nhánh mà UTC045–056 không chạm tới**, nên không được xoá.

```text
[dán khối ràng buộc chung ở mục 2]

Việc: tạo MỚI file server/src/modules/students/promoteStudents.test.js

Code cần test: promoteStudents() trong src/modules/students/students.service.js (dòng 1044-1354).
Hàm này ĐÃ có test ở src/modules/students/enrollmentDrop.test.js (12 TC, UTC045-056) — KHÔNG sửa file đó,
KHÔNG trùng lặp với nó. File mới chỉ làm UTC014-UTC024.

Test case: docs/testcases-5.1-phan-cua-Anh.md, sheet students, nhóm "promoteStudents() – students.service.js"
— UTC014 đến UTC024. Mười một dòng này vừa được viết lại hôm nay, đã khớp signature hiện tại.

TÁM NHÁNH UTC045-056 CHƯA PHỦ, đây là lý do 11 TC này tồn tại:
  UTC014 WARN_CLASS_HAS_NO_GROUPS        UTC020 MSG_SCHOOL_YEAR_NOT_FOUND
  UTC015 WARN_CLASS_GROUPS_MISSING       UTC021 MSG_INVALID_YEAR_ORDER
  UTC019 SKIP_STUDENT_NOT_FOUND          UTC022 MSG_NOT_NEXT_SCHOOL_YEAR
  UTC023 MSG_CLASS_NOT_FOUND (lớp ĐÍCH sai năm, khác UTC050 là lớp NGUỒN sai năm)
  UTC024 MSG_CLASS_OVER_WARNING khi lên lớp
UTC016, UTC017, UTC018 trùng nhánh SKIP_* với UTC049 nhưng kiểm riêng từng mã và kiểm details,
nên vẫn viết đủ.

LƯU Ý QUAN TRỌNG:
- Lớp nguồn là 10A3 (2026-2027) hoặc 11D1 (2026-2027), KHÔNG dùng 10A1. Lý do: 10A1 có 12 học sinh
  STUDYING, nên luật UC-140 bắn MSG_PROMOTE_INCOMPLETE trước khi tới nhánh cần test. 10A3 có đúng
  một em (HS9016), 11D1 của 2026-2027 có đúng một em (HS2501).
- Seed KHÔNG có năm 2028-2029. UTC022 phải tự INSERT năm đó trong transaction của nó.
- UTC024 phải tự ghi cài đặt sĩ số 45/55 và tự INSERT 45 học sinh vào 11A1 của 2027-2028.
- UTC017 phải tự INSERT trước một enrollment của HS9016 ở 11A1 (2027-2028).
- summary có ĐÚNG 4 trường { total, promoted, notPromoted, skipped }. Nhóm khối 12 có thêm
  trường graduating, nhưng 11 TC này không phải khối 12 nên KHÔNG có trường đó.
- UTC020-022 là lỗi về năm học. Code phải kiểm năm TRƯỚC khi kiểm fromClassId và trước luật
  MSG_PROMOTE_INCOMPLETE. Nếu thực tế không phải vậy (ví dụ MSG_PROMOTE_INCOMPLETE bắn trước),
  BÁO LẠI, đừng đổi TC và đừng đổi code.
- UTC018 kiểm details { fromGradeLevel: '11', toGradeLevel: '10' }. Nếu code trả details khác,
  báo lại hình dạng thật.
- Deadlock: file này cũng dời ngày năm học. Dùng CÙNG hàm openCurrentYear() như 5 file kia, kèm
  câu SELECT ... ORDER BY school_year_id FOR UPDATE để khoá theo thứ tự cố định.
- Mỗi it() mở đầu bằng mã UTC. Sau khi xong, số mã UTC phân biệt phải đúng 11:
      grep -ohE "UTC[0-9]{3}" src/modules/students/promoteStudents.test.js | sort -u | wc -l
```
