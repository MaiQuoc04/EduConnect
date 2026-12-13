# Hướng dẫn viết unit test – EduConnect (Vitest)

Áp dụng cho mọi thành viên (QuocMDB, AnhNT, DungTD, KhanhND, LinhNM) và cho AI agent mà thành viên dùng. Ai viết
unit test cho server đều làm theo tài liệu này, để mọi file test cùng một khuôn và chạy được trên máy của bất kỳ ai sau khi pull.

Trạng thái: **Bước 1 (mục 10) đã merge vào `develop` ngày 10/12/2026.** Các mục 1–9 áp dụng cho mọi test từ nay.
**11/12/2026:** test Vitest chạy trên DB local có **dữ liệu đầy đủ (seed-full, giống DB chung)**, cổng 55433
(`node scripts/dev-local-db.js --full`, mục 3); dữ liệu test lấy theo tài khoản seed-full (mục 7).

**Nguyên tắc chính:** mọi unit test viết bằng Vitest, nằm trong thư mục riêng `server/tests/`. Mỗi người tạo file test
cho module mình phụ trách trong thư mục con tương ứng, và **tự chuyển** các file `node:test` cũ của mình trong
`server/src/` sang đó rồi xoá file cũ. Không ai sửa file test của người khác.

## Việc cần làm sau khi pull (đọc trước)

Khi lead báo Bước 1 đã merge vào `develop`, mỗi thành viên làm lần lượt:

1. `git checkout develop && git pull`, rồi `cd server && npm install` (cài Vitest) và
   `npm install --no-save embedded-postgres@17.2.0-beta.15` (mục 3).
2. Bật hai DB local (mục 3): `node scripts/dev-local-db.js --full` (cổng 55433, cho Vitest) và
   `node scripts/dev-local-db.js` (cổng 55432, seed nhỏ, cho test `node:test` cũ). Chạy `npm test`: phải xanh trước khi làm tiếp.
3. Cài extension **Vitest** cho VS Code / Antigravity; mở file mẫu `tests/unit/modules/attendance/attendance.unit.spec.js`.
4. Tạo nhánh `test/vitest-<tên viết tắt>` từ `develop` (ví dụ `test/vitest-anhnt`).
5. Chuyển **từng file test cũ của mình** trong bảng ở mục 10 (Bước 4) sang Vitest, theo bảng chuyển đổi cùng mục:
   - file mới đặt ở `tests/unit/<cùng đường dẫn như trong src>/`, **cùng tên file cũ**, đổi đuôi `.test.js` thành
     `.spec.js` (ví dụ `src/modules/students/enrollmentDrop.test.js` → `tests/unit/modules/students/enrollmentDrop.spec.js`);
   - giữ nguyên các case và kết quả mong đợi, đổi cú pháp sang Vitest; **dữ liệu đổi sang tài khoản seed-full**: test
     cũ dùng tài khoản seed nhỏ (`baopg`, `lannt`, `gvph1`…) thì thay bằng tài khoản seed-full cùng đặc điểm, vì Vitest
     chạy trên DB dữ liệu đầy đủ. **Làm đúng quy trình mục 11** (các bước, bảng đổi tài khoản, SQL tra cứu, script kiểm
     `check-accounts.js`, lời nhắc cho AI agent);
   - chạy `npx vitest run <file mới>`: số test và kết quả phải **giống hệt** file cũ (xem số test của file cũ bằng
     `node --test <file cũ>` trước khi chuyển);
   - giống rồi mới **xoá file cũ** trong `src/`, trong cùng commit.
6. Test mới (Report 5.1, 5.2…) từ nay chỉ viết theo khuôn ở mục 5–7, trong `tests/`.
7. `npm test` xanh → push nhánh, tạo PR vào `develop`, ghi trong PR: file nào đã chuyển, số test trước / sau.

---

## 1. Công cụ

| Thành phần | Phiên bản (ghim cứng, cả nhóm giống nhau) | Vai trò | Giấy phép |
| --- | --- | --- | --- |
| `vitest` | 4.1.12 | Framework + test runner (tương đương JUnit 5) | MIT, miễn phí |
| `@vitest/ui` | 4.1.12 | Giao diện web: cây test, chạy từng case, xanh/đỏ | MIT |
| `@vitest/coverage-v8` | 4.1.12 | Đo coverage (line / branch / function) | MIT |
| `vite` | 7.3.8 | Vitest chạy trên Vite; ghim bản 7 (bản 8 cần Node 22.12 và làm npm lỗi, xem dưới) | MIT |

- Cần **Node.js ≥ 20.19** (Vitest 4 dùng Vite 7). Kiểm tra bằng `node -v`. Không dùng Vitest 5: bản đó cần Node 22.12.
- Bốn gói nằm trong `devDependencies` của `server/package.json`, ghi đúng số phiên bản (không có `^`), nên
  `npm install` cho ra cùng một bộ trên mọi máy. Không tự nâng phiên bản; muốn nâng thì báo lead.
- `server/.npmrc` có `legacy-peer-deps=true`: không có dòng này, npm 10 dừng với lỗi
  `Cannot read properties of null (reading 'edgesOut')` khi cài Vitest (vòng phụ thuộc tuỳ chọn của Vite). Đừng xoá file này.
- Chỉ áp dụng cho **server**. Client chưa có unit test.

