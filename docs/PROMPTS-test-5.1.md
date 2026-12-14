# Prompt cho Claude Code — unit test 5.1 (phần của Anh)

Cập nhật **11/12/2026 (AnhNT)** — bước 5 của kế hoạch trong `docs/testing-guide.md` mục 10.

> **15/12/2026 (QuocMDB):** seed nhỏ và cổng 55432 đã bị xoá. Chỉ còn một DB local, dữ liệu đầy đủ, cổng 55433.

File này trước đây là bộ prompt để **sinh 5 file test còn thiếu** bằng `node:test`. Việc đó xong rồi: 14 file test
của phần Anh đã chuyển hết sang **Vitest** trong `server/tests/unit/`, chạy trên **seed-full**, và `src/` không còn
file `*.test.js` nào của Anh. Nên các prompt sinh code cũ không còn dùng được — xem lại trong lịch sử git nếu cần
(`git log -p docs/PROMPTS-test-5.1.md`).

Phần còn giữ giá trị và đã viết lại cho Vitest: **khối ràng buộc chung** (mục 2), **prompt chuyển một file cũ**
(mục 3) — 16 file `node:test` của Dũng, Khánh, Linh và Quốc vẫn chờ chuyển, **bản đồ dữ liệu seed-full** (mục 4) và
**các bẫy đã làm test fail thật** (mục 5). Quy tắc chuẩn vẫn ở `docs/testing-guide.md`; file này chỉ là phần dán vào
prompt và kinh nghiệm thực tế.

---

## 1. Hiện trạng — chạy thật 07:26 ngày 11/12/2026

`npm test` từ `server/`: **249 test `node:test` cũ + 304 test Vitest, 0 fail.** Nay chỉ còn một DB
local: `node scripts/dev-local-db.js` (cổng 55433, dữ liệu đầy đủ).

14 file của phần Anh, 180 test, số test giữ **đúng bằng** file `node:test` cũ:

| File Vitest | Test | Cần DB | Sheet 5.1 |
| --- | --- | --- | --- |
| `tests/unit/utils/moderation.spec.js` | 27 | không | không thuộc sheet nào |
| `tests/unit/utils/moderationCache.spec.js` | 7 | không | không thuộc sheet nào |
| `tests/unit/utils/occupation.spec.js` | 5 | không | không thuộc sheet nào |
| `tests/unit/utils/nameSort.spec.js` | 9 | 4 case cần ICU | utils UTC024–032 |
| `tests/unit/utils/moderationViolations.spec.js` | 6 | không | moderation UTC001–006 |
| `tests/unit/modules/moderation/moderation.service.spec.js` | 18 | 11 case | moderation UTC007–020, UTC037–040 |
| `tests/unit/modules/moderation/violations.service.spec.js` | 5 | có | moderation UTC021–025 |
| `tests/unit/modules/moderation/rules.service.spec.js` | 11 | có | moderation UTC026–036 |
| `tests/unit/modules/uploads/uploads.spec.js` | 14 | có | uploads UTC001–014 |
| `tests/unit/modules/schoolposts/schoolposts.spec.js` | 16 | có | schoolposts UTC001–016 |
| `tests/unit/modules/students/linkParent.spec.js` | 9 | có | students UTC025–033 |
| `tests/unit/modules/students/promoteStudents.spec.js` | 11 | có | students UTC014–024 |
| `tests/unit/modules/students/transferStudent.spec.js` | 13 | có | students UTC001–013 |
| `tests/unit/modules/students/enrollmentDrop.spec.js` | 29 | có | students UTC034–056 |

Chỗ lệch mà mục 0 của bản cũ nêu (sheet liệt kê hàm không có test, còn `utils/moderation.js` có 34 test mà không
nằm trong sheet nào) **vẫn còn** về mặt tài liệu: ba file `moderation.spec.js`, `moderationCache.spec.js`,
`occupation.spec.js` phủ code FE-08 và FE-14 tới 98% nhưng không có dòng TC nào trong Report 5.1. Nếu muốn tính công
đó thì phải thêm nhóm hàm vào sheet — việc này đổi `Number of TCs`, phải bàn với Quốc.

