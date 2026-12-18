import { useEffect, useState } from 'react';
import { listStudentSubjectComments } from '../../api/aiComments.js';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';
import { errorText } from '../../messages.js';
import './aiComments.css';
import { formatDateTime } from './gradeFormat.js';

// SCR-47 opened by a teacher of the class or the School Manager (UC-88): what each subject teacher wrote about the
// student (UC-143), read only. Students and parents never get it (business-rules §11): the server refuses them, and
// their page (OwnView in GradeResultsPage.jsx) does not use this card.
export default function SubjectCommentsCard({ studentId, schoolYearId }) {
  const [state, setState] = useState({ items: null, error: '' });
  const live = useLiveVersion(LIVE.GRADES);

  useEffect(() => {
    if (!studentId || !schoolYearId) return undefined;
    let alive = true;
    listStudentSubjectComments(studentId, schoolYearId)
      .then((d) => alive && setState({ items: d.items, error: '' }))
      .catch((err) => alive && setState({ items: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [studentId, schoolYearId, live]);

  const { items, error } = state;
  if (!items && !error) return null;
  const semesters = [...new Set((items ?? []).map((c) => c.semesterNo))];

  return (
    <section className="card card-outline semc-card" aria-label="Nhận xét môn học">
      <div>
        <h3 className="title-md">Nhận xét môn học</h3>
        <span className="caption muted">Chỉ giáo viên của lớp và Quản lý trường xem được.</span>
      </div>
      {error && <p className="form-error">{error}</p>}
      {items?.length === 0 && <p className="muted">Chưa có nhận xét môn học nào trong năm học này.</p>}
      {semesters.map((no) => (
        <div key={no} className="subc-semester">
          <h4>Học kỳ {no}</h4>
          {items
            .filter((c) => c.semesterNo === no)
            .map((c) => (
              <div key={c.subjectCommentId} className="semc-part">
                <div className="subc-head">
                  <strong>{c.subjectName}</strong>
                  {!c.finalized && (
                    <span className="gtag amber" title="Sổ điểm môn này chưa chốt, nhận xét có thể còn thay đổi">
                      Chưa chốt
                    </span>
                  )}
                </div>
                <p>{c.content}</p>
                <span className="subc-by muted">
                  Lớp {c.className}
                  {c.teacherName ? ` · ${c.teacherName}` : ''}
                  {c.updatedAt ? ` · ${formatDateTime(c.updatedAt)}` : ''}
                </span>
              </div>
            ))}
        </div>
      ))}
    </section>
  );
}
