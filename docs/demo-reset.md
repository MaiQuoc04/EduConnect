# Đưa database về điểm xuất phát sau khi demo

Mục đích: demo xong 4 main workflow (W1–W4, thư mục "Main workflow" trên Drive) thì đưa database về **đúng** trạng
thái trước khi demo: không đối tượng nào đổi trạng thái, không dòng nào bị thêm hay xoá, id mới sinh ra ở lần sau trùng
lần trước. Nhờ vậy chạy lại cùng kịch bản sẽ ra cùng kết quả.

**Điểm xuất phát hiện tại:** chụp DB chung lúc **16/12/2026 23:49**, do trưởng nhóm chọn. Đó là bản 21:45 ngày 15/12
cộng thêm ba lần chuẩn bị demo:

Lớp **10A1 năm học 2026-2027** (lớp demo chính):

- Còn **17 học sinh** (để soạn nhận xét bằng AI cho cả lớp nhanh). 20 bạn ít dữ liệu nhất đã bị xoá hẳn, cùng phụ huynh
  không còn con nào khác. Giữ lại mọi bạn mà kịch bản W4 dùng, Nguyễn Bảo Xuân (ở lại lớp 10 năm 2027-2028), Lê Thành
  Kiên và Dương Thanh Hương (dữ liệu kiểm duyệt của W2).
- Học kỳ 2 và cả năm chưa có gì: không có điểm, không khóa sổ, không có nhận xét.
- Môn Toán HK1: các bạn đang học chưa có điểm Cuối kỳ, sổ chưa chốt. Dùng để demo import Excel điểm, chốt sổ, rồi nhận xét.
- Chưa có nhận xét học kỳ 1 nào cho lớp.
- Học sinh Bùi Bảo Anh (`anhbbhs000440`) có email `quockinhcan2004@gmail.com`, để nhận email thật khi demo.

Hai lớp **năm học 2025-2026** (năm đã qua, để trả lời "cả năm thì nhận xét thế nào"): đủ điểm, sổ đã chốt hết, và
**35/35 học sinh có nhận xét HK1 và HK2 đã gửi** (soạn với AI hỗ trợ, GVCN duyệt và gửi; gia đình đã nhận thông báo):

- **11D1**, GVCN **Huỳnh Thành Vũ** (`vuhtgv000015`, cũng là GVCN 10A1 năm nay): nên dùng khi demo. Đăng nhập thầy
  Vũ › Học tập › Nhận xét học kỳ › năm 2025-2026 › 11D1.
- **10A1**, GVCN Nguyễn Bảo Trâm: tài khoản cô đã bị khoá (chuyển công tác), xem bằng Quản lý trường hoặc tài khoản
  học sinh, phụ huynh của lớp đó.

Gồm 2 file đi cùng nhau, nhận từ trưởng nhóm qua kênh riêng:

- `educonnect_baseline_2026-12-17_demo10A1-17hs-11D1.sql` (khoảng 30 MB)
- `educonnect_baseline_2026-12-17_demo10A1-17hs-11D1.fingerprint.json`

Để 2 file trong cùng một thư mục, **ngoài repo**. File có password hash và dữ liệu cá nhân mẫu: **không commit, không
gửi lên nhóm chat công khai**. Mọi tài khoản mẫu dùng mật khẩu `Educonnect@2026`.

## Demo ở nhà (DB local của mỗi người)

Chạy trong thư mục `server/`. Không cần sửa `.env`.

```bash
npm install --no-save embedded-postgres@17.2.0-beta.15     # một lần (lại sau mỗi lần npm install thường)
node scripts/baseline/local-db.js start                    # tạo (lần đầu) và bật DB local, cổng 55450
node scripts/baseline/reset.js --local --baseline <đường dẫn>/educonnect_baseline_2026-12-17_demo10A1-17hs-11D1.sql
node scripts/baseline/local-db.js server                   # chạy server (cổng 5000) trên DB local
# terminal khác: cd client && npm run dev                  # mở http://localhost:5173 như mọi khi
```