| JUnit 5 | Vitest |
| --- | --- |
| `@Test` + `@DisplayName("...")` | `test('UTC001 ...', () => { ... })` |
| `@Nested` class | `describe('signIn() – auth.service.js', () => { ... })` |
| `@BeforeEach` / `@AfterEach` | `beforeEach` / `afterEach` |
| `@BeforeAll` / `@AfterAll` | `beforeAll` / `afterAll` |
| `assertEquals(a, b)` | `expect(b).toBe(a)` (giá trị đơn), `expect(b).toEqual(a)` (object, mảng) |
| `assertThrows(...)` | `await expect(promise).rejects.toMatchObject({ status, code })` |
| `@ParameterizedTest` | `test.each([...])('%s ...', ...)` |
| `@Disabled` / `assumeTrue` | `test.skip`, `describe.skipIf(điều kiện)` |
| Mockito `spy` / `when` | `vi.spyOn(obj, 'method').mockReturnValue(...)` |

---

## 2. Thư mục test

```
server/
  src/                          code (các file *.test.js node:test cũ nằm tạm ở đây cho tới khi chủ module chuyển xong;
                                không thêm file test mới vào src/)
  tests/
    helpers/
      localDb.js                kết nối DB local tạm + rollback mỗi test (bản cho Vitest)
    unit/                       unit test – Report 5.1
      modules/
        auth/                   QuocMDB   (FE-01)
        account/                QuocMDB   (FE-01)
        notifications/          QuocMDB   (FE-09)
        attendance/             QuocMDB   (FE-12)
        students/               AnhNT     (FE-02) ...
        <feature>/              người phụ trách feature đó
      utils/                    người được giao hàm đó trong sheet utils
      middlewares/              người được giao hàm đó trong sheet middlewares
    integration/                Report 5.2 – khuôn bổ sung sau
  vitest.config.js
```

- Đường dẫn trong `tests/unit/` **lặp lại đường dẫn trong `src/`**: code ở `src/modules/auth/auth.service.js` thì test ở
  `tests/unit/modules/auth/...`.
- Tên file: **`<chủ đề>.spec.js`**, ví dụ `auth.spec.js`, `transferStudent.spec.js`, `password.spec.js`.
  Bắt buộc đuôi `.spec.js`: `npm run test:legacy` (`node --test`) bỏ qua đuôi này. Nếu lỡ đặt tên `.test.js` trong
  `tests/` thì `node --test` sẽ chạy nhầm file Vitest và báo fail.
- Một file test cho **một sheet** của Report 5.1, hoặc cho một nhóm hàm của sheet khi sheet quá dài. Không trộn test của
  hai sheet trong một file.
- Chỉ tạo và sửa file trong thư mục của module **mình phụ trách**. Test của người khác hỏng thì báo người đó.
- Import code qua bí danh **`@src`** (khai báo trong `vitest.config.js`), không viết `../../../../src/...`:
  `await import('@src/modules/auth/auth.service.js')`.

---

## 3. Sau khi pull về: cài đặt một lần

```bash
cd server
npm install                 # cài vitest, @vitest/ui, @vitest/coverage-v8, vite theo đúng package-lock.json
npm install --no-save embedded-postgres@17.2.0-beta.15   # PostgreSQL nhúng cho DB local
```

`npm install` thường xoá gói `embedded-postgres` (vì nó được cài kiểu `--no-save`, không nằm trong `package.json`), nên
**sau mỗi lần `npm install` phải chạy lại dòng thứ hai**, nếu không `dev-local-db.js` báo thiếu `embedded-postgres`.
Tắt DB local trước khi chạy `npm install`.

Test có dùng database cần **DB local tạm** (PostgreSQL nhúng, xoá khi tắt). Có hai loại, chạy được cùng lúc, mỗi loại
một terminal riêng để chạy liên tục:

| Lệnh (từ `server/`) | Cổng | Dữ liệu | Dùng cho |
| --- | --- | --- | --- |
| `node scripts/dev-local-db.js --full` | 55433 | **Dữ liệu đầy đủ seed-full** (1444 tài khoản, 36 lớp, TKB, điểm, điểm danh…), giống DB chung | **Test Vitest** (`npm run test:unit`) |
| `node scripts/dev-local-db.js` | 55432 | Seed nhỏ + fixtures (3 tài khoản mỗi vai trò) | Test `node:test` cũ (`npm run test:legacy`) cho tới khi chuyển xong |

`--full` mất khoảng 1 phút: nạp schema, đưa các bảng cấu hình về giống DB chung (file
`scripts/seed-full/kept-shared.json`: luật kiểm duyệt, lịch trường, cài đặt hệ thống), rồi chạy
`scripts/seed-full/run.js` vào chính DB local đó. Chờ dòng `READY: local PostgreSQL on 127.0.0.1:55433`.
Mật khẩu mọi tài khoản: `Educonnect@2026`.

Không bật DB thì các suite cần DB báo **skipped**, không báo fail (DB ở 55433 không có dữ liệu đầy đủ cũng skipped, kèm lý do).
Test **không bao giờ** chạm vào DB chung trên Supabase: `tests/helpers/localDb.js` ghi đè cấu hình DB trước khi `.env`
được đọc; `--full` chạy seed-full với DB_* trỏ vào 127.0.0.1:55433 và tự dừng nếu địa chỉ khác.

Lead đổi cấu hình trên DB chung (luật kiểm duyệt, lịch trường, cài đặt) thì chạy lại `node scripts/seed-full/export-kept.js`
(chỉ đọc DB chung) và commit `kept-shared.json` mới.