---

## 2. Khối ràng buộc chung — dán vào đầu MỌI prompt viết test mới

```text
Repo EduConnect, làm trong server/. Node >= 20.19, ES modules, pg + SQL viết tay, không ORM.
Framework test: Vitest 4.1.12. Quy tắc bắt buộc: docs/testing-guide.md (đọc mục 2, 5, 6, 7).
Hạ tầng test: server/tests/helpers/localDb.js. Danh sách test case: docs/testcases-5.1-phan-cua-Anh.md

RÀNG BUỘC CỨNG — vi phạm thì DỪNG và báo, không tự xử lý:
1. KHÔNG sửa bất kỳ file nào trong server/src/ và server/scripts/. Việc duy nhất được làm là
   TẠO MỚI file server/tests/unit/<cùng đường dẫn như src>/*.spec.js. Kể cả khi test fail vì
   code có bệnh: báo lại, để nguyên code.
2. KHÔNG sửa dev-local-db.js, file seed .sql, hay scripts/seed-full/*. Dữ liệu nào test cần mà
   seed-full không có thì test TỰ dựng trong transaction của chính nó (hướng dẫn mục 11 bước 5).
3. KHÔNG thêm package và KHÔNG đổi phiên bản trong package.json / package-lock.json.
   NGOẠI LỆ: được chạy `npm install --no-save embedded-postgres@17.2.0-beta.15` để cài lại binary
   PostgreSQL khi dev-local-db.js báo thiếu module. Lệnh này không đổi package.json.
4. KHÔNG sửa file test của người khác, kể cả file .spec.js đã tồn tại.
5. KHÔNG đổi một dòng nào trong docs/testcases-5.1-phan-cua-Anh.md. Nếu một TC mô tả sai so với
   code thì viết test theo CODE, để test đó fail, và báo lại chính xác chỗ lệch.

KHUÔN MẪU — theo đúng hướng dẫn mục 5, và xem tests/unit/modules/attendance/attendance.unit.spec.js
(file mẫu của Quốc) hoặc tests/unit/modules/students/transferStudent.spec.js:
- import { ... } from 'vitest' TRƯỚC, rồi import tests/helpers/localDb.js, RỒI MỚI
  await import('@src/...') code cần test. Thứ tự này bắt buộc: localDb.js đặt biến môi trường DB
  trước khi config/env.js đọc .env, nếu đảo thì test chạm vào DB Supabase chung.
- Lấy từ localDb.js: skipReason, rollbackEachTest, value, userId, lastLog, actorOf.
  localDb.js KHÔNG export appError (bản node:test cũ có) — xem phần assert lỗi bên dưới.
- describe.skipIf(skipReason)('<hàm>() – <tên file>', () => {
      rollbackEachTest();          // gọi MỘT LẦN mỗi file, ở describe ngoài cùng
      ...
  })
- Dùng test(), không dùng it().
- MỖI test() MỞ ĐẦU bằng đúng mã UTC của sheet:
      test('UTC001 transfer a student to a class of the same grade', async () => { ... })
  Mã UTC là thứ nối sheet với code; thiếu nó thì không kiểm chéo được bằng `npx vitest list`.
- Tên describe = dòng nhóm hàm trong sheet, ví dụ 'reportCategory() – utils/moderationViolations.js'.
- Comment đầu file: Report 5.1, tên sheet, FE, AnhNT, hàm + file được test, khoảng mã UTC, có cần
  DB không, VÀ liệt kê tài khoản seed-full đã dùng kèm ĐẶC ĐIỂM vì sao chọn tài khoản đó.

CÁCH VIẾT ASSERT:
- Mỗi TC phải SELECT kiểm DB thật, không chỉ kiểm giá trị trả về. "nothing saved" => đếm số dòng
  trước và sau rồi so bằng nhau.
- Lỗi nghiệp vụ: await expect(fn()).rejects.toMatchObject({ status, code }).
  Nếu TC đòi so `details` BẰNG NHAU (không phải khớp một phần) thì bắt lỗi rồi so riêng:
      const err = await fn().then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_X' });
      expect(err.details).toEqual({ field: 'y' });
  Lý do: toMatchObject khớp LỒNG NHAU theo kiểu một phần, nên details có thêm khoá vẫn pass.
- Hàm đồng bộ: expect(() => fn()).toThrow(expect.objectContaining({ status, code, details })).
- Log: expect(await lastLog('<ACTION>')).toEqual({ user_id, target_type, detail }).
- Dùng toEqual cho object/mảng, toBe cho giá trị đơn. Không dùng toBeTruthy cho thứ so bằng được.
- COUNT(*) trả về NUMBER (config/db.js parse INT8), nên toBe(0) đúng. Nhưng BIGINT[] như
  rule_ids thì KHÔNG được parse: nó về dạng mảng chuỗi, so với [String(ruleId)].

CÔ LẬP VÀ TÍNH LẶP LẠI:
- Không phụ thuộc ngày hệ thống. TC nào liên quan năm học hay phân công còn hiệu lực thì TỰ chạy
  UPDATE school_years SET start_date/end_date = CURRENT_DATE +/- n trong chính test đó, và lock
  các dòng trước bằng SELECT ... ORDER BY school_year_id FOR UPDATE để các file không deadlock.
- Không TC nào được phụ thuộc kết quả của TC khác. Chạy riêng `npx vitest run -t "UTCxxx"` phải
  ra cùng kết quả.
- Không hardcode id. Tra bằng student_code / username / class_name + year_name.

SAU KHI VIẾT XONG, tự chạy và báo lại:
  1) node scripts/dev-local-db.js    (giữ chạy, terminal riêng, từ server/, ~1 phút)
  2) npx vitest run <file spec vừa tạo>
  3) npx vitest run <file spec> -t "UTCxxx"   (vài case lẻ, để chứng minh không phụ thuộc nhau)
Báo lại: số test pass/fail, và nếu có fail thì mã UTC nào fail và lý do — KHÔNG sửa code cho pass.
```

