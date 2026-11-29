// Vietnamese names for the full sample data (fictional people).

export const FAMILY = [
  ['Nguyễn', 30], ['Trần', 11], ['Lê', 9], ['Phạm', 7], ['Hoàng', 5], ['Huỳnh', 4], ['Phan', 4], ['Vũ', 4],
  ['Võ', 4], ['Đặng', 3], ['Bùi', 3], ['Đỗ', 3], ['Hồ', 2], ['Ngô', 2], ['Dương', 2], ['Lý', 1], ['Đinh', 1],
  ['Trịnh', 1], ['Đào', 1], ['Mai', 1], ['Lương', 1], ['Tô', 1], ['Cao', 1], ['Lâm', 1], ['Hà', 1],
];

const MALE_MIDDLE = ['Văn', 'Minh', 'Quốc', 'Đức', 'Hoàng', 'Gia', 'Anh', 'Thành', 'Hữu', 'Quang', 'Tuấn', 'Đăng', 'Nhật', 'Bảo', 'Trọng', 'Xuân', 'Công', 'Thế', 'Duy', 'Khánh'];
const FEMALE_MIDDLE = ['Thị', 'Ngọc', 'Thu', 'Thanh', 'Minh', 'Phương', 'Bảo', 'Khánh', 'Hà', 'Mai', 'Thảo', 'Diệu', 'Gia', 'Kim', 'Quỳnh', 'Hồng', 'Tường', 'Như', 'Hải', 'Ánh'];
const MALE_GIVEN = ['An', 'Bảo', 'Bình', 'Cường', 'Danh', 'Dũng', 'Duy', 'Đạt', 'Đức', 'Hải', 'Hiếu', 'Hoàng', 'Huy', 'Hùng', 'Khang', 'Khánh', 'Khoa', 'Kiên', 'Lâm', 'Long', 'Lộc', 'Minh', 'Nam', 'Nghĩa', 'Nguyên', 'Nhân', 'Phát', 'Phong', 'Phúc', 'Quân', 'Quang', 'Sơn', 'Tài', 'Tâm', 'Thắng', 'Thành', 'Thịnh', 'Tiến', 'Toàn', 'Trí', 'Trung', 'Tuấn', 'Tùng', 'Việt', 'Vinh', 'Vũ'];
const FEMALE_GIVEN = ['An', 'Anh', 'Châu', 'Chi', 'Diệp', 'Dung', 'Giang', 'Hà', 'Hân', 'Hằng', 'Hiền', 'Hoa', 'Hương', 'Huyền', 'Lan', 'Linh', 'Ly', 'Mai', 'My', 'Nga', 'Ngân', 'Ngọc', 'Nhi', 'Nhung', 'Oanh', 'Phương', 'Quyên', 'Quỳnh', 'Tâm', 'Thảo', 'Thơ', 'Thư', 'Thủy', 'Trang', 'Trâm', 'Tú', 'Uyên', 'Vân', 'Vy', 'Xuân', 'Yến'];

export function personName(rand, gender, family = null) {
  const fam = family ?? rand.weighted(FAMILY);
  const male = gender === 'MALE';
  const middle = rand.pick(male ? MALE_MIDDLE : FEMALE_MIDDLE);
  let given = rand.pick(male ? MALE_GIVEN : FEMALE_GIVEN);
  if (given === middle) given = rand.pick(male ? MALE_GIVEN : FEMALE_GIVEN);
  // A few people have two middle names (Nguyễn Ngọc Bảo Trâm).
  if (!male && rand.chance(0.12)) return `${fam} ${middle} ${rand.pick(['Bảo', 'Khánh', 'Minh', 'Gia'])} ${given}`;
  return `${fam} ${middle} ${given}`;
}

export const familyOf = (fullName) => fullName.split(' ')[0];

export const STREETS = ['Lê Lợi', 'Trần Hưng Đạo', 'Nguyễn Trãi', 'Hai Bà Trưng', 'Lý Thường Kiệt', 'Phan Chu Trinh', 'Quang Trung', 'Nguyễn Huệ', 'Hùng Vương', 'Bạch Đằng', 'Lê Duẩn', 'Điện Biên Phủ', 'Nguyễn Văn Linh', 'Hoàng Diệu', 'Ông Ích Khiêm', 'Phan Đình Phùng', 'Tôn Đức Thắng', 'Nguyễn Chí Thanh'];
export const WARDS = ['Phường Hải Châu', 'Phường Thanh Khê', 'Phường Sơn Trà', 'Phường Ngũ Hành Sơn', 'Phường Liên Chiểu', 'Phường Cẩm Lệ', 'Phường An Hải', 'Phường Hoà Cường'];
export const address = (rand) => `${rand.int(1, 280)} ${rand.pick(STREETS)}, ${rand.pick(WARDS)}, TP. Đà Nẵng`;

export const OCCUPATIONS = ['Kỹ sư', 'Giáo viên', 'Bác sĩ', 'Kinh doanh', 'Nhân viên văn phòng', 'Công nhân', 'Nội trợ', 'Kế toán', 'Điều dưỡng', 'Lái xe', 'Buôn bán', 'Công chức', 'Lập trình viên', 'Thợ điện', 'Nông dân', 'Dược sĩ', 'Kiến trúc sư', 'Nhân viên ngân hàng', 'Đầu bếp', 'Bộ đội'];
