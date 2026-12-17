import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { dropStudent, getStudent, restoreStudent } from '../../api/students.js';
import Avatar from '../../components/Avatar.jsx';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText, GENDER_LABELS, RELATIONSHIP_LABELS } from '../../messages.js';
import { formatDate } from '../../utils/format.js';
import { clearHandedOverDetail, peekHandedOverDetail } from './detailHandoff.js';
import { ENROLLMENT_LABELS, GRADUATED_LABEL, enrollmentView, leavingNotice } from './enrollmentView.js';
import './StudentDetailPage.css';
import SchoolAccountCard from '../admin/SchoolAccountCard.jsx';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

// "Quá trình học" labels and times (27/11/2026, business-rules §4): enrollmentView.js.
const MAX_PARENTS = 2; // business-rules §3
const GENERIC_ERROR = 'Không tải được thông tin học sinh. Vui lòng thử lại.';
const EMPTY_VALUE = 'Chưa cập nhật';

// "2026-10-27 05:57:01+07" (Vietnam time from the API) -> "05:57, 27/10/2026"
function formatDateTime(value) {
  if (!value) return '';
  return `${String(value).slice(11, 16)}, ${formatDate(value)}`;
}

// Age in whole years from a "YYYY-MM-DD" date of birth, on the viewer's calendar date.
function ageOf(dob) {
  const [y, m, d] = String(dob).split('-').map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  const month = now.getMonth() + 1;
  return now.getFullYear() - y - (month < m || (month === m && now.getDate() < d) ? 1 : 0);
}

// "2026-2027" -> "2026 – 2027"
const yearLabel = (name) => String(name ?? '').replace('-', ' – ');

// Same rule as the Student List: codes missing from messages.js get a general message instead of the English
// server text. MSG_INVALID_PARAM and MSG_STUDENT_NOT_FOUND are waiting for approval (handled below as "not found").
function loadErrorText(err) {
  const generic = errorText({ code: 'SERVER_ERROR' });
  const text = errorText({ code: err.code, details: err.details });
  if (text === generic && err.code !== 'SERVER_ERROR') {
    console.warn(`[StudentDetail] No Vietnamese message for error code ${err.code}:`, err.message);
    return GENERIC_ERROR;
  }
  return text;
}

function Field({ label, readOnly, wide, children }) {
  const empty = children === null || children === undefined || children === '';
  return (
    <div className={wide ? 'wide' : undefined}>
      <dt>
        <span>{label}</span>
        {readOnly && <span className="student-detail-readonly">(Chỉ đọc)</span>}
      </dt>
      <dd className={`${readOnly ? 'is-readonly' : ''}${empty ? ' empty' : ''}`.trim() || undefined}>
        {empty ? EMPTY_VALUE : children}
      </dd>
    </div>
  );
}

function CopyButton({ value, label }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast('Đã sao chép mã học sinh.');
    } catch {
      toast('Không sao chép được. Vui lòng chọn và sao chép thủ công.', { type: 'error' });
    }
  }
  return (
    <button type="button" className="btn btn-icon" onClick={copy} aria-label={label} title="Sao chép">
      <Icon name="content_copy" size="sm" />
    </button>
  );
}