---

## 3. Prompt chuyển một file `node:test` cũ sang Vitest

Dùng khi chủ module chuyển file của mình (bảng phân công ở `docs/testing-guide.md` mục 10, bước 4). Bản này là bản
mục 11.4 của hướng dẫn, thêm những gì đã học được khi chuyển 14 file.

```text
Chuyển file test cũ server/src/<đường dẫn>/<tên>.test.js (node:test)
sang Vitest theo docs/testing-guide.md (mục 5–7 và mục 11).
File mới: server/tests/unit/<cùng đường dẫn>/<tên>.spec.js

GIỮ NGUYÊN: từng case, thứ tự case, mã UTC nếu có, và kết quả mong đợi. Số test của file mới phải
BẰNG file cũ — đo số test file cũ bằng `node --test <file cũ>` TRƯỚC khi chuyển.

ĐỔI CÚ PHÁP: bảng ở cuối mục 10 của hướng dẫn (node:test -> vitest, it -> test, before -> beforeAll,
assert.* -> expect, mock.method -> vi.spyOn, rollbackEachTest({...}) -> rollbackEachTest(),
'../../testing/localDb.js' -> '../../../helpers/localDb.js', './x.service.js' -> '@src/modules/x/x.service.js').

ĐỔI DỮ LIỆU sang seed-full — đây là phần nặng, không phải đổi cú pháp:
1. Liệt kê MỌI tài khoản / lớp / fixture mà file cũ dùng, kèm ĐẶC ĐIỂM mà case cần (vai trò, có
   email hay không, có SĐT, LOCKED, phải đổi mật khẩu, chủ nhiệm lớp nào, dạy môn gì ở lớp nào,
   có mấy con, đang học lớp nào, có bao nhiêu phụ huynh).
2. Chọn dữ liệu seed-full CÙNG ĐẶC ĐIỂM: xem bảng 11.2 của hướng dẫn trước, không có thì tra SQL
   trên DB 55433 (mẫu câu ở mục 11.3).
3. Kiểm bằng `node scripts/seed-full/check-accounts.js <username> ...` (chỉ đọc DB chung).
   SAME = dùng được. DIFFERENT = đọc dòng khác biệt: nếu chỉ là dữ liệu nhóm thử thêm mà case
   không dựa vào (ví dụ đã được xếp lớp năm 2027-2028) thì vẫn dùng được.
   NOT in the local full data = tài khoản seed nhỏ, không được dùng.
4. Thứ seed-full KHÔNG CÓ thì dựng trong transaction của test, trên tài khoản / lớp thật, và ghi rõ
   "dựng trong test" vào comment đầu file và vào cột Pre-conditions của Excel.
5. Expected PHỤ THUỘC SỐ LƯỢNG (sĩ số lớp, số thông báo, số dòng trả về) thì tính từ DB ngay trong
   test, hoặc đặt số mới theo seed-full. KHÔNG giữ số của seed nhỏ.
6. Cài đặt hệ thống lấy theo DB chung (kept-shared.json): khoá sau 3 lần sai, 4 phút, không phải 5/5.

BÁO LẠI: bảng "dữ liệu cũ -> dữ liệu mới + đặc điểm", số test trước / sau, kết quả chạy thật, và
danh sách những tình huống phải dựng trong transaction. KHÔNG xoá file cũ khi chưa pass đủ số test.
KHÔNG sửa test, seed, hay code của module khác.
```

