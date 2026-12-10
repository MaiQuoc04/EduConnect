// Left navigation rail (Stitch app shell). Each FE owner adds the screens they build here.
// `roles` = active roles that see the item (omit = everyone). The server still checks every API call.
// Icons: Material Symbols names. Example for FE-02:
//   { to: '/students', label: 'Học sinh', icon: 'school', roles: ['SCHOOL_MANAGER'] }
export const NAV_SECTIONS = [
  {
    label: 'Trường', // Stitch app shell: the school feed is the first item
    items: [
      // FE-08 School Feed (SCR-02, UC-58). System Admin sees no content (business-rules §1).
      { to: '/school-feed', label: 'Bảng tin trường', icon: 'campaign', roles: ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'] },
      { to: '/school-events', label: 'Lịch của trường', icon: 'event_upcoming', roles: ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'] }, // FE-10 school calendar (Dung)
      // FE-08 moderation (25/11/2026): violations, rules, message reports. School Manager only. 27/11/2026: also the
      // comment reports (school feed + teacher group), so this is the School Manager's only moderation item; badge =
      // message + comment reports waiting. The old pages /comment-reports, /group-comment-reports lead here (App.jsx).
      { to: '/moderation', label: 'Quy chuẩn cộng đồng', icon: 'shield', roles: ['SCHOOL_MANAGER'] },
    ],
  },
  {
    // FE-13 (23/11/2026): one page per account type replaces "Tài khoản người dùng" (the list of every account).
    // See, create (UC-95), import (UC-96) and edit the fields of the import file (UC-99). System Admin only.
    label: 'Quản lý tài khoản',
    items: [
      { to: '/admin/students', label: 'Học sinh', icon: 'school', roles: ['SYSTEM_ADMIN'] },
      { to: '/admin/teachers', label: 'Giáo viên', icon: 'co_present', roles: ['SYSTEM_ADMIN'] },
      { to: '/admin/parents', label: 'Phụ huynh', icon: 'family_restroom', roles: ['SYSTEM_ADMIN'] },
      { to: '/admin/school-managers', label: 'Quản lý nhà trường', icon: 'domain', roles: ['SYSTEM_ADMIN'] }, // only System Admin creates these
      // System Admin accounts: list, edit, lock, reset; never created here (npm run seed:admin, business rules §3).
      { to: '/admin/system-admins', label: 'Quản trị hệ thống', icon: 'admin_panel_settings', roles: ['SYSTEM_ADMIN'] },
    ],
  },
  {
    label: 'Quản trị hệ thống', // School Manager sees the password reset requests and its own settings here
    items: [
      // FE-13 System Administration
      { to: '/admin/password-reset-requests', label: 'Yêu cầu cấp lại mật khẩu', icon: 'key', roles: ['SYSTEM_ADMIN', 'SCHOOL_MANAGER'] }, // UC-100 via FE-01 requests
      { to: '/admin/settings', label: 'Cài đặt hệ thống', icon: 'settings', roles: ['SYSTEM_ADMIN'] }, // UC-102
      { to: '/school-settings', label: 'Cài đặt hệ thống', icon: 'settings', roles: ['SCHOOL_MANAGER'] }, // School Manager settings (Dung, 21/11/2026)
      { to: '/admin/maintenance', label: 'Bảo trì hệ thống', icon: 'engineering', roles: ['SYSTEM_ADMIN'] }, // UC-103
    ],
  },
  {
    label: 'Cộng đồng',
    items: [
      { to: '/groups', label: 'Nhóm của tôi', icon: 'groups', roles: ['TEACHER', 'STUDENT', 'PARENT'] }, // FE-04 UC-29
      // FE-05 reported comments of the group feeds (19/11/2026): homeroom teachers (their class feed). A teacher who
      // moderates no feed sees an empty page that says so. FE-08 Anh 27/11/2026: the School Manager handles the teacher
      // group's reports in "Quy chuẩn cộng đồng" (tab "Báo cáo bình luận"), so the item is for teachers only.
      { to: '/group-comment-reports', label: 'Báo cáo bình luận nhóm', icon: 'flag', roles: ['TEACHER'] },
      { to: '/extracurricular', label: 'Ngoại khoá', icon: 'hiking', roles: ['TEACHER', 'STUDENT', 'PARENT'] }, // FE-07 UC-50..57
      { to: '/chat', label: 'Trò chuyện', icon: 'forum', roles: ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'] }, // FE-06 UC-47 (SM: teacher group)
    ],
  },
  {
    label: 'Đào tạo',
    items: [
      { to: '/school-years', label: 'Năm học & học kỳ', icon: 'date_range', roles: ['SCHOOL_MANAGER'] }, // FE-04 UC-20, UC-21
      { to: '/subjects', label: 'Môn học', icon: 'book', roles: ['SCHOOL_MANAGER'] }, // FE-04 UC-22..UC-25
      { to: '/class-tracks', label: 'Loại lớp & số tiết', icon: 'category', roles: ['SCHOOL_MANAGER'] }, // FE-04 UC-26
      { to: '/classes', label: 'Lớp & nhóm', icon: 'groups', roles: ['SCHOOL_MANAGER'] }, // FE-04 UC-27..UC-29
      { to: '/timetables', label: 'Thời khoá biểu', icon: 'calendar_view_week', roles: ['SCHOOL_MANAGER'] }, // FE-10 SCR-27, UC-70..73
      { to: '/timetable', label: 'Thời khoá biểu', icon: 'calendar_view_week', roles: ['TEACHER', 'STUDENT', 'PARENT'] }, // FE-10 SCR-45, UC-74
      { to: '/teaching-schedule', label: 'Lịch dạy', icon: 'event_note', roles: ['TEACHER'] }, // FE-10 SCR-57, UC-75
      { to: '/calendar', label: 'Lịch lớp', icon: 'event', roles: ['TEACHER', 'STUDENT', 'PARENT'] }, // FE-10 SCR-39, UC-76..80
    ],
  },
  {
    // FE-11 Grade Management (Linh)
    label: 'Học tập',
    items: [
      { to: '/grades/entry', label: 'Nhập điểm', icon: 'edit_note', roles: ['TEACHER'] }, // SCR-44 UC-83..UC-85
      { to: '/grades/results', label: 'Kết quả học tập', icon: 'grading', roles: ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'] }, // SCR-47 UC-88
      { to: '/grades/semester-comments', label: 'Nhận xét học kỳ', icon: 'rate_review', roles: ['TEACHER', 'SCHOOL_MANAGER'] }, // SCR-94 UC-144 (AI-assisted comments)
      { to: '/grades/structure', label: 'Cấu trúc điểm', icon: 'tune', roles: ['SCHOOL_MANAGER'] }, // SCR-25 UC-81, UC-82
      { to: '/grades/control', label: 'Quản lý sổ điểm', icon: 'fact_check', roles: ['SCHOOL_MANAGER'] }, // SCR-68 UC-86, UC-87
    ],
  },
  {
    // FE-12 Attendance Management (Quoc)
    label: 'Điểm danh',
    items: [
      { to: '/attendance', label: 'Điểm danh lớp', icon: 'fact_check', roles: ['TEACHER'] }, // SCR-56 UC-90, UC-91, UC-93
      { to: '/attendance', label: 'Điểm danh', icon: 'fact_check', roles: ['STUDENT', 'PARENT'] }, // SCR-53..55 UC-92
      { to: '/attendance/stats', label: 'Thống kê điểm danh', icon: 'monitoring', roles: ['SCHOOL_MANAGER'] }, // SCR-51 UC-94
      { to: '/attendance', label: 'Sửa điểm danh', icon: 'edit_note', roles: ['SCHOOL_MANAGER'] }, // SCR-52 UC-91
    ],
  },
  {
    label: 'Tài khoản',
    items: [
      { to: '/notifications', label: 'Thông báo', icon: 'notifications' }, // FE-09 SCR-04 UC-67
      { to: '/notifications/sent', label: 'Thông báo đã gửi', icon: 'outgoing_mail', roles: ['TEACHER'] }, // FE-09 UC-68
      { to: '/profile', label: 'Hồ sơ của tôi', icon: 'person' }, // FE-01 UC-04
      { to: '/change-password', label: 'Đổi mật khẩu', icon: 'lock_reset' }, // FE-01 UC-05
    ],
  },
  {
    // Stitch app shell: "Hồ sơ" = student / parent / teacher records (FE-02, FE-14, FE-03).
    label: 'Hồ sơ',
    items: [
      { to: '/students', label: 'Học sinh', icon: 'school', roles: ['SCHOOL_MANAGER'] }, // FE-02 UC-07
      { to: '/parents', label: 'Phụ huynh', icon: 'family_restroom', roles: ['SCHOOL_MANAGER'] }, // FE-14 UC-104, SCR-69
      { to: '/teachers', label: 'Giáo viên', icon: 'badge', roles: ['SCHOOL_MANAGER'] }, // SCR-14
      { to: '/departments', label: 'Tổ chuyên môn', icon: 'account_tree', roles: ['SCHOOL_MANAGER'] }, // UC-114
      { to: '/homeroom-assignments', label: 'Phân công chủ nhiệm', icon: 'assignment_ind', roles: ['SCHOOL_MANAGER'] }, // SCR-18
      { to: '/teaching-assignments', label: 'Phân công giảng dạy', icon: 'co_present', roles: ['SCHOOL_MANAGER'] }, // SCR-19
    ],
  },
];

export function navFor(activeRole) {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.roles || item.roles.includes(activeRole)),
  })).filter((section) => section.items.length);
}

// Where each role lands after sign-in (the product has no dashboard). Update when the role's main screen exists.
export const HOME_BY_ROLE = {
  SYSTEM_ADMIN: '/admin/students', // FE-13: first account page (23/11/2026)
  // FE-08: SCR-02 School Feed is the home screen of every role except System Admin.
  SCHOOL_MANAGER: '/school-feed',
  TEACHER: '/school-feed',
  STUDENT: '/school-feed',
  PARENT: '/school-feed',
};