> **Windows, đường dẫn có dấu** (ví dụ `E:\Đồ án\...`): `initdb` của PostgreSQL nhúng không chạy được. Tạo một lần một
> junction có tên không dấu rồi chạy mọi lệnh DB và test từ đó:
> ```powershell
> New-Item -ItemType Junction -Path C:\ec -Target "E:\Đồ án FA26\PROJECT\educonnect"
> cd C:\ec\server
> node --preserve-symlinks --preserve-symlinks-main scripts/dev-local-db.js --full
> ```

**IDE:** cài extension **Vitest** (`vitest.explorer`) trong VS Code / Antigravity. Tab *Testing* hiện cây
`file → describe → test`; mỗi test có nút chạy, debug và dấu xanh/đỏ, giống tab test của IntelliJ.

---

## 4. Lệnh chạy

Chạy từ `server/`:

| Lệnh | Việc |
| --- | --- |
| `npm test` | Chạy **tất cả**: test cũ (`node:test` trong `src/`) rồi test Vitest. Dùng trước khi tạo PR |
| `npm run test:unit` | Chỉ test Vitest trong `tests/` |
| `npm run test:legacy` | Chỉ test `node:test` cũ trong `src/` |
| `npm run test:watch` | Vitest chạy lại các test liên quan mỗi khi lưu file |
| `npm run test:ui` | Mở Vitest UI trên trình duyệt |
| `npm run test:coverage` | Chạy test Vitest và đo coverage; báo cáo HTML ở `server/coverage/index.html` |
| `npm run test:report` | Chạy test Vitest và xuất `server/test-results/junit.xml` (bằng chứng kết quả cho Report 5) |
| `npx vitest run tests/unit/modules/attendance` | Một thư mục / một file |
| `npx vitest run -t "UTC013"` | Các test có tên chứa `UTC013` |
| `npx vitest run tests/unit/modules/auth -t "UTC015"` | Một case trong một module |

`server/coverage/` và `server/test-results/` nằm trong `.gitignore`: không commit.

---

## 5. Khuôn một file test (bắt buộc)

```js
// Report 5.1, sheet "attendance" (FE-12, QuocMDB): saveSheet() – attendance.service.js, UTC001..UTC016.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data: class 10A1 (homeroom vuhtgv000015), tudkgv000010 (Tiếng Anh), tientdhs000421 + ph.trungtk1.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason } from '../../../helpers/localDb.js'; // ALWAYS first

const { saveSheet } = await import('@src/modules/attendance/attendance.service.js'); // AFTER localDb.js
const { pool } = await import('@src/config/db.js');

describe.skipIf(skipReason)('saveSheet() – attendance.service.js', () => {
  rollbackEachTest();                        // each test runs in a transaction that is rolled back

  let tudk;
  beforeEach(async () => {
    tudk = await actorOf('tudkgv000010', 'TEACHER'); // look data up by username / code, never by a hard-coded id
  });

  test('UTC002 only tientdhs000421 sent -> 400 MSG_ATTENDANCE_INCOMPLETE', async () => {
    // Arrange: ... (fixture of this case only)
    // Act + Assert
    await expect(saveSheet(lessonId, { records }, tudk))
      .rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_INCOMPLETE' });
  });
});
```

Quy tắc của khuôn:

1. **Comment đầu file** gồm: Report 5.1, tên sheet, FE, tên viết tắt người viết, hàm và file được test, khoảng mã UTC, có
   cần DB local không, và tài khoản / lớp seed-full được dùng (username và đặc điểm dùng tới).
2. **Thứ tự import:** `vitest` → `tests/helpers/localDb.js` → rồi mới `await import('@src/...')` code cần test. Đổi thứ
   tự là test có thể chạm vào DB thật. File test hàm thuần (không cần DB) thì import thẳng code, không import `localDb.js`.
3. **Một `describe` cho mỗi nhóm hàm**, tên giống hệt dòng nhóm trong sheet Excel: `'<tên hàm>() – <tên file>'`.
4. **Mỗi dòng Excel = đúng một `test`**, tên mở đầu bằng **mã UTC của dòng đó**, rồi tóm tắt điều kiện, `->`, rồi kết
   quả mong đợi: `'UTC007 tudkgv000010 edits Period B (yesterday) -> 403 MSG_ATTENDANCE_DEADLINE_PASSED'`. Thứ tự test theo thứ
   tự dòng trong sheet. Tên test viết tiếng Anh (như code).
5. Dùng `test`, không dùng `it` (một kiểu cho cả nhóm).
6. Trong test theo **Arrange / Act / Assert**. Dữ liệu riêng của case dựng trong chính test đó, dữ liệu chung trong `beforeEach`.
7. Nhiều case chỉ khác dữ liệu (hàm thuần) thì dùng `test.each`, mỗi phần tử vẫn mang mã UTC:
   ```js
   test.each([
     ['UTC001', 'Abcd@123', []],
     ['UTC002', 'Abc@123', ['LENGTH']],
   ])('%s checkPasswordRules("%s") -> %j', (_id, password, expected) => {
     expect(checkPasswordRules(password, { username: 'quanghahs000424' })).toEqual(expected);
   });
   ```

---

## 6. Viết assert