---

## 4. Bản đồ dữ liệu seed-full theo từng file

Để không phải tra lại, và để khi sửa một file thì biết file nào dùng cùng tài khoản.

| Tài khoản seed-full | Đặc điểm được dùng | File spec dùng tới |
| --- | --- | --- |
| `sm.binhnv` | School Manager quyết định | 6 file (moderation x3, uploads, schoolposts, promoteStudents, enrollmentDrop) |
| `sm.haltt` | School Manager thứ hai | `uploads`, `schoolposts` |
| `sa.huynq` | System Admin bị từ chối | `schoolposts`, `enrollmentDrop` |
| `vuhtgv000015` | GVCN 10A1 2026-2027 | `moderation.service`, `schoolposts` (UTC005), `enrollmentDrop` |
| `giangtqgv000004` | GVCN 11D1, dạy đúng 10D1 + 11D1 (2 khối) | `schoolposts` (UTC013) |
| `vutngv000006` | Teacher + Parent duy nhất của seed-full | `linkParent`, `transferStudent`, `enrollmentDrop` |
| `tientdhs000421` | HS 10A1, có email, không SĐT, 2 phụ huynh | `moderation.service`, `schoolposts`, `linkParent`, `enrollmentDrop` |
| `hoatahs000422` | HS 10A1, **0 vi phạm** trong seed-full | `violations.service`, `enrollmentDrop` |
| `chauhqhs000423` | HS 10A1, đúng 1 phụ huynh | `linkParent`, `schoolposts` |
| `ducnkhs000426` | HS 10A1, đúng 1 phụ huynh | `transferStudent`, `linkParent` |
| `lydths000430` | HS 10A1, không email | `moderation.service` |
| `thundhs000386`, `sondhhs000387` | HS 11D1 2026-2027 | `schoolposts`, `transferStudent` |
| `oanhlths000563`..`thaopths000566` | 4 HS seed-full để chưa xếp lớp | `linkParent`, `promoteStudents` |
| `ph.nampd` | phụ huynh của cặp sinh đôi cùng 10A1 | `enrollmentDrop` |
| `ph.trungtk1`, `ph.hangtq` | 2 phụ huynh của `tientdhs000421` | `schoolposts`, `linkParent`, `enrollmentDrop` |
| `ph.ngantn`, `ph.huyenlt`, `ph.hanglbg` | phụ huynh 1 con, để dựng fixture | `linkParent`, `schoolposts`, `transferStudent` |

