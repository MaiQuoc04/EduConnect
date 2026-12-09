import { useCallback, useEffect, useState } from 'react';
import { getLessonEmails } from '../../api/attendance.js';
import Icon from '../../components/Icon.jsx';
import { ATTENDANCE_EMAIL_ERRORS, errorText, RELATIONSHIP_LABELS } from '../../messages.js';
import Dialog from '../admin/Dialog.jsx';
import { fmtDateTime } from './attendanceShared.jsx';

// UC-141 Email Attendance to Family (business rules §12): the emails sent for one period, newest first, each recipient
// with its result, so the sender knows whom to reach another way. One student (enrollmentId) or the whole period.
// refreshKey changes when the server says a send has finished (socket "attendance:email"): the list is read again.

const RESULT = {
  SENT: { label: 'Đã gửi', tone: 'green' },
  PENDING: { label: 'Đang gửi', tone: 'blue' },
  FAILED: { label: 'Gửi lỗi', tone: 'red' },
  NO_EMAIL: { label: 'Chưa có email', tone: 'amber' },
};

const whoOf = (r) => (r.kind === 'STUDENT' ? 'Học sinh' : `Phụ huynh${r.relationshipType ? ` (${RELATIONSHIP_LABELS[r.relationshipType] ?? r.relationshipType})` : ''}`);

export default function AttendanceEmailDialog({ lessonId, enrollmentId, studentName, refreshKey, onClose }) {
  const [state, setState] = useState({ loading: true, items: [], error: '' });

  const load = useCallback(() => {
    getLessonEmails(lessonId, enrollmentId)
      .then((data) => setState({ loading: false, items: data.items, error: '' }))
      .catch((err) => setState({ loading: false, items: [], error: errorText(err) }));
  }, [lessonId, enrollmentId]);
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  return (
    <Dialog
      title={studentName ? `Email điểm danh – ${studentName}` : 'Email điểm danh của tiết'}
      icon="mail"
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Đóng
        </button>
      }
    >
      <div className="att-email-dialog" aria-busy={state.loading}>
        {state.loading && <p className="muted">Đang tải…</p>}
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}
          </p>
        )}
        {!state.loading && !state.error && state.items.length === 0 && <p className="muted">Chưa gửi email nào cho tiết này.</p>}
        {state.items.map((send) => (
          <section key={`${send.enrollmentId}|${send.requestedAt}`} className="att-email-send">
            <p className="caption muted">
              {!enrollmentId && <strong className="att-email-student">{send.studentName}</strong>}
              Gửi lúc <span className="mono">{fmtDateTime(send.requestedAt)}</span> · bởi {send.requestedByName}
            </p>
            <ul className="att-email-list">
              {send.recipients.map((r) => {
                const res = RESULT[r.status] ?? RESULT.FAILED;
                return (
                  <li key={r.id} className="att-email-item">
                    <span className="att-email-who">
                      <strong>{r.name}</strong>
                      <span className="caption muted">
                        {whoOf(r)}
                        {r.email ? ` · ${r.email}` : ''}
                      </span>
                    </span>
                    <span className={`pill ${res.tone}`}>{res.label}</span>
                    {r.status === 'FAILED' && (
                      <span className="att-email-reason caption att-red">
                        <Icon name="error" size="sm" /> {ATTENDANCE_EMAIL_ERRORS[r.errorCode] ?? ATTENDANCE_EMAIL_ERRORS.OTHER}
                      </span>
                    )}
                    {r.status === 'NO_EMAIL' && (
                      <span className="att-email-reason caption muted">Tài khoản chưa có email, hãy liên hệ bằng cách khác.</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {state.items.some((s) => s.recipients.some((r) => r.status === 'FAILED')) && (
          <p className="caption muted">
            Hệ thống không tự gửi lại. Muốn gửi lại, đánh dấu ô Gửi email của học sinh trên bảng điểm danh rồi bấm Lưu.
          </p>
        )}
      </div>
    </Dialog>
  );
}