| Kiểm cái gì | Cách viết |
| --- | --- |
| Giá trị đơn | `expect(out.total).toBe(25)` |
| Object / mảng (bằng nhau hoàn toàn) | `expect(out.emails).toEqual({ students: 1, recipients: 2, queued: 0, noEmail: 2 })` |
| Một phần object | `expect(out).toMatchObject({ page: 1, pageSize: 20 })` |
| Lỗi nghiệp vụ (`AppError`) | `await expect(fn()).rejects.toMatchObject({ status: 400, code: 'MSG_X', details: { max: 500 } })` |
| Lỗi của hàm đồng bộ | `expect(() => fn()).toThrow(expect.objectContaining({ code: 'MSG_X' }))` |
| Dòng trong DB | `SELECT` rồi so: `expect(await value('SELECT COUNT(*) FROM ...', [id])).toBe(2)` |
| Activity log | `expect((await lastLog('LOGIN_SUCCESS')).detail).toEqual({ ... })` |

- Expected của sheet nói bảng nào đổi thì **phải SELECT bảng đó**, không chỉ kiểm giá trị trả về. "Không lưu gì" =
  đếm số dòng trước và sau.
- Kiểm **mã lỗi** (`code`) và `status`; chỉ kiểm `message` khi sheet ghi rõ message.
- Dùng `expect` cho mọi assert (không dùng `node:assert` trong file Vitest).
- Không dùng `expect(x).toBeTruthy()` cho thứ so sánh được bằng giá trị. Không dùng snapshot (`toMatchSnapshot`).

---

## 7. Test có database

**Dữ liệu test (bắt buộc): theo DB chung, tức bộ dữ liệu seed-full.**

- Tài khoản, lớp, môn, phân công, TKB dùng trong test phải là dữ liệu **có thật trong seed-full** (DB local `--full`
  giống DB chung). Không dùng tài khoản seed nhỏ (`baopg`, `lannt`, `huynq`, `gvph1`…): chúng không có trên DB chung.
- Chọn tài khoản theo **đặc điểm case cần** (có / không email, có số điện thoại, LOCKED, phải đổi mật khẩu, Teacher +
  Parent, phụ huynh hai con…), tra trên DB local `--full` bằng SQL, rồi kiểm lại trên DB chung **chỉ đọc**
  (`BEGIN READ ONLY`) rằng tài khoản đó không bị ai sửa. Ghi username và đặc điểm vào comment đầu file và cột
  Pre-conditions của Excel.
- Chuyển test cũ từ seed nhỏ: quy trình, bảng đổi tài khoản và script kiểm ở **mục 11**.
- Ví dụ đang dùng (QuocMDB): `sa.huynq` (System Admin), `sm.binhnv` (School Manager), `tientdhs000421` (học sinh 10A1,
  có email, không SĐT), `lydths000430` (không email), `ducnkhs000426` (mật khẩu tạm), `vuhtgv000015` (GVCN 10A1, SĐT
  0912120015), `vutngv000006` (Teacher + Parent), `ph.minhnq` (phụ huynh LOCKED), `ph.nampd` (phụ huynh hai con).
- Tình huống seed-full không có sẵn (khoá một vai trò, một tiết hôm nay, 25 thông báo…) thì **dựng trong transaction của
  test** trên tài khoản thật, rồi ghi rõ ở Pre-conditions là dựng trong test.
- Cài đặt hệ thống lấy theo DB chung (`kept-shared.json`), ví dụ đăng nhập sai **3** lần thì khoá **4** phút, không phải
  mặc định 5/5. Case phụ thuộc cài đặt thì kiểm giá trị cài đặt ngay trong test, để cài đặt đổi thì test báo rõ lý do.
- DB chung còn có dữ liệu nhóm tạo khi thử (học sinh import thêm, năm học 2028-2029, lên lớp sang 2027-2028…). Test
  không dựa vào phần đó: chỉ dựa vào dữ liệu nền seed-full.

- Chỉ dùng DB local qua `tests/helpers/localDb.js`. Helper có sẵn:
  `skipReason`, `rollbackEachTest()`, `value(sql, params)`, `userId(username)`, `actorOf(username, activeRole)`,
  `lastLog(action)`.
- `describe.skipIf(skipReason)(...)` cho mọi suite cần DB, và gọi `rollbackEachTest()` **một lần mỗi file**, ở suite
  ngoài cùng (helper đóng pool khi file chạy xong). File có nhiều nhóm hàm thì bọc chúng trong một `describe` ngoài.
- Mỗi test chạy trong một transaction và được rollback, nên test được INSERT / UPDATE / DELETE tuỳ ý để dựng tình huống.
  **Không sửa** `scripts/dev-local-db.js` hay file seed; dữ liệu thiếu gì thì test tự INSERT / UPDATE trong transaction.
- **Không phụ thuộc ngày giờ chạy test.** So thời gian trong SQL (`CURRENT_DATE + 1`, `NOW() - INTERVAL '6 minutes'`),
  hoặc chỉnh dữ liệu ngày giờ trong transaction (ví dụ cho tiết 1 bắt đầu lúc 00:00 để "đã bắt đầu" luôn đúng).
- **Không test nào phụ thuộc test khác** (thứ tự hay dữ liệu). Chạy riêng một case bằng `-t "UTCxxx"` phải ra cùng kết quả.
- Không tra id cứng: tra bằng `username`, `student_code`, `class_name` + `year_name`.
- Không gửi email thật: `localDb.js` để trống `SMTP_HOST`; case nào đi qua đường gửi email thì xoá email người nhận
  trong transaction hoặc kiểm hàng đợi, đừng để mail đi ra ngoài.
- Các file test chạy **lần lượt** (`fileParallelism: false`), vì cả nhóm dùng một DB local. Đừng bật lại chạy song song.
- Một số service nằm trong vòng import (ví dụ `notifications.service.js`): nếu import báo `Cannot access '...' before
  initialization` thì `await import('@src/routes.js')` trước, để module nạp theo đúng thứ tự của app.

