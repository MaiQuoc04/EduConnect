// Shared by the FE-13 account screens (UC-95 Create, UC-96 Import): field labels and the Vietnamese text of the
// field error codes the server returns in details.fields ({ field: code }).

export const FIELD_LABELS = {
  fullName: 'Họ và tên',
  roles: 'Vai trò',
  email: 'Email',
  phone: 'Số điện thoại',
  studentCode: 'Mã học sinh',
  dob: 'Ngày sinh',
  gender: 'Giới tính',
  teacherCode: 'Mã giáo viên',
  department: 'Tổ chuyên môn',
  occupation: 'Nghề nghiệp',
  address: 'Địa chỉ',
};

const GENERIC = {
  REQUIRED: 'Vui lòng nhập thông tin này.',
  TOO_LONG: 'Nội dung vượt quá độ dài cho phép.',
  INVALID: 'Giá trị không hợp lệ.',
  DUPLICATE: 'Giá trị này đã được dùng cho tài khoản khác.',
  DUPLICATE_IN_FILE: 'Trùng với một dòng khác trong file.',
};

const BY_FIELD = {
  fullName: { INVALID: 'Họ và tên chỉ gồm chữ cái, khoảng trắng và dấu \' - . (ít nhất 2 chữ cái).' },
  roles: {
    REQUIRED: 'Vui lòng chọn ít nhất một vai trò.',
    EXCLUSIVE: 'Chỉ giáo viên và phụ huynh kiêm nhiệm được với nhau.',
    SYSTEM_ADMIN_NOT_ALLOWED: 'Không thể tạo tài khoản Quản trị hệ thống tại màn hình này.',
    SCHOOL_ROLES_ONLY: 'Bạn chỉ tạo được tài khoản học sinh, giáo viên và phụ huynh.',
    ONE_ROLE: 'Mỗi tài khoản được tạo với một vai trò; vai trò kiêm nhiệm thêm ở trang chi tiết tài khoản.',
  },
  // Thêm vai trò (24/11/2026)
  role: {
    INVALID: 'Vui lòng chọn vai trò cần thêm.',
    ALREADY_ASSIGNED: 'Tài khoản đã có vai trò này.',
    EXCLUSIVE: 'Không thể thêm vai trò này: chỉ giáo viên và phụ huynh kiêm nhiệm được với nhau.',
  },
  email: { INVALID: 'Email không hợp lệ.', DUPLICATE: 'Email này đã được dùng cho tài khoản khác.' },
  phone: {
    INVALID: 'Số điện thoại gồm 10 chữ số và bắt đầu bằng 0.',
    DUPLICATE: 'Số điện thoại này đã được dùng cho tài khoản khác.',
    REQUIRED_FOR_PARENT: 'Tài khoản phụ huynh bắt buộc có số điện thoại.',
  },
  studentCode: { INVALID: 'Mã học sinh gồm HS và 6 chữ số, ví dụ HS000001.', DUPLICATE: 'Mã học sinh này đã tồn tại.' },
  teacherCode: { INVALID: 'Mã giáo viên gồm GV và 6 chữ số, ví dụ GV000001.', DUPLICATE: 'Mã giáo viên này đã tồn tại.' },
  dob: {
    INVALID: 'Ngày sinh không hợp lệ (dạng dd/mm/yyyy).',
    OUT_OF_RANGE: 'Học sinh phải từ 15 tuổi trở lên.',
  },
  gender: { INVALID: 'Giới tính ghi Nam, Nữ hoặc Khác.' },
  department: {
    NOT_IN_LIST: 'Tổ chuyên môn không có trong danh sách của trường. Xem các tổ ở trang Hướng dẫn của file mẫu.',
  },
};

// fieldText('email', 'DUPLICATE') -> 'Email này đã được dùng cho tài khoản khác.'
// With `duplicateRow` (UC-96): 'Trùng với dòng 5 trong file.'
export function fieldText(field, code, duplicateRow) {
  if (code === 'DUPLICATE_IN_FILE' && duplicateRow) return `Trùng với dòng ${duplicateRow} trong file.`;
  return BY_FIELD[field]?.[code] ?? GENERIC[code] ?? GENERIC.INVALID;
}

// Business-rules §4 "Students" (16/12/2026): the date of birth gives an age of at least 15 today, no upper limit.
// The latest allowed date, for the date picker and the quick check before saving (YYYY-MM-DD strings, compared as
// text); the server checks again in SQL.
export function latestStudentDob() {
  const today = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local time
  return `${Number(today.slice(0, 4)) - 15}${today.slice(4)}`;
}

export const dobOutOfRange = (dob) => Boolean(dob) && dob > latestStudentDob();
