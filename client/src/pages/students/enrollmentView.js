import { formatDate } from '../../utils/format.js';

// Labels of a class enrollment (FE-02), shared by SCR-08 "Quá trình học", the transfer page's history and the
// promotion roster (27/11/2026, business-rules §4, display only).
export const ENROLLMENT_LABELS = { STUDYING: 'Đang học', TRANSFERRED: 'Đã chuyển lớp', DROPPED: 'Đã nghỉ học' };

// A STUDYING enrollment follows its school year (yearState from the API, computed on the DB's Vietnam date): not
// started yet → "Đã xếp lớp", ended → "Đã hoàn thành", current → "Đang học" (the only green one). UC-11 leaves the old
// year's row STUDYING (promotion = new enrollment), so without this a promoted student showed "Đang học" in two years.
const YEAR_STATE_LABELS = { UPCOMING: 'Đã xếp lớp', ENDED: 'Đã hoàn thành' };

// 07/12/2026 (business-rules §4 "Graduated"): the grade-12 row of a student who graduated. `graduated` comes from the
// API (graduationOf on the server); the client never works it out itself. Neutral, like "Đã hoàn thành".
export const GRADUATED_LABEL = 'Đã ra trường';

// 07/12/2026 (business-rules §4, decided by Anh): the UC-140 choice is named "Nghỉ học" (was "Không lên lớp") on SCR-11.
export const LEAVE_LABEL = 'Nghỉ học';

/**
 * What recording a student as leaving does, shown before it is confirmed on SCR-11 (choice "Nghỉ học") and SCR-08
 * ("Ghi nhận nghỉ học"). It takes effect at once (the server's left_at = NOW()), even while School Manager prepares
 * next year. yearEnded: the class's school year has ended (yearState ENDED from the API): the attendance part is left out.
 */
export function leavingNotice(className, yearEnded) {
  const attendance = yearEnded ? '' : ', học sinh không còn trong danh sách điểm danh từ hôm nay';
  return `Ghi nhận ngay khi xác nhận: học sinh rời các nhóm của lớp ${className}, phụ huynh rời nhóm chung và nhóm phụ huynh${attendance}. Tài khoản không bị khoá.`;
}

/** { label, green } of an enrollment status in its year; graduated (from the API) wins over the rest. */
export function enrollmentLabel(status, yearState, graduated = false) {
  if (graduated) return { label: GRADUATED_LABEL, green: false };
  if (status !== 'STUDYING') return { label: ENROLLMENT_LABELS[status] ?? status, green: false };
  const label = YEAR_STATE_LABELS[yearState];
  return label ? { label, green: false } : { label: ENROLLMENT_LABELS.STUDYING, green: true };
}

/**
 * What one history row shows: { label, green, time, note? }. Needs enrolledAt, leftAt, status, yearState,
 * schoolYearStart, schoolYearEnd (UC-08 enrollmentHistory). TRANSFERRED / DROPPED rows are as before.
 *   not started yet: "Bắt đầu <first day of the year>" + note "Xếp lớp ngày <enrolled_at>";
 *   ended:           "<enrolled_at> – <last day of the year>";
 *   current:         "<enrolled_at> – nay" for the current enrollment only.
 */
export function enrollmentView(e, isCurrent) {
  const { label, green } = enrollmentLabel(e.status, e.yearState, e.graduated);
  if (e.status !== 'STUDYING') {
    return { label, green, time: e.leftAt ? `${formatDate(e.enrolledAt)} – ${formatDate(e.leftAt)}` : formatDate(e.enrolledAt) };
  }
  if (e.yearState === 'UPCOMING') {
    return { label, green, time: `Bắt đầu ${formatDate(e.schoolYearStart)}`, note: `Xếp lớp ngày ${formatDate(e.enrolledAt)}` };
  }
  if (e.yearState === 'ENDED') {
    return { label, green, time: `${formatDate(e.enrolledAt)} – ${formatDate(e.schoolYearEnd)}` };
  }
  // ASSUMPTION: a second STUDYING row of the current year (not the current enrollment) shows its start date alone.
  return { label, green, time: isCurrent ? `${formatDate(e.enrolledAt)} – nay` : formatDate(e.enrolledAt) };
}