Mock: ưu tiên chạy SQL thật trên DB local thay cho mock. Chỉ mock phần ra ngoài hệ thống (gửi mail, Socket.io, thời gian
hệ thống) bằng `vi.spyOn(...)`, và trả lại bằng `vi.restoreAllMocks()` trong `afterEach`.

---

## 8. Test fail thì làm gì

- Test fail vì **code sai so với business rules** → không sửa test cho xanh. Ghi Defect ID trong sheet, báo người phụ
  trách module (hoặc tự sửa nếu là module của mình), sửa xong thì chạy lại ở round sau.
- Test fail vì **sheet mô tả sai so với code đúng** → sửa dòng Excel (dữ liệu, kết quả mong đợi), báo lead nếu đổi số
  lượng testcase.
- Không bao giờ xoá hoặc `skip` một test đang fail để PR xanh.

---

## 9. Ghi kết quả vào Report 5.1

| Cột Excel | Lấy từ đâu |
| --- | --- |
| Test Case ID | Mã UTC ở đầu tên test (giống hệt) |
| Pre-conditions | Dữ liệu dựng trong `beforeEach` và đầu test |
| Input parameters | Đối số truyền vào hàm |
| Expected Results | Các `expect` của test |
| Round N / Test date / Tester | Kết quả **thật** của lần chạy, ngày chạy, tên viết tắt người chạy |

- Chỉ ghi Passed / Failed khi đã chạy thật. Chưa chạy thì để **Pending**, ngày và người test để trống.
- Nên lưu `npm run test:report` (file `junit.xml`) của mỗi round làm bằng chứng, đặt tên theo ngày chạy.
- Mỗi testcase trong sheet phải có test tương ứng, và ngược lại. Kiểm nhanh bằng `npx vitest list` (liệt kê tên mọi test).

Checklist trước khi tạo PR có test:

- [ ] File nằm trong `tests/unit/<đường dẫn như src>/`, đuôi `.spec.js`, trong module mình phụ trách.
- [ ] Comment đầu file đủ thông tin (mục 5, quy tắc 1).
- [ ] Mỗi dòng sheet có đúng một test, tên mở đầu bằng mã UTC, cùng thứ tự.
- [ ] File cũ đã chuyển: số test bằng file cũ, file cũ đã xoá trong cùng commit.
- [ ] `npm test` toàn bộ pass (hoặc fail đã ghi Defect ID và báo trong PR).
- [ ] Không sửa code / test / seed của module khác, không đổi phiên bản trong `package.json`.
- [ ] Không commit `coverage/`, `test-results/`, `.env`.

---

## 10. Kế hoạch triển khai

