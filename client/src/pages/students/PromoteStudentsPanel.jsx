import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  getClassOptions,
  getGradeLevelOptions,
  getSchoolYearOptions,
  listAllStudents,
  promoteStudents,
} from '../../api/students.js';
import Avatar from '../../components/Avatar.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText, ROLE_LABELS } from '../../messages.js';
import { ENROLLMENT_LABELS, enrollmentLabel, LEAVE_LABEL, leavingNotice } from './enrollmentView.js';
import TargetClassPicker from './TargetClassPicker.jsx';
import './PromoteStudentsPanel.css';

// The server's limit per request (UC-11, MAX_PROMOTE_STUDENTS); checked here too so School Manager knows early.
const MAX_STUDENTS = 200;
const MAX_REASON_LENGTH = 255; // UC-140: the server's limit of the leaving reason
const PROMOTE_ERROR = 'Không lên lớp được. Chưa có học sinh nào được ghi nhận. Vui lòng thử lại.';
const ROSTER_ERROR = 'Không tải được danh sách học sinh của lớp. Vui lòng thử lại.';
const YEARS_ERROR = 'Không tải được danh sách năm học. Vui lòng thử lại.';
const CLASSES_ERROR = 'Không tải được danh sách lớp. Vui lòng thử lại.';
// UC-140 (30/11/2026): every studying student of the source class gets one decision. "Lên lớp" and "Lưu ban" share one
// choice: the group's destination class (next grade or same grade) tells which one it is.
const PROMOTE = 'PROMOTE';
const LEAVE = 'LEAVE';
// 07/12/2026 (business-rules §4 "Graduated"): a grade-12 source class has no next grade. Nobody is chosen beforehand;
// each student may stay in grade 12 (PROMOTE into a grade-12 class) or leave (LEAVE); the others graduate when the year
// ends – nothing is sent for them. The server knows the grade too (MSG_PROMOTE_INCOMPLETE is not checked for it).
const LAST_GRADE = '12';
const NOTHING_CHOSEN_12 =
  'Học sinh không được chọn sẽ được ghi nhận ra trường khi năm học kết thúc, không cần thao tác.';
// 07/12/2026 (decided by Anh): "Nghỉ học" of a grade-12 student is not "failed the graduation exam".
const GRADE_12_HINT =
  'Học sinh trượt tốt nghiệp và học lại: chọn Ở lại lớp 12. Nghỉ học chỉ dành cho học sinh thôi học hoặc chuyển trường.';
const MAX_LEAVING_NAMES = 10; // names listed in the confirmation, then "và n học sinh khác"
const GROUP_LABELS = { GENERAL: 'Nhóm chung', STUDENT: 'Nhóm học sinh', PARENT: 'Nhóm phụ huynh' };

// FE-02 error codes are in messages.js (lead, 03/11/2026); errorText() is used first. Only the texts that depend
// on this screen stay here.
const PROMOTE_ERRORS = {
  MSG_INVALID_PARAM: 'Dữ liệu gửi đi không hợp lệ. Vui lòng tải lại trang và thử lại.',
};

// Per-student reasons of a SKIPPED result (results[].message is English, CLAUDE.md): SKIP_* are in messages.js.
const SKIP_FALLBACK = 'Học sinh chưa đủ điều kiện lên lớp.';

// Warnings of a promotion are about a whole class of students, while the server's English text (shared with UC-10)
// speaks of one student; these plural sentences are used for UC-11 even once messages.js has the UC-10 text.
// TODO backend: make the WARN_* message neutral for a batch.
const WARNING_TEXTS = {
  WARN_CLASS_HAS_NO_GROUPS: (d) =>
    `Lớp ${d?.className ?? 'đích'} chưa có nhóm lớp, các học sinh và phụ huynh chưa được thêm vào nhóm nào.`,
  WARN_CLASS_GROUPS_MISSING: (d) => {
    const missing = (d?.missingGroupTypes ?? []).map((t) => GROUP_LABELS[t] ?? t).join(', ');
    return `Lớp ${d?.className ?? 'đích'} còn thiếu ${missing ? missing.toLowerCase() : 'một số nhóm lớp'}, học sinh và phụ huynh chưa được thêm vào các nhóm đó.`;
  },
};
const WARNING_FALLBACK = 'Lên lớp đã hoàn tất nhưng còn một việc chưa thực hiện được. Vui lòng kiểm tra lại nhóm lớp.';

const yearLabel = (name) => String(name ?? '').replace('-', ' – ');
const yearText = (year) => (year ? `Năm học ${yearLabel(year.name)}` : '');
const classText = (target) => (target ? `Lớp ${target.className}` : '');
function promoteErrorText(err) {
  const general = errorText({ code: 'SERVER_ERROR' });
  const known = errorText({ code: err.code, details: err.details });
  if (known !== general || err.code === 'SERVER_ERROR') return err.code === 'SERVER_ERROR' ? PROMOTE_ERROR : known;
  if (PROMOTE_ERRORS[err.code]) return PROMOTE_ERRORS[err.code];
  console.warn(`[PromoteStudents] No Vietnamese message for error code ${err.code}:`, err.message);
  return PROMOTE_ERROR;
}

function skipText({ reason, message, details }) {
  const known = errorText({ code: reason, details });
  if (known !== errorText({ code: 'SERVER_ERROR' }) && known !== message) return known;
  console.warn(`[PromoteStudents] No Vietnamese message for skip reason ${reason}:`, message);
  return SKIP_FALLBACK;
}

function warningText({ code, details, message }) {
  if (WARNING_TEXTS[code]) return WARNING_TEXTS[code](details);
  console.warn(`[PromoteStudents] No Vietnamese message for warning code ${code}:`, message);
  return WARNING_FALLBACK;
}

// School years of getSchoolYearOptions (FE-04 GET /school-years: { schoolYearId, yearName, startDate, isCurrent,
// ended }, by start_date),
// kept on the page as { id, name, startDate }.
const asYear = (y) => (y ? { id: y.schoolYearId, name: y.yearName, startDate: y.startDate } : null);

// Default source year: the current one – business-rules §4: the latest year that has started; before any has
// started, the earliest (the same choice as the server). Dates are "YYYY-MM-DD" strings (db.js), compared as text.
function defaultSourceYear(years, today) {
  return years.find((y) => y.isCurrent) ?? [...years].reverse().find((y) => y.startDate <= today) ?? years[0] ?? null;
}

// The school year right after `year`: the first one that starts after it, by start_date (never by id: 2028-2029 may
// have been created before 2027-2028). The same year as the server's check (previousYearSql, MSG_NOT_NEXT_SCHOOL_YEAR).
function nextYearOf(years, year) {
  return year ? (years.find((y) => y.startDate > year.startDate) ?? null) : null;
}

// Source years (business-rules §4, 29/11/2026 screen fix): only a year whose next year exists and has not ended
// (`ended` = today after end_date, the server's lockOpenYear / MSG_SCHOOL_YEAR_ENDED).
function sourceYearsOf(years) {
  return years.filter((y) => {
    const next = nextYearOf(years, y);
    return next && !next.ended;
  });
}

// The preferred source year if it can be used, else the usable one nearest to it in the year order.
// ASSUMPTION: "nearest" = fewest years away in start_date order; on a tie the earlier year is kept.
function pickSourceYear(years, sources, preferred) {
  if (!sources.length) return null;
  if (preferred && sources.includes(preferred)) return preferred;
  const at = preferred ? years.indexOf(preferred) : 0;
  const away = (y) => Math.abs(years.indexOf(y) - at);
  return sources.reduce((best, y) => (away(y) < away(best) ? y : best));
}

