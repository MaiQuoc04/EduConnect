# EduConnect (SEP490-G39)

Code base chung của nhóm: **React (Vite)** + **Node.js/Express** + **Socket.io** + **PostgreSQL** (Supabase).

```
educonnect/
├── CLAUDE.md   hướng dẫn cho AI agent (Claude Code tự đọc file này)
├── docs/       quy tắc nghiệp vụ đã chốt, 109 UC, phân quyền, 71 màn
├── database/   educonnect_schema_v0.3.sql (47 bảng, PostgreSQL); dữ liệu mẫu duy nhất: server/scripts/seed-full
├── server/     API Express – http://localhost:5000/api/v1
└── client/     Web React – http://localhost:5173
```

## 0. Dùng AI agent trong IDE
Claude Code tự đọc `CLAUDE.md` ở thư mục gốc. Khi giao việc, nêu rõ mã UC, ví dụ: *"Làm UC-07 View Student List (FE-02) theo docs/business-rules.md và docs/permissions.md"*. Nghiệp vụ mới chốt thì sửa `docs/business-rules.md` trước, rồi mới bảo agent code.

## 1. Cài lần đầu
Cần Node.js 20.19 trở lên (`node -v`).

```bash
cd server
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
```
- Cách nhanh nhất: xin nhóm trưởng file `.env` (gửi riêng, không gửi vào nhóm chat) rồi đặt vào `server/.env`.
- Hoặc tự điền: `DB_PASSWORD` (mật khẩu database Supabase – nhóm trưởng gửi riêng) và `JWT_SECRET` (chuỗi ngẫu nhiên ≥ 32 ký tự, cả nhóm dùng **giống nhau**). Các giá trị `DB_HOST`, `DB_USER`… đã có sẵn trong `.env.example`.
- Kiểm tra kết nối: `npm run db:check` → phải báo `PostgreSQL 17…, 64 tables` và `time zone Asia/Ho_Chi_Minh`.

```bash
cd ../client
npm install
```

## 2. Chạy khi code
Mở 2 cửa sổ terminal:
```bash
cd server && npm run dev     # API, tự khởi động lại khi sửa code (node --watch)
cd client && npm run dev     # Web, mở http://localhost:5173
```

**Unit test (Vitest):** đọc [`docs/testing-guide.md`](docs/testing-guide.md) trước khi viết test, nhất là mục
"Việc cần làm sau khi pull". Test mới nằm trong `server/tests/unit/` (đuôi `.spec.js`); chạy `npm test` trong `server/`.

## 3. Tài khoản đầu tiên
DB chung và DB local dùng **cùng một bộ dữ liệu mẫu đầy đủ** (seed-full: 1444 tài khoản, 36 lớp), mật khẩu chung `Educonnect@2026`. Ví dụ: `sa.huynq` (System Admin), `sm.binhnv` (School Manager), `vuhtgv000015` (GVCN 10A1), `tientdhs000421` (học sinh 10A1), `ph.trungtk1` (phụ huynh).
Seed nhỏ cũ (`lannt`, `baopg`, `huynq`…) đã bị xoá, không dùng lại. Gặp tên cũ trong tài liệu thì tra bảng ở `docs/testing-guide.md` mục 11.2.

Cần thêm một System Admin (vd DB mới chỉ có schema):
```bash
cd server
npm run seed:admin -- sa.admin "System Admin" "<mật khẩu>"
```

## 4. Quy ước code
- **Mỗi FE một thư mục** `server/src/modules/<tên>/` gồm `*.routes.js` → `*.controller.js` → `*.service.js` (SQL nằm ở service). Gắn route trong `server/src/routes.js` (đã ghi sẵn ai làm FE nào). Mẫu: `modules/auth` (UC-01 Sign In).
- **Phân quyền**: `requireAuth` + `requireRole('SCHOOL_MANAGER', ...)` theo **vai trò đang chọn** (`req.user.activeRole`). Phía web chỉ ẩn màn, server vẫn phải kiểm tra.
- **Xoá mềm cho mọi thứ**: không `DELETE` bảng nghiệp vụ, chỉ `UPDATE ... SET deleted_at = NOW()`; mọi `SELECT` lọc `deleted_at IS NULL`. Chỉ xoá cứng: bỏ thích (`post_likes`), `class_event_viewers`, `teacher_subjects`, `user_roles`, `student_parents`, OTP hết hạn.
- **Lỗi**: `throw badRequest('MSGxx', '...')` (xem `utils/AppError.js`); mọi lỗi trả về `{ code, message }`.
- **Nhiều câu SQL phải cùng thành công** (vd lưu điểm + lịch sử điểm): dùng `withTransaction` trong `config/db.js`.
- **Ghi nhật ký** việc quan trọng bằng `logActivity` (danh sách trong ERD 7f).
- Web gọi API qua `client/src/api/client.js` (đã tự gắn token).

## 5. Git
- Nhánh chính `main` (luôn chạy được) và `develop`. Mỗi người làm trên `feature/fe-xx-<tên-ngắn>`, mở Pull Request vào `develop`, cần 1 người review.
- **Không commit** `.env`, `*.pem`, `node_modules` (đã có trong `.gitignore`).

## 6. Database dùng chung
- DB chung trên Supabase (PostgreSQL 17, gói Free): ai sửa/xoá dữ liệu thì cả nhóm thấy → dữ liệu thử nghiệm nên tạo trên DB local dùng một lần: `node scripts/dev-local-db.js` trong `server/` (cổng 55433, dữ liệu đầy đủ; cách cài và cách chạy khi đường dẫn có dấu: `docs/testing-guide.md` mục 3).
- Xem dữ liệu: supabase.com/dashboard → project EduConnect → **Table Editor** hoặc **SQL Editor**.
- Đổi cấu trúc bảng: báo nhóm trưởng, sửa file trong `database/` rồi mới chạy trên Supabase (SQL Editor).
- Gói Free giới hạn số kết nối: mỗi máy để `DB_POOL_MAX=3`. Gặp lỗi "max clients reached" thì đổi `DB_PORT=6543`.
- Gói Free tự tạm dừng project sau 7 ngày không dùng → vào dashboard bấm **Restore project**.