Lúc bắt đầu (10/12), `develop` có 30 file test `node:test` trong `src/` (429 test); sau khi DungTD chuyển xong (11/12,
`99df253`) còn 27 file; sau khi LinhNM chuyển xong (11/12, `be5228d`) còn 18 file (QuocMDB 2, AnhNT 14, KhanhND 2); sau khi AnhNT chuyển xong (12/12, PR #43 `4acab3c`) còn 4 file
(QuocMDB 2, KhanhND 2); sau khi KhanhND chuyển xong (13/12, `8c438d9`) còn 2 file (QuocMDB 2). `node --test` chỉ nhận file `*.test.js`, còn Vitest
chỉ nhận `tests/**/*.spec.js`, nên trong lúc chuyển hai bộ chạy cạnh nhau mà không lẫn: không ai phải chờ ai.

| Bước | Việc | Người | Xong khi |
| --- | --- | --- | --- |
| 0 | Cả nhóm đọc tài liệu này, góp ý, đồng ý dùng Vitest 4.1.12, thư mục `tests/` và khuôn ở mục 2, 5–7 | Cả nhóm | Mọi người đồng ý |
| 1 | **Xong, merge vào `develop` 10/12 (`2c5622f`); 11/12 chuyển sang DB dữ liệu đầy đủ `--full` (55433).** Nhánh `chore/vitest-setup` từ `develop`: thêm 4 gói + `server/.npmrc` (ghim phiên bản), `vitest.config.js`, scripts, `.gitignore` gốc; tạo `tests/helpers/localDb.js`; chuyển 7 file R5.1 của QuocMDB (124 case, chưa commit) sang `tests/unit/` bằng Vitest làm **file mẫu**; thêm dòng trỏ tới tài liệu này trong `CLAUDE.md` và `README.md`; ghi `docs/iteration-plan.md`; báo cả nhóm | QuocMDB | `npm test` = 429 test cũ pass + 124 test Vitest pass |
| 2 | Làm theo "Việc cần làm sau khi pull" ở đầu tài liệu | Từng người | Máy mỗi người chạy xanh |
| 3 | Test mới từ nay chỉ viết bằng Vitest trong `tests/unit/` của module mình. Không thêm file `node:test` mới vào `src/` | Từng người | – |
| 4 | **Bắt buộc:** chủ module chuyển các file `node:test` cũ **của mình** (danh sách dưới) sang `tests/unit/`, cùng tên, đuôi `.spec.js`, rồi xoá file cũ trong cùng PR (mục "Việc cần làm sau khi pull") | Chủ module | `src/` không còn file `*.test.js`; lead bỏ `test:legacy`, `npm test` = `vitest run`, xoá `src/testing/localDb.js` |
| 5 | **Xong, merge vào `develop` 12/12 (PR #43 `4acab3c`).** `docs/PROMPTS-test-5.1.md` (AnhNT) cập nhật theo Vitest và thư mục `tests/` | AnhNT | – |
| 6 | Report 5.2 (integration test): khuôn cho `tests/integration/`, bổ sung vào tài liệu này | QuocMDB | – |

File cũ cần chuyển ở bước 4 (theo người phụ trách module):

| Người | File `node:test` cũ (trong `server/src/`) |
| --- | --- |
| QuocMDB | `modules/attendance/attendanceEmails.test.js`, `modules/notifications/notificationEmails.test.js` (7 file R5.1 mới của Quoc chuyển luôn ở bước 1) |
| AnhNT | **Xong, merge vào `develop` 12/12 (PR #43 `4acab3c`), cùng số case, dữ liệu seed-full, file cũ đã xoá:** `modules/moderation/moderation.service.test.js`, `modules/moderation/rules.service.test.js`, `modules/moderation/violations.service.test.js`, `modules/schoolposts/schoolposts.test.js`, `modules/students/enrollmentDrop.test.js`, `modules/students/linkParent.test.js`, `modules/students/promoteStudents.test.js`, `modules/students/transferStudent.test.js`, `modules/uploads/uploads.test.js`, `utils/moderation.test.js`, `utils/moderationCache.test.js`, `utils/moderationViolations.test.js`, `utils/nameSort.test.js`, `utils/occupation.test.js` |
| DungTD | **Xong, merge vào `develop` 11/12 (`99df253`):** `modules/calendar/calendar.slots.test.js`, `modules/timetable/timetable.auto.solver.test.js`, `modules/timetable/timetable.quota.test.js` đã chuyển sang `tests/unit/` (cùng các case: 20 + 7 + 11) và xoá file cũ |
| KhanhND | **Xong, merge vào `develop` 13/12 (`8c438d9`):** `modules/ai-comments/aiComments.test.js`, `modules/classes/classSize.test.js` đã chuyển sang `tests/unit/` (cùng số case: 13 + 11, dữ liệu seed-full) và xoá file cũ |
| LinhNM | **Xong, merge vào `develop` 11/12 (`be5228d`):** `modules/admin/accountImport.test.js`, `modules/admin/accounts.input.test.js`, `modules/admin/addRole.test.js`, `modules/admin/roleLock.test.js`, `modules/grades/gradeImport.test.js`, `modules/grades/gradebook.test.js`, `modules/grades/grades.calc.test.js`, `modules/grades/structure.test.js`, `utils/username.test.js` đã chuyển sang `tests/unit/` (cùng số case, dữ liệu seed-full) và xoá file cũ |

Chuyển một file cũ sang Vitest (bước 4):

| `node:test` (trong `src/`) | Vitest (trong `tests/unit/`) |
| --- | --- |
| `src/modules/x/y.test.js` | `tests/unit/modules/x/y.spec.js` |
| `import { describe, it, ... } from 'node:test'` | `import { describe, test, expect, ... } from 'vitest'` |
| `import ... from '../../testing/localDb.js'` | `import ... from '../../../helpers/localDb.js'` |
| `await import('./x.service.js')` | `await import('@src/modules/x/x.service.js')` |
| `it(...)` | `test(...)` |
| `before(...)` / `after(...)` | `beforeAll(...)` / `afterAll(...)` |
| `describe('x', { skip: reason }, () => ...)` | `describe.skipIf(reason)('x', () => ...)` |
| `rollbackEachTest({ beforeEach, afterEach, after })` | `rollbackEachTest()` |
| `assert.equal(a, b)` / `assert.deepEqual(a, b)` | `expect(a).toBe(b)` / `expect(a).toEqual(b)` |
| `await assert.rejects(p, appError(400, 'X'))` | `await expect(p).rejects.toMatchObject({ status: 400, code: 'X' })` |
| `mock.method(obj, 'fn', impl)` / `mock.restoreAll()` | `vi.spyOn(obj, 'fn').mockImplementation(impl)` / `vi.restoreAllMocks()` |

Nội dung kỹ thuật thêm ở bước 1:

`server/package.json`
```json
"scripts": {
  "test": "node --test && vitest run",
  "test:legacy": "node --test",
  "test:unit": "vitest run",
  "test:watch": "vitest",
  "test:ui": "vitest --ui",
  "test:coverage": "vitest run --coverage",
  "test:report": "vitest run --reporter=default --reporter=junit --outputFile.junit=test-results/junit.xml"
},
"engines": { "node": ">=20.19" },
"devDependencies": {
  "vitest": "4.1.12",
  "@vitest/ui": "4.1.12",
  "@vitest/coverage-v8": "4.1.12",
  "vite": "7.3.8"
}
```

`server/vitest.config.js`
```js
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@src': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.js'],
    fileParallelism: false, // one local test database for every file
    testTimeout: 20000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: ['src/**/*.test.js', 'src/testing/**'],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
```

`.gitignore` (thư mục gốc): thêm `server/coverage/` và `server/test-results/`.

`src/testing/localDb.js` (bản `node:test`) giữ nguyên cho test cũ (DB seed nhỏ, cổng 55432); `tests/helpers/localDb.js`
là bản cho Vitest: cùng các helper, tự lấy hook từ `vitest`, và trỏ tới DB dữ liệu đầy đủ (cổng 55433).

---

## 11. Chuyển test cũ (seed nhỏ) sang Vitest trên seed-full – quy trình chi tiết

Áp dụng khi chuyển file `node:test` cũ của mình (bảng ở mục 10) và khi viết lại test Report 5.1 đang dùng dữ liệu seed
nhỏ. **Đầu vào:** file test cũ + dữ liệu seed nhỏ nó dùng. **Đầu ra:** file `.spec.js` Vitest, **cùng các case và cùng
kết quả mong đợi**, nhưng chạy trên **dữ liệu seed-full** (giống DB chung). Mẫu đã làm xong: 7 file của QuocMDB trong
`tests/unit/` (so với bản cũ trong lịch sử git để thấy cách đổi).

### 11.1 Các bước

1. **Bật cả hai DB** (mục 3): `dev-local-db.js` (55432, seed nhỏ) và `dev-local-db.js --full` (55433, seed-full).
   Chạy file cũ `node --test src/.../<file>.test.js`, ghi lại **số test** và tất cả đều pass.
2. **Liệt kê dữ liệu file cũ dùng:** mọi username, `student_code`, tên lớp, môn, và mọi dữ liệu lấy từ phần FIXTURES
   của chế độ seed nhỏ trong `scripts/dev-local-db.js` (lớp thêm 10A2 / 10A3, học sinh `hs3`..`hs17`, `gvph1`..`gvph6`,
   `phthu1`..`phthu3`, `phtt`, bài trường `[SP1]`..`[SP10]`…). Với mỗi thứ, ghi **đặc điểm mà case cần** (vai trò, có
   email / SĐT không, LOCKED, phải đổi mật khẩu, chủ nhiệm lớp nào, dạy môn gì ở lớp nào, có mấy con, đang học lớp nào…).
   Muốn xem đặc điểm thì tra trên DB 55432.
3. **Chọn dữ liệu seed-full cùng đặc điểm:** xem bảng 11.2 trước; không có thì tra trên DB 55433 bằng SQL (11.3).
   Chỉ chọn theo đặc điểm case cần, không cần trùng tên.
4. **Kiểm trên DB chung** (chỉ đọc): `node scripts/seed-full/check-accounts.js <username> ...` (từ `server/`).
   - `SAME`: dùng được.
   - `DIFFERENT`: xem dòng khác biệt. Nếu chỉ là dữ liệu nhóm thử thêm mà case không dựa vào (ví dụ đã được xếp lớp
     năm 2027-2028) thì vẫn dùng được; nếu đụng đặc điểm case cần thì chọn tài khoản khác.
   - `NOT in the local full data`: tài khoản seed nhỏ, không được dùng.
5. **Tình huống seed-full không có sẵn** (thêm vai trò, khoá một vai trò, một tiết hôm nay, n thông báo, một bài trường
   có 3 bình luận…) thì **dựng trong `beforeEach` hoặc trong test**, trên tài khoản / lớp seed-full thật (transaction được
   rollback). Phần FIXTURES của seed nhỏ không có trong seed-full: case nào cần thì chép câu INSERT tương ứng vào test,
   đổi username / tên lớp sang seed-full.
6. **Viết file Vitest** theo khuôn mục 5–7: cùng số `test`, cùng tên UTC (nếu có), cùng expected. Đổi trong code:
   - username, tên lớp, `student_code` trong code và **trong tên test**;
   - comment đầu file: liệt kê tài khoản seed-full đã dùng + đặc điểm (xem mẫu `auth.unit.spec.js`);
   - **expected phụ thuộc số lượng** (sĩ số lớp, số thông báo, số học sinh…): tính từ DB trong test (ví dụ
     `roll.length`) hoặc đặt số mới theo seed-full; không giữ số của seed nhỏ;
   - **cài đặt hệ thống** lấy theo DB chung (ví dụ khoá sau 3 lần sai, 4 phút): case phụ thuộc cài đặt thì đổi dữ liệu
     theo cài đặt đó và kiểm giá trị cài đặt ngay trong test (mẫu: `auth.unit.spec.js` UTC008).
7. **Chạy** `npx vitest run tests/unit/<...>/<file>.spec.js`: số test = số test file cũ, tất cả pass. Chạy riêng vài
   case bằng `-t "UTCxxx"` cũng phải pass.
8. **Excel Report 5.1 của mình** (nếu file đó có sheet): sửa cột Pre-conditions / Input / Expected theo dữ liệu mới,
   ghi Round 1 = ngày chạy thật mới (mục 9).
9. Xoá file cũ trong `src/` cùng commit, PR ghi: file đã chuyển, số test trước / sau, tài khoản seed-full đã dùng.

### 11.2 Bảng đổi tài khoản thường gặp (seed nhỏ → seed-full)

Đây là **gợi ý theo đặc điểm**, vẫn phải xem đặc điểm có khớp case của mình không (bước 2–4). Mật khẩu mọi tài khoản
seed-full: `Educonnect@2026`.

| Seed nhỏ | Đặc điểm | Seed-full |
| --- | --- | --- |
| `huynq`, `honglt`, `ductm` | System Admin | `sa.huynq`, `sa.honglt` (seed-full chỉ có 2 SA) |
| `binhnv`, `haltt`, `vinhpq` | School Manager | `sm.binhnv`, `sm.haltt` (chỉ có 2 SM) |
| `lannt` | GVCN 10A1, có SĐT | `vuhtgv000015` (GVCN 10A1 2026-2027, SĐT 0912120015, dạy GDTC + HĐTN ở 10A1) |
| `maitt` | Giáo viên bộ môn 10A1, không chủ nhiệm | `tudkgv000010` (Tiếng Anh 10A1) |
| `longhv` | Dạy 10A1 môn khác / chủ nhiệm 11D1 | `dungpngv000005` (Ngữ văn 10A1); GVCN 11D1 là `giangtqgv000004` |
| – | Giáo viên LOCKED | `tramnbgv000032` |
| `gvph1`..`gvph6` | Teacher + Parent | `vutngv000006` (seed-full chỉ có 1). Cần thêm thì thêm vai trò PARENT + dòng `parents` cho một giáo viên trong transaction |
| `baopg` | Học sinh 10A1, có email, không SĐT | `tientdhs000421` (Trần Đăng Tiến; bố mẹ `ph.trungtk1`, `ph.hangtq`) |
| `khanglm`, `hs3`..`hs12` | Học sinh 10A1, không email | `lydths000430`, `phongnkhs000431`, `trungnhhs000432`… (xem danh sách 10A1 bằng SQL 11.3) |
| `tramlnb` | Học sinh phải đổi mật khẩu | `ducnkhs000426` (không email, có SĐT), `hanndhs000499` (có email, không SĐT) |
| `hs13`, `hs15` | Học sinh chưa xếp lớp | `oanhlths000563`, `trangtths000564`, `maitbhs000565`, `thaopths000566` |
| – | Học sinh LOCKED | `vynphs000536` |
| `toanpv` | Phụ huynh 1 con | `ph.trungtk1` (con `tientdhs000421`, 10A1) |
| `hanttn`, `gvph4` | Phụ huynh 2 con | `ph.nampd` (con sinh đôi `sonpdhs000561`, `dieppkhs000562`, cùng 10A1) |
| `oanhntk` | Phụ huynh LOCKED | `ph.minhnq` (con đã tốt nghiệp). Cần phụ huynh LOCKED của học sinh đang học thì khoá một phụ huynh trong transaction (mẫu: `attendance.unit.spec.js`, `ph.hangtq`) |
| `phthu1`..`phthu3` | Phụ huynh chưa có con | seed-full không có: dựng trong transaction (xoá `student_parents` của một phụ huynh, hoặc tạo user + `parents`) |
| Lớp 10A2, 10A3 | Lớp thêm của FIXTURES | seed-full không có: dùng 10B1, 10C1, 10D1… (mỗi năm học có 10A1..12D1) |

### 11.3 Tra dữ liệu seed-full bằng SQL

Chạy trên DB 55433 (ví dụ bằng `psql -h 127.0.0.1 -p 55433 -U postgres educonnect`, mật khẩu `localtest`, hoặc một
script Node dùng `pg`):

```sql
-- Tài khoản theo vai trò và đặc điểm
SELECT u.username, u.full_name, u.email, u.phone, u.status, u.must_change_password,
       string_agg(r.role_code, ',') AS roles
FROM users u JOIN user_roles ur USING (user_id) JOIN roles r USING (role_id)
WHERE r.role_code = 'STUDENT' AND u.status = 'ACTIVE' AND u.email IS NULL
GROUP BY u.user_id ORDER BY u.username LIMIT 20;

-- Học sinh đang học một lớp năm 2026-2027, kèm phụ huynh
SELECT u.username, u.full_name, u.email IS NOT NULL AS has_email, u.phone,
       (SELECT string_agg(pu.username || ':' || pu.status, ' ') FROM student_parents sp
        JOIN parents p USING (parent_id) JOIN users pu ON pu.user_id = p.user_id
        WHERE sp.student_id = s.student_id) AS parents
FROM class_enrollments e JOIN classes c USING (class_id) JOIN school_years sy USING (school_year_id)
JOIN students s USING (student_id) JOIN users u ON u.user_id = s.user_id
WHERE sy.year_name = '2026-2027' AND c.class_name = '10A1' AND e.status = 'STUDYING' ORDER BY u.username;

-- Giáo viên dạy từng môn của một lớp, và GVCN
SELECT sb.subject_name, u.username, u.full_name
FROM teaching_assignments ta JOIN subjects sb USING (subject_id) JOIN teachers t USING (teacher_id)
JOIN users u ON u.user_id = t.user_id JOIN classes c ON c.class_id = ta.class_id
JOIN school_years sy ON sy.school_year_id = c.school_year_id
WHERE sy.year_name = '2026-2027' AND c.class_name = '10A1' AND ta.deleted_at IS NULL ORDER BY 1;
```

### 11.4 Lời nhắc cho AI agent (chép vào khi nhờ agent chuyển một file)

```text
Chuyển file test cũ server/src/<đường dẫn>/<tên>.test.js (node:test, chạy trên seed nhỏ, cổng 55432) sang Vitest theo
docs/testing-guide.md (mục 5–7 và mục 11). File mới: server/tests/unit/<cùng đường dẫn>/<tên>.spec.js.
- Giữ nguyên các case và kết quả mong đợi; số test phải bằng file cũ.
- Dữ liệu đổi sang seed-full (DB local `node scripts/dev-local-db.js --full`, cổng 55433): liệt kê mọi tài khoản / lớp /
  fixture file cũ dùng kèm đặc điểm, chọn dữ liệu seed-full cùng đặc điểm (bảng 11.2, tra SQL 11.3), kiểm bằng
  `node scripts/seed-full/check-accounts.js ...`. Không dùng tài khoản seed nhỏ. Thứ seed-full không có thì dựng trong
  transaction của test.
- Báo lại: bảng "dữ liệu cũ → dữ liệu mới + đặc điểm", số test trước / sau, kết quả chạy thật. Không xoá file cũ khi
  chưa pass đủ. Không sửa test, seed, hay code của module khác.
```
