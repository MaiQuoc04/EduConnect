import { useEffect, useState } from 'react';
import { listStudentSemesterComments } from '../../api/aiComments.js';
import { formatDateTime } from './gradeFormat.js';
import './aiComments.css';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

// SCR-47 student / parent view (UC-145): the semester comments the homeroom teacher SENT (AI-assisted comments,
// 08/12/2026). Shows nothing while there is none. One card per semester, one column on phones.

const PARTS = [
  ['strengths', 'Điểm nổi bật'],
  ['improvements', 'Cần cố gắng thêm'],
  ['advice', 'Gia đình có thể đồng hành'],
];

export default function SemesterCommentCard({ studentId, schoolYearId }) {
  const [items, setItems] = useState([]);
  // Live refresh (17/12/2026).
  const live = useLiveVersion(LIVE.GRADES);

  useEffect(() => {
    if (!studentId || !schoolYearId) return undefined;
    let alive = true;
    listStudentSemesterComments(studentId, schoolYearId)
      .then((d) => alive && setItems(d.items))
      .catch(() => alive && setItems([])); // the report card above already shows access errors
    return () => {
      alive = false;
    };
  }, [studentId, schoolYearId, live]);

  return items.map((c) => (
    <section key={c.commentId} className="card card-outline semc-card" aria-label={`Nhận xét học kỳ ${c.semesterNo}`}>
      <div>
        <h3 className="title-md">Nhận xét học kỳ {c.semesterNo}</h3>
        <span className="caption muted">
          Lớp {c.className}
          {c.teacherName ? ` · Giáo viên chủ nhiệm ${c.teacherName}` : ''}
        </span>
      </div>
      {PARTS.map(([key, label]) =>
        c.content?.[key] ? (
          <div key={key} className="semc-part">
            <span className="caption">{label}</span>
            <p>{c.content[key]}</p>
          </div>
        ) : null,
      )}
      <p className="caption muted semc-foot">
        Gửi lúc {formatDateTime(c.publishedAt)}.
        {c.source === 'AI' ? ' Nhận xét được soạn với sự hỗ trợ của AI và đã được giáo viên đọc, duyệt.' : ''}
      </p>
    </section>
  ));
}