// Grade levels a student of a source class can go to (business-rules §4, the server's SKIP_GRADE_NOT_ALLOWED check):
// first the next grade, i.e. grade name + 1 like promoteStudents (Number(grade_level_name) + 1; grade_levels only
// holds 10, 11, 12), offered only when that grade level exists; then the same grade (repeating a year).
// fromGrade: gradeLevelName of the source class; gradeLevels: getGradeLevelOptions().
function targetGradesOf(fromGrade, gradeLevels) {
  const n = Number(fromGrade);
  if (fromGrade === null || fromGrade === undefined || !Number.isInteger(n)) return [];
  const next = String(n + 1);
  const grades = [];
  if (gradeLevels.some((g) => Number(g.gradeLevelName) === n + 1)) grades.push({ grade: next, label: `Khối ${next} – Lên lớp` });
  grades.push({ grade: String(fromGrade), label: `Khối ${fromGrade} – Ở lại lớp` });
  return grades;
}

// "YYYY-MM-DD" of today on this device; only used to pick a default year when no year is current.
function todayText() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// School year select. years: [{ schoolYearId, yearName, isCurrent }]; value: { id, name } or null.
function YearSelect({ id, label, years, value, onChange, disabled, error, help, placeholder }) {
  const msgId = `${id}-msg`;
  return (
    <div className={`field promote-students-year${error ? ' invalid' : ''}`}>
      <label className="field-label" htmlFor={id}>
        <span>
          {label} <span className="transfer-student-required">*</span>
        </span>
      </label>
      <div className="input-wrap">
        <select
          id={id}
          className="input transfer-student-select"
          value={value?.id ?? ''}
          onChange={(e) => onChange(asYear(years.find((y) => String(y.schoolYearId) === e.target.value)))}
          disabled={disabled || !years.length}
          aria-invalid={Boolean(error)}
          aria-describedby={msgId}
        >
          {!value && <option value="">{placeholder}</option>}
          {years.map((y) => (
            <option key={y.schoolYearId} value={y.schoolYearId}>
              {yearLabel(y.yearName)}
              {y.isCurrent ? ' · hiện tại' : ''}
            </option>
          ))}
        </select>
        <Icon name="unfold_more" size="sm" className="transfer-student-select-icon" />
      </div>
      {error ? (
        <span id={msgId} className="field-error" role="alert">
          {error}
        </span>
      ) : (
        <span id={msgId} className="field-help">
          {help}
        </span>
      )}
    </div>
  );
}

// Business rules of a promotion (business-rules §4, §6). 07/12/2026: a closed <details> above step 1, the whole width,
// instead of the right-hand column (the decision table needs the width).
function Rules() {
  return (
    <details className="card card-outline transfer-student-rules promote-students-rules">
      <summary>
        <span className="transfer-student-rules-title">
          <Icon name="rule" size="sm" />
          Nguyên tắc lên lớp
        </span>
        <span className="caption muted promote-students-rules-gist">
          Lên lớp tạo bản ghi mới ở năm học mới · Nghỉ học có hiệu lực ngay · Khối 12: chỉ chọn em ở lại lớp hoặc nghỉ học
        </span>
        <Icon name="expand_more" size="sm" className="promote-students-rules-chevron" />
      </summary>
      <ul className="caption">
        <li>Lên lớp tạo bản ghi mới ở năm học mới; bản ghi năm cũ được giữ nguyên làm lịch sử.</li>
        <li>Điểm và điểm danh của năm cũ không bị ảnh hưởng.</li>
        <li>Học sinh và phụ huynh được thêm vào nhóm của lớp mới; nhóm của năm cũ vẫn xem lại được.</li>
        <li>Năm học đích là năm học liền sau năm học nguồn, chưa kết thúc.</li>
        <li>Lớp đích chỉ gồm lớp của khối kế tiếp (lên lớp) và cùng khối (ở lại lớp). Học sinh khối 12 chỉ có thể ở lại lớp.</li>
        <li>
          Lớp khối 10, 11: mỗi học sinh đang học của lớp nguồn phải được quyết định: lên lớp, lưu ban hoặc nghỉ học.
        </li>
        <li>
          Nghỉ học được ghi nhận ở năm học nguồn ngay khi xác nhận, không đợi sang năm học mới: học sinh rời các nhóm của
          lớp, phụ huynh rời nhóm chung và nhóm phụ huynh, học sinh không còn trong danh sách điểm danh từ hôm đó. Tài
          khoản không bị khoá.
        </li>
        <li>
          Lớp khối 12: chỉ chọn học sinh ở lại lớp 12 hoặc nghỉ học. Học sinh trượt tốt nghiệp và học lại chọn ở lại lớp
          12; nghỉ học chỉ dành cho học sinh thôi học hoặc chuyển trường. Các học sinh còn lại được ghi nhận ra trường khi
          năm học kết thúc, không cần thao tác; tài khoản vẫn hoạt động.
        </li>
      </ul>
    </details>
  );
}

// overWarning (27/11/2026, FE-04 class size): the 409 MSG_CLASS_OVER_WARNING of the first try, listing every class that
// goes above the recommended size; the button then sends the promotion again with the confirmation.
// count = students promoted or repeating, leaving = names of the students recorded as leaving ("Nghỉ học", UC-140).
// lastGrade / graduating (07/12/2026): a grade-12 source class – count = students staying in grade 12, graduating =
// students with no choice (they graduate when the year ends; nothing is written for them).
// sourceEnded: the source year has ended (yearState of the roster) – no "attendance from today" in the leaving notice.
function ConfirmDialog({
  open, fromYear, toYear, fromClass, groups, count, leaving, lastGrade, graduating, sourceEnded, busy, overWarning,
  onCancel, onConfirm,
}) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="transfer-student-dialog promote-students-dialog"
      aria-labelledby="promote-students-dialog-title"
      aria-describedby="promote-students-dialog-desc"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className="transfer-student-dialog-head">
        <Icon name="verified_user" />
        <h2 id="promote-students-dialog-title" className="title-sm">
          Xác nhận lên lớp
        </h2>
      </div>
      <div id="promote-students-dialog-desc">
        <p>Lớp {fromClass?.className}:</p>
        <ul className="promote-students-dialog-counts">
          <li>
            <span className="strong mono">{count}</span> học sinh {lastGrade ? 'ở lại lớp 12' : 'lên lớp hoặc lưu ban'}
          </li>
          {lastGrade && (
            <li>
              <span className="strong mono">{graduating}</span> học sinh ra trường khi năm học kết thúc, không có thay đổi
              nào được lưu cho các em
            </li>
          )}
        </ul>
        <p className="transfer-student-dialog-move">
          <span className="chip">{yearText(fromYear)}</span>
          <Icon name="arrow_forward" size="sm" />
          <span className="chip ink">{yearText(toYear)}</span>
        </p>
        {count > 0 && (
          <ul className="promote-students-dialog-groups">
            {groups.map((g, i) => (
              <li key={g.key}>
                <span className="caption muted">Nhóm {i + 1}</span>
                <span>
                  <span className="strong mono">{g.count}</span> học sinh
                </span>
                <Icon name="arrow_forward" size="sm" />
                <span className="chip ink">{classText(g.target)}</span>
              </li>
            ))}
          </ul>
        )}
        {count > 0 && (
          <div className="notice amber">
            <Icon name="warning" size="sm" />
            <p>
              Lên lớp không hoàn tác được. Mỗi học sinh có thêm một bản ghi lớp ở năm học đích; bản ghi, điểm và điểm danh
              của năm cũ được giữ nguyên.
            </p>
          </div>
        )}
        {/* 07/12/2026: the leaving students have their own paragraph – they leave today, not next year. */}
        {leaving.length > 0 && (
          <div className="notice promote-students-dialog-leaving">
            <Icon name="person_off" size="sm" />
            <div>
              <p className="notice-title">
                {leaving.length} học sinh nghỉ học, rời lớp {fromClass?.className} ngay hôm nay
              </p>
              <p>
                {leaving.slice(0, MAX_LEAVING_NAMES).join(', ')}
                {leaving.length > MAX_LEAVING_NAMES && ` và ${leaving.length - MAX_LEAVING_NAMES} học sinh khác`}.
              </p>
              <p>
                {leavingNotice(fromClass?.className, sourceEnded)} Nghỉ học được ghi nhận ở{' '}
                {yearText(fromYear).toLowerCase()}; điểm và điểm danh được giữ nguyên. Có thể huỷ ghi nhận ở trang chi tiết
                học sinh.
              </p>
            </div>
          </div>
        )}
        {overWarning && (
          <div className="notice amber" role="alert">
            <Icon name="groups" size="sm" />
            <p>{errorText(overWarning)} Bạn vẫn muốn lên lớp vào các lớp này?</p>
          </div>
        )}
      </div>
      <div className="transfer-student-dialog-actions">
        {/* The safe button gets the focus: confirming must be a deliberate click. */}
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy} autoFocus>
          Quay lại
        </button>
        <button type="button" className="btn btn-primary" onClick={onConfirm} disabled={busy}>
          <Icon name={busy ? 'progress_activity' : 'upgrade'} size="sm" className={busy ? 'transfer-student-spin' : undefined} />
          {busy ? 'Đang lên lớp…' : overWarning ? 'Vẫn lên lớp' : 'Xác nhận lên lớp'}
        </button>
      </div>
    </dialog>
  );
}