Demo xong, muốn chạy lại: **Ctrl+C server** → chạy lại lệnh `reset.js --local ...` (khoảng 6 giây) → bật lại server.
Tắt DB khi không dùng: `node scripts/baseline/local-db.js stop`. Dữ liệu local giữ nguyên qua lần tắt máy.

Ghi chú: chương trình PostgreSQL không chạy được từ thư mục có dấu (ví dụ `Đồ án`), nên nó được chép sang
`<home>/.educonnect-demo-pg` (hoặc `C:/educonnect-demo-pg` nếu tên user Windows có dấu).

## Demo khi họp (DB chung trên Supabase)

Chỉ trưởng nhóm chạy, sau khi báo cả nhóm.

1. **Tắt mọi server đang nối vào DB chung**: server trên VPS và `npm run dev` của từng thành viên. Lệnh reset tự từ
   chối nếu còn server nào đang nối.
2. Chạy (trong `server/`, `.env` đang trỏ DB chung):
   ```bash
   node scripts/baseline/reset.js --baseline <file .sql> --target <host>:<port>/<database> --servers-stopped
   ```
   `--target` phải đúng host:port/database trong `.env`, nếu không lệnh từ chối.
3. Chỉ coi là xong khi lệnh in **IDENTICAL**. Sau đó bật lại server, mọi người tải lại trang và đăng nhập lại nếu được hỏi.

Reset chạy trong **một transaction**: lỗi giữa chừng (mất mạng, bị khoá bảng…) thì không có gì thay đổi, DB giữ nguyên
như trước lệnh.

## Reset lấy lại được gì, không lấy lại được gì

| Lấy lại được | Không lấy lại được |
|---|---|
| Mọi dòng, mọi trạng thái của 64 bảng; vị trí sequence (id mới trùng lần trước); cấu trúc, trigger, quyền | Email đã gửi (W3 điểm danh, OTP); nhận xét nháp do AI soạn (mỗi lần ra chữ khác); nhắc lịch "trước một ngày" chạy theo giờ thật, nên demo lại trong cùng ngày |

File ảnh trong Storage không cần reset: ứng dụng không bao giờ xoá file của bài viết hay tin nhắn đã có (chỉ xoá mềm
trong DB), nên file của điểm xuất phát vẫn còn. File tải lên khi demo chỉ thừa ra, không ai nhìn thấy.

## Quy tắc

1. Điểm xuất phát chỉ đổi khi trưởng nhóm quyết. Chụp mới thì tạo cặp file mới có ngày giờ trong tên, không ghi đè bản cũ.
2. Có patch schema sau thời điểm chụp thì phải chụp lại, nếu không lần reset sau sẽ xoá mất patch.
3. Không reset DB chung khi chưa báo cả nhóm và chưa tắt hết server.
4. Không demo trên một lần reset không in IDENTICAL.

## Công cụ (`server/scripts/baseline/`)

- `dump.js`: chụp DB đang trỏ tới (chỉ đọc) thành file `.sql` và file `.fingerprint.json` cùng tên, cả hai lấy trong
  cùng một thời điểm. Thêm `--local` để chụp DB local. **Chỉ trưởng nhóm chụp DB chung**: trong lúc chụp, DB chung bị
  giữ khoá đọc, lệnh reset phải chờ. Nếu chụp bị đứt kết nối, DB tự nhả khoá sau 60 giây và file dở bị xoá.
- `reset.js`: đưa một DB về đúng file `.sql` và kiểm tra bằng file `.fingerprint.json`.
- `fingerprint.js`: lấy hoặc so dấu vân tay (cấu trúc, md5 dữ liệu từng bảng, sequence). Thêm `--local` cho DB local.
- `local-db.js`: DB local để demo ở nhà (`start`, `server`, `stop`, `status`).