Năm file thuần (`moderation`, `moderationCache`, `occupation`, `moderationViolations`, và phần đầu `nameSort`)
không dùng tài khoản nào.

---

## 5. Năm cái bẫy của seed-full — đều đã làm test fail thật

Những chỗ seed nhỏ không có mà seed-full có, nên expected cũ sai. Ghi lại để người sau không mất thời gian.

1. **Tài khoản đã có sẵn vi phạm.** `tientdhs000421` — đúng tài khoản mà bảng 11.2 gợi ý cho `baopg` — đã có **1
   dòng `moderation_violations` status ACTIVE** trong seed-full. Case `unhideViolation` UTC021 assert sau khi gỡ ẩn
   thì tác giả còn **0** vi phạm ACTIVE, nên dùng tài khoản đó là fail. Đổi sang `hoatahs000422` (0 vi phạm).
2. **`classGroupWarnings` phụ thuộc việc HS có phụ huynh hay không.** Hàm chỉ nêu những loại group mà **thành viên
   được thêm vào** cần: học sinh cần GENERAL + STUDENT, phụ huynh cần GENERAL + PARENT. Học sinh nguồn có phụ huynh
   thì `PARENT` lọt vào `missingGroupTypes` và đổi expected của `promoteStudents` UTC014 / UTC015. Fixture cũ ghi rõ
   `hs16 (HS9016, **no parent**)`; phải xoá link phụ huynh của HS nguồn trong transaction.
3. **140 học sinh đã tốt nghiệp sẵn.** Seed-full có các lớp 12 của năm 2025-2026 mà không ai được lên lớp sang
   2026-2027, nên hệ thống xếp họ là đã tốt nghiệp. Case UTC055 assert `listStudents({ placement: 'GRADUATED' })`
   trả **đúng 3** người, phải đổi thành lọc theo 5 học sinh của case. Seed nhỏ không có ai tốt nghiệp.
4. **Khoá trùng trong thời khoá biểu.** `timetable_slots` có UNIQUE `(class_id, date, slot_id)` và seed-full đã cho
   10A1 một thời khoá biểu thật, kể cả hôm nay. Chèn tiết 1 hôm nay là trùng khoá; phải lấy tiết sẵn có, chỉ chèn
   khi không có.
5. **Năm học đã có trong `kept-shared.json`.** Seed-full giữ cả **2025-2026** và **2028-2029**. Test cũ chèn hai năm
   đó vì seed nhỏ không có; chèn lại là vi phạm unique `year_name`. Phải tra trước, chỉ chèn khi thiếu.

Thêm ba điều không gây fail nhưng ảnh hưởng cách viết:

- **10A1 có 37 học sinh**, nên không dùng được làm lớp nguồn cho `promoteStudents`: `MSG_PROMOTE_INCOMPLETE` của
  UC-140 nổ trước nhánh đang test. Phải tạo lớp một học sinh trong transaction.
- **Lớp của năm 2027-2028 có 0 enrollment, group của chúng có 0 thành viên và 0 tin nhắn**, nên xoá hẳn group của
  chúng trong transaction là an toàn — nhờ vậy giữ được tên lớp trong expected thay vì phải tạo lớp tên khác.
- **Không phụ huynh nào trong seed-full có con ở hai lớp thuộc hai khối khác nhau** (hai phụ huynh duy nhất có con ở
  hai lớp thì cả hai con đều khối 12). Case nào cần thì nối thêm con trong transaction.