// Result of one promotion request: summary, warnings and one row per student. SKIPPED is a normal outcome (amber),
// not an error.
// UC-140: DROPPED rows (students recorded as not promoted) are neutral, not amber like SKIPPED.
function Result({ result, fromYear, toYear, backTo, onAgain }) {
  const [filter, setFilter] = useState('ALL');
  const { summary, results, warnings } = result;
  const notPromoted = summary.notPromoted ?? 0;
  const graduating = summary.graduating; // grade-12 source class only (07/12/2026)
  const saved = summary.promoted > 0 || notPromoted > 0;
  const shown = filter === 'ALL' ? results : results.filter((r) => r.status === filter);
  const emptyText = filter === 'DROPPED' ? 'Không có học sinh nào được ghi nhận nghỉ học.' : 'Không có học sinh nào bị bỏ qua.';
  return (
    <section className="card card-outline promote-students-result" aria-labelledby="promote-students-result-title">
      <div className="transfer-student-result-head">
        <Icon name={saved ? 'check_circle' : 'info'} className={saved ? undefined : 'promote-students-none'} />
        <div>
          <h2 id="promote-students-result-title" className="title-sm">
            {graduating !== undefined
              ? summary.promoted ? `Đã xếp ${summary.promoted} học sinh ở lại lớp 12` : 'Không có học sinh nào ở lại lớp 12'
              : summary.promoted ? `Đã lên lớp cho ${summary.promoted} học sinh` : 'Không có học sinh nào được lên lớp'}
          </h2>
          <p className="caption muted">
            {yearText(fromYear)} → {yearText(toYear)}
            {notPromoted > 0 && ` · ${notPromoted} học sinh được ghi nhận nghỉ học`}
            {graduating > 0 && ` · ${graduating} học sinh ra trường khi năm học kết thúc`}
          </p>
        </div>
        {saved && <span className="stamp">Đã lưu</span>}
      </div>

      <dl className="promote-students-summary">
        <div>
          <dt className="label-upper">Tổng số</dt>
          <dd className="mono">{summary.total}</dd>
        </div>
        <div className="green">
          <dt className="label-upper">Đã lên lớp</dt>
          <dd className="mono">{summary.promoted}</dd>
        </div>
        <div>
          <dt className="label-upper">{LEAVE_LABEL}</dt>
          <dd className="mono">{notPromoted}</dd>
        </div>
        {graduating !== undefined && (
          <div>
            <dt className="label-upper">Ra trường</dt>
            <dd className="mono">{graduating}</dd>
          </div>
        )}
        <div className={summary.skipped ? 'amber' : undefined}>
          <dt className="label-upper">Bỏ qua</dt>
          <dd className="mono">{summary.skipped}</dd>
        </div>
      </dl>

      {warnings.length > 0 && (
        <div className="transfer-student-warnings">
          {warnings.map((w, i) => (
            <div key={`${w.code}-${w.details?.classId ?? i}`} className="notice amber" role="status">
              <Icon name="warning" size="sm" />
              <div>
                <p className="notice-title">Lên lớp đã hoàn tất, còn một việc cần lưu ý</p>
                <p>{warningText(w)}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="promote-students-result-tools">
        <div className="promote-students-filter" role="group" aria-label="Lọc kết quả">
          <button type="button" className={filter === 'ALL' ? 'active' : ''} aria-pressed={filter === 'ALL'} onClick={() => setFilter('ALL')}>
            Tất cả <span className="mono">{summary.total}</span>
          </button>
          <button
            type="button"
            className={filter === 'DROPPED' ? 'active' : ''}
            aria-pressed={filter === 'DROPPED'}
            onClick={() => setFilter('DROPPED')}
          >
            {LEAVE_LABEL} <span className="mono">{notPromoted}</span>
          </button>
          <button
            type="button"
            className={filter === 'SKIPPED' ? 'active' : ''}
            aria-pressed={filter === 'SKIPPED'}
            onClick={() => setFilter('SKIPPED')}
          >
            Chỉ bỏ qua <span className="mono">{summary.skipped}</span>
          </button>
        </div>
      </div>

      <div className="promote-students-scroll">
        <table className="table">
          <thead>
            <tr>
              <th className="num">Mã HS</th>
              <th className="sticky">Họ và tên</th>
              <th>Lớp cũ → lớp mới</th>
              <th>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={4} className="promote-students-empty">
                  {emptyText}
                </td>
              </tr>
            )}
            {shown.map((r) => (
              <tr key={r.studentId} className={r.status === 'SKIPPED' ? 'is-skipped' : undefined}>
                <td className="num mono caption">{r.studentCode ?? '—'}</td>
                <td className="sticky">
                  <span className="strong">{r.fullName ?? `Mã học sinh ${r.studentId}`}</span>
                </td>
                <td>
                  {r.status === 'PROMOTED' ? (
                    <span className="promote-students-move">
                      <span className="chip">{r.fromClassName}</span>
                      <Icon name="arrow_forward" size="sm" />
                      <span className="chip ink">{r.toClassName}</span>
                    </span>
                  ) : r.status === 'DROPPED' ? (
                    <span className="promote-students-move">
                      <span className="chip">{r.fromClassName}</span>
                      <span className="caption muted">rời lớp</span>
                    </span>
                  ) : (
                    <span className="caption muted">Không thay đổi</span>
                  )}
                </td>
                <td>
                  {r.status === 'PROMOTED' ? (
                    <span className="pill green">Đã lên lớp</span>
                  ) : r.status === 'DROPPED' ? (
                    <span className="pill">{ENROLLMENT_LABELS.DROPPED}</span>
                  ) : (
                    <div className="promote-students-outcome">
                      <span className="pill amber">Bỏ qua</span>
                      <span className="caption">{skipText(r)}</span>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="transfer-student-footer">
        <span className="caption muted">Quá trình học của các học sinh đã được cập nhật.</span>
        <div className="transfer-student-buttons">
          <Link to={backTo} className="btn btn-secondary">
            Về danh sách học sinh
          </Link>
          <button type="button" className="btn btn-primary" onClick={onAgain}>
            <Icon name="upgrade" size="sm" />
            Lên lớp cho lớp khác
          </button>
        </div>
      </div>
    </section>
  );
}

let nextGroupKey = 1;
const newGroup = () => ({ key: nextGroupKey++, target: null });

// SCR-11 Student Transfer & Promotion – the promotion tab (UC-11 Promote Students), School Manager only.
// A batch action, not tied to one student: opened at /students/promote (Student List button, or the tab of the
// transfer page). Steps: 1. source year, source class and destination year; 2. a decision for every STUDYING
// student of the class (UC-140: "Lên lớp / Lưu ban" or "Nghỉ học" – named "Không lên lớp" until 07/12/2026); 3. one or more groups, each with a destination class (split a class, or keep some students in the same
// grade); 4. confirmation. The selects only offer what the server accepts (29/11/2026): the next school year, not
// ended, and classes of the next grade (promotion) or the same grade (repeating). The server still checks everything.
// Design: Stitch "SCR-11 Student Transfer & Promotion", promotion tab. Its school-wide grade table (with academic
// review and graduation) has no API behind it; this keeps its look (banner, stamp, table card) for one class at a time.
export default function PromoteStudentsPanel({ tabs }) {
  const location = useLocation();
  const toast = useToast();
  const { user, activeRole } = useAuth();
  const handoff = location.state ?? {};
  const backTo = `/students${handoff.listSearch ?? ''}`;

  // Step 1 – scope. Years and classes come from FE-04 (GET /school-years, GET /classes?schoolYearId=).
  const [years, setYears] = useState(null); // getSchoolYearOptions(), by start_date
  const [yearsError, setYearsError] = useState('');
  const [yearsAttempt, setYearsAttempt] = useState(0);
  const [fromYear, setFromYear] = useState(null); // { id, name, startDate }
  const [fromClass, setFromClass] = useState(handoff.fromClass ?? null); // { classId, className }
  const [toYear, setToYear] = useState(null);
  const [sourceClasses, setSourceClasses] = useState(null); // classes of fromYear (options shape)
  const [targetClasses, setTargetClasses] = useState(null); // classes of toYear
  const [classesError, setClassesError] = useState('');
  const [gradeLevels, setGradeLevels] = useState(null); // getGradeLevelOptions(): which grade has a next one
  // Step 2 – roster of the source class and who is already in the destination year.
  const [roster, setRoster] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [rosterAttempt, setRosterAttempt] = useState(0);
  const [enrolledInTarget, setEnrolledInTarget] = useState(null); // Map studentId -> className
  // UC-140: Map studentId -> PROMOTE | LEAVE (missing = not decided yet) and the optional leaving reasons.
  const [decisionOf, setDecisionOf] = useState(() => new Map());
  const [reasonOf, setReasonOf] = useState(() => new Map());
  const [highlighted, setHighlighted] = useState(() => new Set()); // undecided students the last check pointed at
  const [defaultsFor, setDefaultsFor] = useState(null); // a roster just loaded, waiting for its grade to pick defaults
  // Step 1 hint: STUDYING students of the source year, for "n chưa quyết định" next to each source class.
  const [sourceStudying, setSourceStudying] = useState(null);
  // Step 3 – groups and who goes in which.
  const [groups, setGroups] = useState(() => [newGroup()]);
  const [groupOf, setGroupOf] = useState(() => new Map());
  // Errors, confirmation, result.
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [overWarning, setOverWarning] = useState(null); // 409 MSG_CLASS_OVER_WARNING waiting for a confirmation
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false); // a second click before React re-renders must not send a second promotion
  const [result, setResult] = useState(null);
  const [round, setRound] = useState(0); // "promote another class" remounts the class fields

  // School years, then the defaults: source = the current year (or the student's year when opened from the transfer
  // tab) when it can be promoted from, else the nearest one that can; destination = the year right after it.
  useEffect(() => {
    const controller = new AbortController();
    setYearsError('');
    getSchoolYearOptions({ signal: controller.signal })
      .then((schoolYears) => {
        setYears(schoolYears);
        const handed = schoolYears.find((y) => y.schoolYearId === handoff.fromSchoolYear?.id);
        const preferred = handed ?? defaultSourceYear(schoolYears, todayText());
        const source = pickSourceYear(schoolYears, sourceYearsOf(schoolYears), preferred);
        setFromYear(asYear(source));
        setToYear(asYear(nextYearOf(schoolYears, source)));
        if (source !== handed) setFromClass(null); // a handed class belongs to the handed year
      })
      .catch((err) => {
        if (!controller.signal.aborted) setYearsError(err.code === 'NETWORK_ERROR' ? errorText(err) : YEARS_ERROR);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearsAttempt]);

  // Grade levels (10, 11, 12): tells which source grade has a next grade; shares the retry of the years.
  useEffect(() => {
    if (gradeLevels) return undefined;
    const controller = new AbortController();
    getGradeLevelOptions({ signal: controller.signal })
      .then(setGradeLevels)
      .catch(() => {
        if (!controller.signal.aborted) setClassesError(CLASSES_ERROR);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearsAttempt]);

  // Classes of the source year and of the destination year (with their current size). Reloaded after a promotion
  // ("round") so the sizes are up to date.
  useEffect(() => {
    setSourceClasses(null);
    setClassesError('');
    if (!fromYear) return undefined;
    const controller = new AbortController();
    getClassOptions(fromYear.id, { signal: controller.signal })
      .then(setSourceClasses)
      .catch(() => {
        if (!controller.signal.aborted) setClassesError(CLASSES_ERROR);
      });
    return () => controller.abort();
  }, [fromYear?.id, round, yearsAttempt]);

  useEffect(() => {
    setTargetClasses(null);
    setClassesError('');
    if (!toYear) return undefined;
    const controller = new AbortController();
    getClassOptions(toYear.id, { signal: controller.signal })
      .then(setTargetClasses)
      .catch(() => {
        if (!controller.signal.aborted) setClassesError(CLASSES_ERROR);
      });
    return () => controller.abort();
  }, [toYear?.id, round, yearsAttempt]);

  // Students of the source class in the source year: one row per student (UC-07 without status = their current
  // enrollment of the year), so a student who transferred out is listed under their new class, not here.
  useEffect(() => {
    setRoster(null);
    setRosterError('');
    if (!fromYear || !fromClass) return undefined;
    const controller = new AbortController();
    listAllStudents({ schoolYearId: fromYear.id, classId: fromClass.classId }, { signal: controller.signal })
      .then((items) => {
        setRoster(items);
        // Default decisions are set once the class's grade is known (effect below).
        setDecisionOf(new Map());
        setDefaultsFor(items);
        setReasonOf(new Map());
        setHighlighted(new Set());
        setGroupOf(new Map()); // everyone starts in the first group (groupKeyOf)
      })
      .catch((err) => {
        if (!controller.signal.aborted) setRosterError(err.code === 'NETWORK_ERROR' ? errorText(err) : ROSTER_ERROR);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromYear?.id, fromClass?.classId, rosterAttempt]);

  // Students who already have a class in the destination year: they need no decision (the server neither asks for one
  // nor promotes them again, SKIP_ALREADY_ENROLLED), so they are marked and get no choice.
  useEffect(() => {
    setEnrolledInTarget(null);
    if (!toYear) return undefined;
    const controller = new AbortController();
    listAllStudents({ schoolYearId: toYear.id }, { signal: controller.signal })
      // UC-07 for a year also lists students with no class that year (className null): only those with a class
      // count, like the server's check (an enrollment of any status in the destination year). A graduated row (07/12/2026)
      // carries its old grade-12 class, not a class of the destination year, so it does not count either.
      .then((items) => setEnrolledInTarget(new Map(items.filter((s) => s.className && !s.graduated).map((s) => [s.studentId, s.className]))))
      .catch(() => {}); // only a hint; the server decides
    return () => controller.abort();
  }, [toYear?.id, rosterAttempt]);

  useEffect(() => {
    if (!enrolledInTarget || !roster) return;
    setDecisionOf((prev) => new Map([...prev].filter(([studentId]) => !enrolledInTarget.has(studentId))));
  }, [enrolledInTarget, roster]);

  // Step 1 hint (UC-140): who studies in which class of the source year. Only a hint, the server decides.
  useEffect(() => {
    setSourceStudying(null);
    if (!fromYear) return undefined;
    const controller = new AbortController();
    listAllStudents({ schoolYearId: fromYear.id, status: 'STUDYING' }, { signal: controller.signal })
      .then(setSourceStudying)
      .catch(() => {});
    return () => controller.abort();
  }, [fromYear?.id, round]);

  const sameYear = fromYear && toYear && fromYear.id === toYear.id;
  const sourceYears = sourceYearsOf(years ?? []);
  const noSourceYear = Boolean(years) && sourceYears.length === 0; // steps 2–3 hidden
  // The source class's grade: from the loaded classes (a class handed by the transfer tab has no grade).
  const fromGrade = fromClass
    ? (sourceClasses?.find((c) => c.classId === fromClass.classId)?.gradeLevelName ?? fromClass.gradeLevelName ?? null)
    : null;
  const targetGrades = fromGrade !== null && gradeLevels ? targetGradesOf(fromGrade, gradeLevels) : null;
  // ASSUMPTION: every student still studying in a grade 10 / 11 class starts as "Lên lớp / Lưu ban" (promoting a whole
  // class is the usual case); School Manager changes the students who are not promoted. Students who left have no
  // choice. A grade-12 class starts with nobody chosen (07/12/2026): staying in grade 12 is the exception.
  useEffect(() => {
    if (!defaultsFor || fromGrade === null) return;
    if (String(fromGrade) !== LAST_GRADE) {
      const eligible = defaultsFor.filter((s) => s.enrollmentStatus === 'STUDYING').map((s) => s.studentId);
      setDecisionOf(new Map(eligible.map((studentId) => [studentId, PROMOTE])));
    }
    setDefaultsFor(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultsFor, fromGrade]);

  // Grades offered for which the destination year has no class yet.
  const missingGrades = targetGrades && targetClasses
    ? targetGrades.filter((t) => !targetClasses.some((c) => c.gradeLevelName === t.grade))
    : [];
  // Students who need a decision: STUDYING in the class and not yet in the destination year (the server's rule).
  const decidable = (roster ?? []).filter((s) => s.enrollmentStatus === 'STUDYING' && !enrolledInTarget?.has(s.studentId));
  const chosen = decidable.filter((s) => decisionOf.get(s.studentId) === PROMOTE); // promoted or repeating
  const leaving = decidable.filter((s) => decisionOf.get(s.studentId) === LEAVE);
  const undecided = decidable.filter((s) => !decisionOf.has(s.studentId));
  const lastGrade = fromGrade !== null && String(fromGrade) === LAST_GRADE;
  const graduating = lastGrade ? undecided : []; // grade 12: no choice = graduates when the year ends
  const nothingChosen12 = lastGrade && Boolean(roster) && chosen.length + leaving.length === 0;
  // A student without a group of their own (or whose group was removed) is in the first group.
  const groupKeyOf = (studentId) => {
    const key = groupOf.get(studentId);
    return groups.some((g) => g.key === key) ? key : groups[0].key;
  };
  const countOf = (key) => chosen.filter((s) => groupKeyOf(s.studentId) === key).length;
  const allPromoted = decidable.length > 0 && chosen.length === decidable.length;
  // Step 1 hint: per source class, its STUDYING students not yet placed in the destination year (UC-140).
  const pendingByClass = new Map();
  if (sourceStudying && enrolledInTarget) {
    for (const s of sourceStudying) {
      if (s.classId && !enrolledInTarget.has(s.studentId)) pendingByClass.set(s.classId, (pendingByClass.get(s.classId) ?? 0) + 1);
    }
  }
  const describeSource = sourceStudying && enrolledInTarget
    ? (option) => {
      // A grade-12 class needs no decision for every student (07/12/2026), so it shows no count.
      if (option.gradeLevelName === LAST_GRADE) return {};
      const n = pendingByClass.get(option.id) ?? 0;
      return n ? { note: `${n} chưa quyết định` } : {};
    }
    : undefined;

  function clearErrors(...keys) {
    setErrors((e) => {
      const next = { ...e };
      for (const key of keys) delete next[key];
      return next;
    });
    setFormError('');
  }

  // A new source year also gets its own destination: the year right after it.
  function changeFromYear(year) {
    setFromYear(year);
    setFromClass(null);
    changeToYear(asYear(nextYearOf(years, year)));
    clearErrors('fromYear', 'fromClass', 'toYear');
  }

  // A new source class: a destination class of a grade it cannot go to is cleared, not kept.
  function changeFromClass(value) {
    setFromClass(value);
    const allowed = value && gradeLevels ? targetGradesOf(value.gradeLevelName, gradeLevels).map((g) => g.grade) : [];
    setGroups((gs) => gs.map((g) => (g.target && allowed.includes(g.target.gradeLevelName) ? g : { ...g, target: null })));
    clearErrors('fromClass', 'students', 'groups');
  }

  function changeToYear(year) {
    setToYear(year);
    setGroups((gs) => gs.map((g) => ({ ...g, target: null }))); // classes belong to one year
    clearErrors('toYear', 'groups');
  }

  // value: PROMOTE | LEAVE | null (not decided).
  function decide(studentId, value) {
    setDecisionOf((prev) => {
      const next = new Map(prev);
      if (value) next.set(studentId, value);
      else next.delete(studentId);
      return next;
    });
    setHighlighted((prev) => {
      if (!prev.has(studentId)) return prev;
      const next = new Set(prev);
      next.delete(studentId);
      return next;
    });
    clearErrors('students');
  }

  function decideAll(value) {
    setDecisionOf(value ? new Map(decidable.map((s) => [s.studentId, value])) : new Map());
    setHighlighted(new Set());
    clearErrors('students');
  }

  function setReason(studentId, text) {
    setReasonOf((prev) => new Map(prev).set(studentId, text));
  }

  // Points at the undecided students: the error lists them and the first row is scrolled into view.
  function showUndecided(ids) {
    const list = (roster ?? []).filter((s) => ids.includes(s.studentId));
    const names = list.slice(0, 5).map((s) => s.fullName).join(', ');
    const more = list.length > 5 ? ` và ${list.length - 5} học sinh khác` : '';
    setHighlighted(new Set(ids));
    setErrors((e) => ({
      ...e,
      students: `Còn ${ids.length} học sinh chưa được quyết định${names ? `: ${names}${more}` : ''}. Chọn lên lớp, lưu ban hoặc nghỉ học cho từng em.`,
    }));
    requestAnimationFrame(() => {
      const first = (roster ?? []).find((s) => ids.includes(s.studentId));
      if (first) document.getElementById(`promote-students-row-${first.studentId}`)?.scrollIntoView({ block: 'center' });
    });
  }

  function setTarget(key, target) {
    setGroups((gs) => gs.map((g) => (g.key === key ? { ...g, target } : g)));
    clearErrors('groups');
  }

  function addGroup() {
    setGroups((gs) => [...gs, newGroup()]);
    clearErrors('groups');
  }

  // The students of a removed group go back to the first group.
  function removeGroup(key) {
    const rest = groups.filter((g) => g.key !== key);
    setGroups(rest);
    setGroupOf((m) => new Map([...m].map(([studentId, k]) => [studentId, k === key ? rest[0].key : k])));
    clearErrors('groups');
  }

  function askConfirm(e) {
    e.preventDefault();
    if (busy) return;
    const next = {};
    if (!fromYear) next.fromYear = 'Vui lòng chọn năm học nguồn.';
    if (!toYear) next.toYear = 'Vui lòng nhập năm học đích.';
    else if (sameYear) next.toYear = errorText({ code: 'MSG_SAME_SCHOOL_YEAR' });
    if (fromYear && !fromClass) next.fromClass = 'Vui lòng chọn lớp nguồn.';
    if (fromClass && roster && decidable.length === 0) next.students = 'Lớp này không còn học sinh nào cần quyết định.';
    else if (nothingChosen12) next.students = NOTHING_CHOSEN_12;
    if (chosen.length + leaving.length > MAX_STUDENTS) {
      next.students = errorText({ code: 'MSG_TOO_MANY_STUDENTS', details: { max: MAX_STUDENTS } });
    }
    if (leaving.some((s) => [...(reasonOf.get(s.studentId) ?? '').trim()].length > MAX_REASON_LENGTH)) {
      next.students = `Lý do nghỉ học tối đa ${MAX_REASON_LENGTH} ký tự.`;
    }
    // Destination classes only matter for students who are promoted or repeating.
    const groupErrors = {};
    if (chosen.length) {
      groups.forEach((g) => {
        if (!g.target || (targetGrades && !targetGrades.some((t) => t.grade === g.target.gradeLevelName))) {
          groupErrors[g.key] = 'Vui lòng chọn lớp đích.';
        }
        else if (countOf(g.key) === 0) groupErrors[g.key] = 'Nhóm chưa có học sinh. Chọn nhóm này cho một số học sinh hoặc xoá nhóm.';
      });
    }
    if (toYear && Object.keys(groupErrors).length) next.groups = groupErrors;
    setErrors(next);
    setFormError('');
    if (!next.students && undecided.length && !lastGrade) {
      showUndecided(undecided.map((s) => s.studentId));
      return;
    }
    if (Object.keys(next).length || !roster) {
      document.querySelector('.promote-students [aria-invalid="true"], .promote-students .field-error')?.closest('.field, .promote-students-step')?.scrollIntoView({ block: 'center' });
      return;
    }
    setOverWarning(null);
    setConfirming(true);
  }

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const body = {
      fromSchoolYearId: fromYear.id,
      toSchoolYearId: toYear.id,
      fromClassId: fromClass.classId,
      // No student promoted (the whole class recorded as not promoted): no group is sent.
      groups: chosen.length
        ? groups.map((g) => ({
          toClassId: g.target.classId,
          studentIds: chosen.filter((s) => groupKeyOf(s.studentId) === g.key).map((s) => s.studentId),
        }))
        : [],
      notPromoted: leaving.map((s) => {
        const reason = (reasonOf.get(s.studentId) ?? '').trim();
        return reason ? { studentId: s.studentId, reason } : { studentId: s.studentId };
      }),
      ...(overWarning && { confirmOverWarning: true }),
    };
    try {
      const res = await promoteStudents(body);
      setResult(res);
      setOverWarning(null);
      setConfirming(false);
      const left = res.summary.notPromoted ?? 0;
      const grad = res.summary.graduating;
      const promotedText = grad !== undefined
        ? (res.summary.promoted ? `Đã xếp ${res.summary.promoted} học sinh ở lại lớp 12` : 'Không có học sinh nào ở lại lớp 12')
        : res.summary.promoted ? `Đã lên lớp cho ${res.summary.promoted} học sinh` : 'Không có học sinh nào được lên lớp';
      toast(`${promotedText}${left ? `, ghi nhận nghỉ học ${left} học sinh` : ''}${grad ? `, ${grad} học sinh ra trường khi năm học kết thúc` : ''}.`);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err.code === 'MSG_CLASS_OVER_WARNING') {
        setOverWarning(err); // the dialog stays open and asks again
        return;
      }
      setOverWarning(null);
      setConfirming(false);
      const text = promoteErrorText(err);
      if (err.code === 'MSG_PROMOTE_INCOMPLETE' && err.details?.studentIds?.length) {
        // The server found students without a decision (e.g. one joined the class meanwhile). Reloading the roster would
        // lose the choices made, so the students on screen are pointed at; one not on screen needs a page reload.
        const onScreen = err.details.studentIds.filter((id) => (roster ?? []).some((s) => s.studentId === id));
        if (onScreen.length === err.details.studentIds.length) showUndecided(onScreen);
        else setFormError(`${text} Tải lại trang để thấy đủ danh sách lớp.`);
      } else if (['MSG_SAME_SCHOOL_YEAR', 'MSG_INVALID_YEAR_ORDER', 'MSG_NOT_NEXT_SCHOOL_YEAR', 'MSG_SCHOOL_YEAR_ENDED'].includes(err.code)) {
        setErrors({ toYear: text });
      } else if (err.code === 'MSG_CLASS_NOT_FOUND' && err.details?.fromClassId) {
        setErrors({ fromClass: 'Không tìm thấy lớp này trong năm học nguồn.' });
      } else if (err.code === 'MSG_CLASS_NOT_FOUND' && err.details?.classIds) {
        const missing = new Set(err.details.classIds);
        const groupErrors = {};
        for (const g of groups) if (missing.has(g.target.classId)) groupErrors[g.key] = 'Không tìm thấy lớp này trong năm học đích.';
        setErrors({ groups: groupErrors });
      } else {
        setFormError(text);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // Back to step 1 with the same years, for the next class.
  function again() {
    setResult(null);
    setFromClass(null);
    setGroups([newGroup()]);
    setGroupOf(new Map());
    setDecisionOf(new Map());
    setReasonOf(new Map());
    setHighlighted(new Set());
    setErrors({});
    setRound((n) => n + 1);
    setRosterAttempt((n) => n + 1); // refresh who is in the destination year
    window.scrollTo({ top: 0 });
  }

  const ready = fromYear && fromClass && toYear && !sameYear;
  const currentYear = years?.find((y) => y.isCurrent);
  const nextYear = nextYearOf(years ?? [], fromYear);
  const destinationYears = nextYear ? [nextYear] : []; // only the year right after the source year

  return (
    <div className="transfer-student promote-students">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <span>EduConnect</span>/<span>Hồ sơ</span>/<Link to={backTo}>Học sinh</Link>/<span className="current">Lên lớp</span>
      </nav>
      <div className="page-header">
        <div>
          <span className="label-upper transfer-student-eyebrow">Hồ sơ học sinh</span>
          <h1 className="headline-xl">Chuyển lớp &amp; Lên lớp</h1>
          <p>Chuyển học sinh giữa các lớp trong năm học và lên lớp sang năm học mới.</p>
        </div>
        {currentYear && (
          <div className="transfer-student-metric">
            <span className="label-upper">Năm học hiện tại</span>
            <span className="title-sm mono">{yearLabel(currentYear.yearName)}</span>
          </div>
        )}
      </div>

      {tabs}

      <div className="transfer-student-grid promote-students-layout" role="tabpanel" aria-labelledby="transfer-student-tab-promote">
        <div className="promote-students-main">
          {/* Design banner: notebook margin rule and the ink stamp of the destination year. */}
          <div className="card card-outline promote-students-banner">
            <div>
              <span className="label-upper promote-students-banner-eyebrow">
                <Icon name="fact_check" size="sm" />
                Lên lớp năm học mới
              </span>
              <h2 className="title-md">
                {fromYear ? yearText(fromYear) : 'Năm học nguồn'} → {toYear ? yearText(toYear).toLowerCase() : 'năm học đích'}
              </h2>
              <p className="caption muted">
                Xếp học sinh của một lớp vào lớp của năm học mới. Mỗi lần làm một lớp; một lớp có thể chia thành nhiều lớp mới.
              </p>
            </div>
            {toYear && (
              <span className="stamp">
                <Icon name="verified" size="sm" />
                {`Niên khoá ${yearLabel(toYear.name)}`}
              </span>
            )}
          </div>

          <Rules />

          {result ? (
            <Result result={result} fromYear={fromYear} toYear={toYear} backTo={backTo} onAgain={again} />
          ) : (
            <form className="card card-outline transfer-student-form promote-students-form" onSubmit={askConfirm} noValidate>
              <fieldset disabled={busy} className="promote-students-fieldset">
                {/* Step 1 */}
                <section className="promote-students-step" aria-labelledby="promote-students-step1">
                  <h2 id="promote-students-step1" className="promote-students-step-title">
                    <span className="promote-students-step-no">1</span>
                    Chọn phạm vi
                  </h2>
                  {yearsError || classesError ? (
                    <div className="form-error" role="alert">
                      <Icon name="error" size="sm" />
                      <p>{yearsError || classesError}</p>
                      <button type="button" className="link-button" onClick={() => setYearsAttempt((n) => n + 1)}>
                        Thử lại
                      </button>
                    </div>
                  ) : null}
                  {years && years.length === 0 && (
                    <div className="notice amber" role="status">
                      <Icon name="info" size="sm" />
                      <p>Chưa có năm học nào. Cần tạo năm học trước khi lên lớp.</p>
                    </div>
                  )}
                  {years && years.length > 0 && noSourceYear && (
                    <div className="notice amber" role="status">
                      <Icon name="info" size="sm" />
                      <p>
                        Chưa có năm học kế tiếp. Tạo năm học mới ở mục{' '}
                        <Link to="/school-years">Năm học &amp; học kỳ</Link> trước khi lên lớp.
                      </p>
                    </div>
                  )}
                  <div className="promote-students-scope">
                    <YearSelect
                      id="promote-students-from-year"
                      label="Năm học nguồn"
                      years={sourceYears}
                      value={fromYear}
                      onChange={changeFromYear}
                      disabled={busy || !years}
                      error={errors.fromYear}
                      placeholder={years ? 'Chưa có năm học' : 'Đang tải năm học…'}
                      help="Năm học có năm học liền sau chưa kết thúc. Mặc định là năm học hiện tại."
                    />
                    <TargetClassPicker
                      key={`from-${fromYear?.id ?? '-'}`}
                      id="promote-students-from-class"
                      options={fromYear ? sourceClasses : []}
                      value={fromClass}
                      onChange={changeFromClass}
                      describe={describeSource}
                      disabled={busy || !fromYear}
                      error={errors.fromClass}
                      label="Lớp nguồn"
                      help="Lớp của năm học nguồn, kèm sĩ số hiện tại và số học sinh chưa quyết định."
                    />
                    <YearSelect
                      id="promote-students-to-year"
                      label="Năm học đích"
                      years={destinationYears}
                      value={toYear}
                      onChange={changeToYear}
                      disabled={busy || !years}
                      error={errors.toYear || (sameYear ? errorText({ code: 'MSG_SAME_SCHOOL_YEAR' }) : '')}
                      placeholder={years ? 'Chưa có năm học' : 'Đang tải năm học…'}
                      help="Năm học liền sau năm học nguồn, chưa kết thúc."
                    />
                  </div>
                </section>

                {/* Step 2 (steps 2–3 are hidden while no school year can be promoted from) */}
                <section className="promote-students-step" aria-labelledby="promote-students-step2" hidden={noSourceYear}>
                  <div className="promote-students-step-head">
                    <h2 id="promote-students-step2" className="promote-students-step-title">
                      <span className="promote-students-step-no">2</span>
                      Quyết định cho từng học sinh
                    </h2>
                    {roster && lastGrade && (
                      <span className="promote-students-count" aria-live="polite">
                        Ở lại lớp: <span className="mono strong">{chosen.length}</span> · {LEAVE_LABEL}:{' '}
                        <span className="mono strong">{leaving.length}</span> · Ra trường:{' '}
                        <span className="mono strong">{graduating.length}</span>
                      </span>
                    )}
                    {roster && !lastGrade && (
                      <span className={`promote-students-count${undecided.length ? ' is-missing' : ''}`} aria-live="polite">
                        Đã quyết định <span className="mono strong">{chosen.length + leaving.length}</span> / {decidable.length} học sinh
                        {' · '}
                        {LEAVE_LABEL}: <span className="mono strong">{leaving.length}</span>
                      </span>
                    )}
                  </div>
                  {!fromClass ? (
                    <p className="caption muted">Chọn lớp nguồn để xem danh sách học sinh.</p>
                  ) : rosterError ? (
                    <div className="form-error" role="alert">
                      <Icon name="error" size="sm" />
                      <p>{rosterError}</p>
                      <button type="button" className="link-button" onClick={() => setRosterAttempt((n) => n + 1)}>
                        Thử lại
                      </button>
                    </div>
                  ) : !roster ? (
                    <p className="caption muted" aria-busy="true">
                      Đang tải danh sách học sinh…
                    </p>
                  ) : roster.length === 0 ? (
                    <p className="caption muted">Lớp này chưa có học sinh nào trong năm học nguồn.</p>
                  ) : (
                    <>
                      <div className="promote-students-tools">
                        {!lastGrade && (
                          <button type="button" className="btn btn-secondary" onClick={() => decideAll(PROMOTE)} disabled={allPromoted}>
                            <Icon name="done_all" size="sm" />
                            Tất cả lên lớp / lưu ban
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => decideAll(null)}
                          disabled={chosen.length + leaving.length === 0}
                        >
                          <Icon name="remove_done" size="sm" />
                          Bỏ quyết định tất cả
                        </button>
                      </div>
                      {errors.students && (
                        <span className="field-error" role="alert">
                          {errors.students}
                        </span>
                      )}
                      {lastGrade && (
                        <div className="notice">
                          <Icon name="info" size="sm" />
                          <p>{GRADE_12_HINT}</p>
                        </div>
                      )}
                      <div className="promote-students-scroll">
                        <table className="table">
                          <thead>
                            <tr>
                              <th className="num">Mã HS</th>
                              <th className="sticky">Họ và tên</th>
                              <th className="promote-students-status-cell">Tình trạng</th>
                              <th className="promote-students-decision-cell">Quyết định</th>
                              <th>{groups.length > 1 ? 'Nhóm · lớp đích' : 'Lớp đích'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {roster.map((s) => {
                              const studying = s.enrollmentStatus === 'STUDYING';
                              const elsewhere = enrolledInTarget?.get(s.studentId);
                              const choice = decisionOf.get(s.studentId) ?? null;
                              const key = groupKeyOf(s.studentId);
                              const index = groups.findIndex((g) => g.key === key);
                              const radioName = `promote-students-decision-${s.studentId}`;
                              const rowClass = !studying ? 'is-locked'
                                : highlighted.has(s.studentId) ? 'is-undecided'
                                  : choice === PROMOTE ? 'is-ticked'
                                    : choice === LEAVE ? 'is-leaving' : undefined;
                              return (
                                <Fragment key={s.studentId}>
                                <tr id={`promote-students-row-${s.studentId}`} className={rowClass}>
                                  <td className="num mono caption">{s.studentCode}</td>
                                  <td className="sticky">
                                    <div className="promote-students-name">
                                      <Avatar src={s.avatarUrl} name={s.fullName} size={24} square />
                                      <span>{s.fullName}</span>
                                    </div>
                                  </td>
                                  <td className="promote-students-status-cell">
                                    {!studying ? (
                                      <span className="promote-students-status">
                                        <span className="pill">{ENROLLMENT_LABELS[s.enrollmentStatus] ?? s.enrollmentStatus}</span>
                                        <span className="caption muted">Không lên lớp được</span>
                                      </span>
                                    ) : elsewhere ? (
                                      <span className="promote-students-status">
                                        <span className="pill amber">Đã có lớp {elsewhere}</span>
                                        <span className="caption muted">ở năm học đích, không cần quyết định</span>
                                      </span>
                                    ) : (
                                      // 27/11/2026 (business-rules §4): a source year already ended reads "Đã hoàn thành"
                                      <span className={`pill${enrollmentLabel(s.enrollmentStatus, s.yearState).green ? ' green' : ''}`}>
                                        {enrollmentLabel(s.enrollmentStatus, s.yearState).label}
                                      </span>
                                    )}
                                  </td>
                                  <td className="promote-students-decision-cell">
                                    {studying && !elsewhere ? (
                                      <div className="promote-students-decision" role="radiogroup" aria-label={`Quyết định cho ${s.fullName}`}>
                                        <label className={choice === PROMOTE ? 'active' : undefined}>
                                          <input
                                            type="radio"
                                            name={radioName}
                                            checked={choice === PROMOTE}
                                            onChange={() => decide(s.studentId, PROMOTE)}
                                          />
                                          {lastGrade ? 'Ở lại lớp 12' : 'Lên lớp / Lưu ban'}
                                        </label>
                                        <label className={choice === LEAVE ? 'active leave' : undefined}>
                                          <input
                                            type="radio"
                                            name={radioName}
                                            checked={choice === LEAVE}
                                            onChange={() => decide(s.studentId, LEAVE)}
                                          />
                                          {LEAVE_LABEL}
                                        </label>
                                      </div>
                                    ) : (
                                      <span className="caption muted">—</span>
                                    )}
                                    {/* 07/12/2026: the reason sits under the two choices, in the same cell (no extra width). */}
                                    {choice === LEAVE && (
                                      <input
                                        type="text"
                                        className="input promote-students-reason"
                                        value={reasonOf.get(s.studentId) ?? ''}
                                        onChange={(e) => setReason(s.studentId, e.target.value)}
                                        maxLength={MAX_REASON_LENGTH}
                                        placeholder="Lý do (không bắt buộc)"
                                        aria-label={`Lý do nghỉ học của ${s.fullName}`}
                                        aria-describedby={`promote-students-leave-${s.studentId}`}
                                      />
                                    )}
                                  </td>
                                  <td>
                                    {choice === LEAVE ? (
                                      <span className="caption muted">—</span>
                                    ) : choice !== PROMOTE ? (
                                      <span className="caption muted">
                                        {studying && !elsewhere ? (lastGrade ? 'Ra trường' : 'Chưa quyết định') : '—'}
                                      </span>
                                    ) : groups.length > 1 ? (
                                      <select
                                        className="input promote-students-group-select"
                                        value={key}
                                        onChange={(e) => setGroupOf((m) => new Map(m).set(s.studentId, Number(e.target.value)))}
                                        aria-label={`Nhóm của ${s.fullName}`}
                                      >
                                        {groups.map((g, i) => (
                                          <option key={g.key} value={g.key}>
                                            Nhóm {i + 1}
                                            {g.target ? ` · ${classText(g.target)}` : ''}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <span className="caption promote-students-target">{classText(groups[index]?.target) || 'Chưa chọn lớp'}</span>
                                    )}
                                  </td>
                                </tr>
                                {/* 07/12/2026: under the reason field, the whole width of the table (it scrolls sideways). */}
                                {choice === LEAVE && (
                                  <tr className="is-leaving promote-students-leave-row">
                                    <td colSpan={5}>
                                      <p id={`promote-students-leave-${s.studentId}`} className="caption muted">
                                        {leavingNotice(fromClass.className, s.yearState === 'ENDED')}
                                      </p>
                                    </td>
                                  </tr>
                                )}
                                </Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <p className="caption muted">
                        Lên lớp hay lưu ban do lớp đích của nhóm quyết định (khối kế tiếp hay cùng khối). Nghỉ học được ghi
                        nhận ngay khi xác nhận: học sinh rời các nhóm của lớp, điểm và điểm danh được giữ nguyên. Học sinh đã nghỉ học hoặc
                        đã chuyển khỏi lớp không lên lớp được; học sinh đã chuyển sang lớp khác trong năm được lên lớp từ lớp
                        đang học.
                      </p>
                    </>
                  )}
                </section>

                {/* Step 3 */}
                <section className="promote-students-step" aria-labelledby="promote-students-step3" hidden={noSourceYear}>
                  <div className="promote-students-step-head">
                    <h2 id="promote-students-step3" className="promote-students-step-title">
                      <span className="promote-students-step-no">3</span>
                      Gán lớp đích
                    </h2>
                  </div>
                  <p className="caption muted">
                    Mỗi nhóm vào một lớp của năm học đích. Để tách lớp, thêm nhóm rồi chọn nhóm cho từng học sinh ở bảng trên.
                    Lớp đích chỉ gồm lớp của khối kế tiếp (lên lớp) và cùng khối (ở lại lớp).
                  </p>
                  {missingGrades.map((t) => (
                    <div key={t.grade} className="notice amber" role="status">
                      <Icon name="info" size="sm" />
                      <p>
                        Năm học {yearLabel(toYear?.name)} chưa có lớp khối {t.grade}. Tạo lớp ở mục{' '}
                        <Link to="/classes">Lớp &amp; nhóm</Link> trước.
                      </p>
                    </div>
                  ))}
                  {!toYear || !fromClass ? (
                    // Without a destination year step 1 already says why (no year to promote from).
                    toYear && (
                      <div className="notice">
                        <Icon name="info" size="sm" />
                        <p>Chọn lớp nguồn ở bước 1 để chọn lớp đích.</p>
                      </div>
                    )
                  ) : targetGrades && missingGrades.length === targetGrades.length ? null : (
                    <div className="promote-students-groups">
                      {groups.map((g, i) => (
                        <div key={g.key} className="promote-students-group">
                          <div className="promote-students-group-head">
                            <span className="strong">Nhóm {i + 1}</span>
                            <span className="chip mono">{countOf(g.key)} học sinh</span>
                            {groups.length > 1 && (
                              <button
                                type="button"
                                className="btn btn-tertiary promote-students-remove"
                                onClick={() => removeGroup(g.key)}
                                aria-label={`Xoá nhóm ${i + 1}`}
                              >
                                <Icon name="close" size="sm" />
                                Xoá nhóm
                              </button>
                            )}
                          </div>
                          <TargetClassPicker
                            key={`${g.key}-${toYear.id}`}
                            id={`promote-students-group-${g.key}`}
                            options={targetGrades ? targetClasses : null}
                            gradeGroups={targetGrades ?? undefined}
                            value={g.target}
                            onChange={(value) => setTarget(g.key, value)}
                            disabled={busy || sameYear}
                            error={errors.groups?.[g.key]}
                            label="Lớp đích"
                            help={`Lớp của năm học ${yearLabel(toYear.name)}, kèm sĩ số hiện tại.`}
                          />
                          {targetGrades?.length === 1 && (
                            <p className="caption muted promote-students-grade-note">
                              Học sinh khối {fromGrade} chỉ có thể ở lại lớp.
                            </p>
                          )}
                        </div>
                      ))}
                      <button type="button" className="btn btn-secondary promote-students-add" onClick={addGroup}>
                        <Icon name="add" size="sm" />
                        Thêm nhóm
                      </button>
                    </div>
                  )}
                </section>

                {formError && (
                  <div className="form-error" role="alert">
                    <Icon name="error" size="sm" />
                    <p>{formError}</p>
                  </div>
                )}

                <div className="transfer-student-footer">
                  <span className="caption muted">
                    Người thực hiện: {user?.fullName} ({ROLE_LABELS[activeRole] ?? activeRole})
                  </span>
                  <div className="transfer-student-buttons">
                    <Link to={backTo} className="btn btn-secondary">
                      Huỷ
                    </Link>
                    <button type="submit" className="btn btn-primary" disabled={busy || noSourceYear || nothingChosen12}>
                      <Icon name="upgrade" size="sm" />
                      Lên lớp
                    </button>
                  </div>
                </div>
                {nothingChosen12 && (
                  <p className="caption muted promote-students-nothing" role="status">
                    {NOTHING_CHOSEN_12}
                  </p>
                )}
              </fieldset>
            </form>
          )}
        </div>
      </div>

      {ready && (
        <ConfirmDialog
          open={confirming}
          fromYear={fromYear}
          toYear={toYear}
          fromClass={fromClass}
          groups={groups.map((g) => ({ ...g, count: countOf(g.key) }))}
          count={chosen.length}
          leaving={leaving.map((s) => s.fullName)}
          lastGrade={lastGrade}
          graduating={graduating.length}
          sourceEnded={(roster ?? []).some((s) => s.yearState === 'ENDED')}
          busy={busy}
          overWarning={overWarning}
          onCancel={() => {
            setOverWarning(null);
            setConfirming(false);
          }}
          onConfirm={confirm}
        />
      )}
    </div>
  );
}