// Manual lock (users.status = LOCKED) and the automatic temporary sign-in lock (locked_until) are different things
// (business-rules §3) and get different rows.
function AccountState({ student }) {
  const rows = [];
  if (student.accountStatus === 'LOCKED') {
    rows.push({
      key: 'locked',
      tone: 'red',
      icon: 'lock',
      title: 'Tài khoản đã bị khoá',
      text: 'Học sinh không đăng nhập được cho đến khi tài khoản được mở khoá.',
    });
  }
  if (student.lockedUntil) {
    rows.push({
      key: 'temp',
      tone: 'amber',
      icon: 'timer',
      title: 'Đang tạm khoá đăng nhập',
      text: `Do nhập sai mật khẩu nhiều lần. Tự động mở lúc ${formatDateTime(student.lockedUntil)}.`,
    });
  }
  if (student.mustChangePassword) {
    rows.push({
      key: 'password',
      tone: 'neutral',
      icon: 'password',
      title: 'Chưa đổi mật khẩu lần đầu',
      text: 'Học sinh sẽ phải đổi mật khẩu tạm thời ở lần đăng nhập tiếp theo.',
    });
  }
  if (!rows.length) {
    rows.push({
      key: 'ok',
      tone: 'green',
      icon: 'verified_user',
      title: 'Bình thường',
      text: 'Tài khoản đang hoạt động, không bị khoá.',
    });
  }
  return (
    <ul className="student-detail-security">
      {rows.map((r) => (
        <li key={r.key} className={r.tone}>
          <Icon name={r.icon} />
          <div>
            <p className="strong">{r.title}</p>
            <p className="caption muted">{r.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AccountPills({ student }) {
  const locked = student.accountStatus === 'LOCKED';
  return (
    <>
      <span className={`pill${locked ? '' : ' green'}`}>{locked ? 'Đã khoá' : 'Hoạt động'}</span>
      {student.lockedUntil && <span className="pill amber">Tạm khoá đăng nhập</span>}
      {student.mustChangePassword && <span className="chip">Chưa đổi mật khẩu lần đầu</span>}
    </>
  );
}

const MAX_REASON_LENGTH = 255; // UC-140: the server's limit of the leaving reason
const LEAVE_ERROR = 'Không ghi nhận được. Vui lòng thử lại.';

// UC-140 Record / Undo Student Leaving (30/11/2026), in a dialog of this screen (no new screen). mode: 'drop' | 'restore';
// enrollment: the history row concerned. Renders only while asking: opens when mounted, closes when unmounted.
function LeaveDialog({ mode, enrollment, studentId, studentName, onCancel, onDone }) {
  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const drop = mode === 'drop';
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.open && dialog.close();
  }, []);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (drop) await dropStudent(studentId, { schoolYearId: enrollment.schoolYearId, reason: reason.trim() });
      else await restoreStudent(studentId, enrollment.enrollmentId);
      onDone(drop ? `Đã ghi nhận ${studentName} nghỉ học.` : `Đã huỷ ghi nhận nghỉ học của ${studentName}.`);
    } catch (err) {
      const text = errorText({ code: err.code, details: err.details });
      setError(text === errorText({ code: 'SERVER_ERROR' }) && err.code !== 'NETWORK_ERROR' ? LEAVE_ERROR : text);
      setBusy(false);
    }
  }

  const place = `lớp ${enrollment.className}, năm học ${yearLabel(enrollment.schoolYearName)}`;
  return (
    <dialog
      ref={ref}
      className="sf-dialog student-detail-leave-dialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className="sf-dialog-head">
        <Icon name={drop ? 'person_off' : 'undo'} />
        <h2 id={titleId} className="title-sm">
          {drop ? 'Ghi nhận nghỉ học' : 'Huỷ ghi nhận nghỉ học'}
        </h2>
      </div>
      <div id={descId}>
        {drop ? (
          <>
            <p>
              Ghi nhận <span className="strong">{studentName}</span> nghỉ học ở {place}.
            </p>
            <ul className="caption student-detail-leave-effects">
              <li>Học sinh rời các nhóm của lớp, kể cả nhóm nhỏ.</li>
              <li>Phụ huynh rời nhóm chung và nhóm phụ huynh của lớp, trừ khi còn con khác học ở lớp này.</li>
              <li>Điểm và điểm danh được giữ nguyên.</li>
              <li>Có thể huỷ ghi nhận sau ở trang này.</li>
            </ul>
          </>
        ) : (
          <>
            <p>
              <span className="strong">{studentName}</span> trở lại học ở {place}.
            </p>
            <div className="notice">
              <Icon name="info" size="sm" />
              <p>
                Học sinh và phụ huynh trở lại các nhóm của lớp và xem lại được lịch sử nhóm. Nhóm nhỏ đã rời không được khôi
                phục.
              </p>
            </div>
          </>
        )}
        {drop && (
          <div className="field student-detail-leave-reason">
            <label className="field-label" htmlFor={reasonId}>
              <span>Lý do (không bắt buộc)</span>
            </label>
            <textarea
              id={reasonId}
              className="input"
              rows={2}
              value={reason}
              maxLength={MAX_REASON_LENGTH}
              onChange={(e) => setReason(e.target.value)}
              disabled={busy}
            />
            <span className="field-help">
              Tối đa {MAX_REASON_LENGTH} ký tự. Lý do chỉ được lưu trong nhật ký hệ thống.
            </span>
          </div>
        )}
        {drop && (
          <div className="notice">
            <Icon name="schedule" size="sm" />
            <p>{leavingNotice(enrollment.className, enrollment.yearState === 'ENDED')}</p>
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            <Icon name="error" size="sm" />
            <p>{error}</p>
          </div>
        )}
      </div>
      <div className="sf-dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy} autoFocus>
          Quay lại
        </button>
        <button type="button" className="btn btn-primary" onClick={confirm} disabled={busy}>
          <Icon name={busy ? 'progress_activity' : drop ? 'person_off' : 'undo'} size="sm" className={busy ? 'sf-spin' : undefined} />
          {busy ? 'Đang lưu…' : drop ? 'Ghi nhận nghỉ học' : 'Huỷ ghi nhận'}
        </button>
      </div>
    </dialog>
  );
}

// Which history rows offer a UC-140 action. "Ghi nhận nghỉ học": a STUDYING row of the latest school year the student
// has a class in – an older STUDYING row is the history kept by a promotion (business-rules §4), not a class the student
// still has to leave. ASSUMPTION (UI only; the server accepts any STUDYING row of a year). "Huỷ ghi nhận": every
// DROPPED row; the server refuses it while the student studies in another class of that year (MSG_ALREADY_STUDYING).
// 07/12/2026: no "Ghi nhận nghỉ học" on the grade-12 row of a graduated student (graduated, from the API); the server
// refuses it too (MSG_STUDENT_GRADUATED).
function leaveActionOf(e, history) {
  if (e.status === 'DROPPED') return 'restore';
  if (e.status !== 'STUDYING' || e.graduated) return null;
  return history.some((other) => other.schoolYearStart > e.schoolYearStart) ? null : 'drop';
}

// Class history, newest first. A transfer leaves a TRANSFERRED row next to the new one (business-rules §4), so one
// school year can have several entries; they are not merged. onLeaveAction(mode, enrollment): UC-140 buttons.
function ClassTimeline({ current, history, onLeaveAction }) {
  const graduation = history.find((e) => e.graduated); // 07/12/2026, from the API
  return (
    <section className="card card-outline student-detail-timeline">
      <h2 className="card-title title-sm">
        <Icon name="history_edu" />
        Quá trình học
        <span className="aside caption">THPT</span>
      </h2>
      {!current && graduation && (
        <div className="notice">
          <Icon name="school" />
          <p>
            Học sinh đã ra trường sau năm học {yearLabel(graduation.schoolYearName)} (lớp {graduation.className}).
          </p>
        </div>
      )}
      {!current && !graduation && (
        <div className="notice">
          <Icon name="info" />
          <p>Học sinh chưa được xếp lớp trong năm học này.</p>
        </div>
      )}
      {history.length > 0 && (
        <ol>
          {history.map((e) => {
            const isCurrent = current?.enrollmentId === e.enrollmentId;
            const view = enrollmentView(e, isCurrent);
            return (
              <li key={e.enrollmentId} className={isCurrent ? 'current' : undefined}>
                <div className="student-detail-timeline-head">
                  <span className="strong">{yearLabel(e.schoolYearName)}</span>
                  <span className={`pill${view.green ? ' green' : ''}`}>{view.label}</span>
                </div>
                <dl className="caption">
                  <div>
                    <dt>Lớp:</dt>
                    <dd>
                      {e.className} · Khối {e.gradeLevelName}
                    </dd>
                  </div>
                  {isCurrent && (
                    <div>
                      <dt>GVCN:</dt>
                      <dd className={current.homeroomTeacherName ? undefined : 'muted'}>
                        {current.homeroomTeacherName ?? 'Chưa phân công'}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Tổ hợp / Ban:</dt>
                    <dd>{e.trackName}</dd>
                  </div>
                  {isCurrent && current.nickname && (
                    <div>
                      <dt>Biệt danh trong lớp:</dt>
                      <dd>{current.nickname}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Thời gian:</dt>
                    {/* enrollmentView: "– nay" only for the current enrollment of the current year; a promotion
                        leaves the old row without left_at, so its end is the last day of its year once it ended. */}
                    <dd className="mono">{view.time}</dd>
                  </div>
                  {view.note && (
                    <div>
                      <dd className="muted">{view.note}</dd>
                    </div>
                  )}
                </dl>
                {leaveActionOf(e, history) === 'drop' && (
                  <button type="button" className="btn btn-tertiary student-detail-leave-btn" onClick={() => onLeaveAction('drop', e)}>
                    <Icon name="person_off" size="sm" />
                    Ghi nhận nghỉ học
                  </button>
                )}
                {leaveActionOf(e, history) === 'restore' && (
                  <button type="button" className="btn btn-tertiary student-detail-leave-btn" onClick={() => onLeaveAction('restore', e)}>
                    <Icon name="undo" size="sm" />
                    Huỷ ghi nhận
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// The link details are on SCR-12 (UC-12, "Xem phụ huynh" in the header). Link / unlink is UC-13 (SCR-13): while a
// place is free (MAX_PARENTS, business-rules §3) the card leads there. linkState makes SCR-13 come back here.
function ParentsCard({ parents, studentId, linkState }) {
  const editPath = `/students/${studentId}/parents/edit`;
  return (
    <section className="card card-outline student-detail-parents">
      <h2 className="card-title title-sm">
        <Icon name="contact_phone" />
        Phụ huynh liên kết
        <span className="aside caption muted mono">
          {parents.length}/{MAX_PARENTS}
        </span>
      </h2>
      {parents.length === 0 ? (
        <div className="student-detail-parents-empty">
          <p className="muted">Chưa liên kết phụ huynh.</p>
          <Link to={editPath} state={linkState} className="btn btn-secondary">
            <Icon name="link" size="sm" />
            Liên kết phụ huynh
          </Link>
        </div>
      ) : (
        <div className="student-detail-parent-list">
          {parents.map((p) => (
            <article key={p.parentId} className="student-detail-parent">
              <header>
                <Avatar src={p.avatarUrl} name={p.fullName} size={32} />
                <div>
                  <p className="strong">{p.fullName}</p>
                  <p className="caption muted">{RELATIONSHIP_LABELS[p.relationshipType] ?? p.relationshipType}</p>
                </div>
                {p.accountStatus === 'LOCKED' && <span className="pill">Đã khoá</span>}
              </header>
              <ul className="caption">
                <li>
                  <Icon name="call" size="sm" />
                  <span className={p.phone ? 'mono' : 'empty'}>{p.phone || EMPTY_VALUE}</span>
                </li>
                <li>
                  <Icon name="mail" size="sm" />
                  <span className={p.email ? undefined : 'empty'}>{p.email || EMPTY_VALUE}</span>
                </li>
                {p.occupation && (
                  <li>
                    <Icon name="work" size="sm" />
                    <span>{p.occupation}</span>
                  </li>
                )}
                {p.address && (
                  <li>
                    <Icon name="pin_drop" size="sm" />
                    <span>{p.address}</span>
                  </li>
                )}
              </ul>
            </article>
          ))}
          {parents.length < MAX_PARENTS ? (
            <Link to={editPath} state={linkState} className="btn btn-secondary student-detail-parents-more">
              <Icon name="person_add" size="sm" />
              Liên kết thêm phụ huynh
            </Link>
          ) : (
            <p className="caption muted">Đã đủ {MAX_PARENTS} phụ huynh.</p>
          )}
        </div>
      )}
    </section>
  );
}

function Breadcrumb({ backTo, current }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      <span>EduConnect</span>/<span>Hồ sơ</span>/<Link to={backTo}>Học sinh</Link>
      {current && (
        <>
          /<span className="current mono">{current}</span>
        </>
      )}
    </nav>
  );
}

function Skeleton({ backTo }) {
  return (
    <div className="student-detail" aria-busy="true">
      <Breadcrumb backTo={backTo} />
      <div className="page-header">
        <div>
          <h1 className="headline-xl">Chi tiết học sinh</h1>
          <p>Đang tải thông tin học sinh…</p>
        </div>
      </div>
      <div className="card card-outline student-detail-identity student-detail-skeleton" aria-hidden="true">
        <span className="block avatar-block" />
        <span className="block" />
      </div>
      <div className="student-detail-grid" aria-hidden="true">
        <div className="card card-outline student-detail-skeleton tall">
          <span className="block" />
          <span className="block" />
          <span className="block" />
        </div>
        <div className="card card-outline student-detail-skeleton tall">
          <span className="block" />
          <span className="block" />
        </div>
      </div>
    </div>
  );
}

function NotFound({ backTo }) {
  return (
    <div className="student-detail">
      <Breadcrumb backTo={backTo} />
      <section className="card card-outline student-detail-missing">
        <Icon name="person_search" />
        <h1 className="title-md">Không tìm thấy học sinh</h1>
        <p className="muted">Học sinh này không tồn tại hoặc đường dẫn không đúng.</p>
        <Link to={backTo} className="btn btn-primary">
          <Icon name="arrow_back" size="sm" />
          Quay lại danh sách
        </Link>
      </section>
    </div>
  );
}

// SCR-08 Student Detail (UC-08 View Student Detail), School Manager only. UC-140 (30/11/2026) adds two dialogs under
// the class history: "Ghi nhận nghỉ học" / "Huỷ ghi nhận". Otherwise read only: updating is UC-09 (SCR-09,
// UpdateStudentPage),
// parents UC-12 / UC-13 (SCR-12 / SCR-13), reset password and lock / unlock FE-13 (UC-100 / UC-101).
export default function StudentDetailPage() {
  const { studentId } = useParams();
  const location = useLocation();
  // The list passes its query string, so going back keeps the filters and page (the list keeps them in the URL).
  const backTo = `/students${location.state?.listSearch ?? ''}`;
  // ASSUMPTION: an id that is not a positive integer is shown as "not found" without calling the API.
  const validId = /^[1-9]\d*$/.test(studentId ?? '');

  // Coming back from UC-09: the edit page hands over the saved data, shown without a new request.
  const [handedOver] = useState(() => peekHandedOverDetail(Number(studentId)));
  const initialData = useRef(handedOver);
  const [data, setData] = useState(handedOver);
  const [loading, setLoading] = useState(validId && !handedOver);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [leaveAction, setLeaveAction] = useState(null); // UC-140 dialog: { mode, enrollment }
  const toast = useToast();

  useEffect(() => clearHandedOverDetail(), []);

  // Live refresh (17/12/2026): a change elsewhere reloads quietly (no skeleton, a failed reload keeps the page).
  const live = useLiveVersion([...LIVE.STUDENTS, ...LIVE.CLASSES, 'attendances', 'grades']);
  const liveSeen = useRef(live);
  useEffect(() => {
    if (!validId) return undefined;
    if (attempt === 0 && live === 0 && initialData.current?.student.studentId === Number(studentId)) return undefined;
    const quiet = liveSeen.current !== live;
    liveSeen.current = live;
    const controller = new AbortController();
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    getStudent(studentId, { signal: controller.signal })
      .then((result) => setData(result))
      .catch((err) => {
        if (controller.signal.aborted || quiet) return;
        setData(null);
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [studentId, validId, attempt, live]);

  if (!validId) return <NotFound backTo={backTo} />;
  if (error && (error.status === 404 || error.code === 'MSG_STUDENT_NOT_FOUND' || error.code === 'MSG_INVALID_PARAM')) {
    return <NotFound backTo={backTo} />;
  }
  if (error) {
    return (
      <div className="student-detail">
        <Breadcrumb backTo={backTo} />
        <div className="form-error" role="alert">
          <Icon name="error" size="sm" />
          <p>{loadErrorText(error)}</p>
        </div>
        <div className="actions-row student-detail-retry">
          <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
            <Icon name="refresh" size="sm" />
            Thử lại
          </button>
          <Link to={backTo} className="btn btn-tertiary">
            Quay lại danh sách
          </Link>
        </div>
      </div>
    );
  }
  if (loading || !data) return <Skeleton backTo={backTo} />;

  const { student, currentEnrollment: current, enrollmentHistory, parents } = data;
  const age = student.dob ? ageOf(student.dob) : null;

  return (
    <div className="student-detail">
      <Breadcrumb backTo={backTo} current={student.studentCode} />
      <div className="page-header">
        <div>
          <h1 className="headline-xl">Chi tiết học sinh</h1>
          <p>Hồ sơ học vụ &amp; tài khoản học sinh {student.fullName}</p>
        </div>
        <div className="actions-row">
          {/* UC-09 Update Student (SCR-09). The loaded data goes along so the form needs no second request, and
              fromDetail tells the form that this page is the history entry behind it. */}
          <Link
            to={`/students/${student.studentId}/edit`}
            state={{ detail: data, fromDetail: true, listSearch: location.state?.listSearch }}
            className="btn btn-secondary"
          >
            <Icon name="edit" size="sm" />
            Sửa thông tin
          </Link>
          {/* UC-10 Transfer Student (SCR-11). Only offered while the student studies in a class this year: the
              server refuses anyone else (MSG_NO_ACTIVE_ENROLLMENT); the page itself explains it when opened directly. */}
          {current?.status === 'STUDYING' && (
            <Link
              to={`/students/${student.studentId}/transfer`}
              state={{ fromDetail: true, listSearch: location.state?.listSearch }}
              className="btn btn-secondary"
            >
              <Icon name="swap_horiz" size="sm" />
              Chuyển lớp
            </Link>
          )}
          {/* UC-12 View Student's Parents (SCR-12). fromDetail: going back from there returns here. */}
          <Link
            to={`/students/${student.studentId}/parents`}
            state={{ fromDetail: true, listSearch: location.state?.listSearch }}
            className="btn btn-secondary"
          >
            <Icon name="family_restroom" size="sm" />
            Xem phụ huynh
          </Link>
        </div>
      </div>

      <section className="card card-outline student-detail-identity" aria-label="Thông tin nhận diện">
        <Avatar src={student.avatarUrl} name={student.fullName} size={64} />
        <div>
          <div className="student-detail-identity-name">
            <h2 className="title-md">{student.fullName}</h2>
            {current ? (
              <span className="chip ink">{current.className}</span>
            ) : enrollmentHistory.some((e) => e.graduated) ? (
              <span className="chip">{GRADUATED_LABEL}</span>
            ) : (
              <span className="chip">Chưa xếp lớp</span>
            )}
            {current?.status === 'DROPPED' && <span className="pill">{ENROLLMENT_LABELS.DROPPED}</span>}
            <AccountPills student={student} />
          </div>
          <ul className="student-detail-meta caption">
            <li>
              <Icon name="fingerprint" size="sm" />
              <span className="mono">{student.studentCode}</span>
            </li>
            <li>
              <Icon name="alternate_email" size="sm" />
              <span className="mono">{student.username}</span>
            </li>
            {current && (
              <li>
                <Icon name="school" size="sm" />
                <span>Năm học {yearLabel(current.schoolYearName)}</span>
              </li>
            )}
          </ul>
        </div>
      </section>

      <div className="student-detail-grid">
        <section className="card card-outline student-detail-info">
          <h2 className="card-title title-sm">
            <Icon name="badge" />
            Thông tin cá nhân &amp; học tịch
          </h2>
          <dl className="dl student-detail-fields">
            <Field label="Mã định danh học sinh">
              <span className="student-detail-code">
                <span className="mono">{student.studentCode}</span>
                <CopyButton value={student.studentCode} label="Sao chép mã học sinh" />
              </span>
            </Field>
            <Field label="Họ và tên học sinh">
              <span className="strong">{student.fullName}</span>
            </Field>
            <Field label="Ngày sinh">
              {student.dob && (
                <span className="mono">
                  {formatDate(student.dob)}
                  {age !== null && ` (${age} tuổi)`}
                </span>
              )}
            </Field>
            <Field label="Giới tính">{student.gender && (GENDER_LABELS[student.gender] ?? student.gender)}</Field>
            {/* Only System Admin changes the username, email and phone (business-rules §3, UC-99). */}
            <Field label="Tên đăng nhập hệ thống" readOnly>
              {student.username && <span className="mono">{student.username}</span>}
            </Field>
            <Field label="Email" readOnly>
              {student.email}
            </Field>
            <Field label="Số điện thoại" readOnly>
              {student.phone && <span className="mono">{student.phone}</span>}
            </Field>
            <Field label="Ngày tạo tài khoản">
              {student.createdAt && <span className="mono">{formatDate(student.createdAt)}</span>}
            </Field>
            {/* School Manager edits the address in UC-09 (business-rules §4 "Students"). */}
            <Field label="Địa chỉ" wide>
              {student.address}
            </Field>
            <div className="wide student-detail-security-wrap">
              <dt>Trạng thái bảo mật tài khoản</dt>
              <dd>
                <AccountState student={student} />
              </dd>
            </div>
          </dl>
        </section>

        <div className="student-detail-side">
          <ClassTimeline
            current={current}
            history={enrollmentHistory}
            onLeaveAction={(mode, enrollment) => setLeaveAction({ mode, enrollment })}
          />
          <ParentsCard
            parents={parents}
            studentId={studentId}
            // ASSUMPTION: fromParents tells SCR-13 that the page behind it is the one to return to: its leave()
            // goes back one step (navigate(-1)), here to this page, which then reloads the parents.
            linkState={{ fromParents: true, listSearch: location.state?.listSearch }}
          />
          {/* FE-13: email / phone, password reset, lock (School Manager, 23/11/2026) */}
          <SchoolAccountCard userId={student.userId} username={student.username} />
        </div>
      </div>
      {leaveAction && (
        <LeaveDialog
          mode={leaveAction.mode}
          enrollment={leaveAction.enrollment}
          studentId={student.studentId}
          studentName={student.fullName}
          onCancel={() => setLeaveAction(null)}
          onDone={(text) => {
            setLeaveAction(null);
            toast(text);
            setAttempt((n) => n + 1); // reload: the class history and the current class changed
          }}
        />
      )}
    </div>
  );
}
