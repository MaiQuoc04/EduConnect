import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  generateSemesterComments,
  getCommentJob,
  listCommentClasses,
  listSemesterComments,
  publishSemesterComments,
  saveSemesterComment,
} from '../../api/aiComments.js';
import Icon from '../../components/Icon.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText } from '../../messages.js';
import Dialog from '../admin/Dialog.jsx';
import '../admin/admin.css';
import { LevelTag } from './StudentReportCard.jsx';
import useGradeOptions from './useGradeOptions.js';
import './aiComments.css';
import './grades.css';
import { LIVE, useLiveReload } from '../../hooks/useLiveVersion.js';

// SCR-94 "Nhận xét học kỳ" – UC-144 (AI-assisted comments, merged 08/12/2026, level 2): the homeroom
// teacher generates a draft comment for every student (AI, or the built-in template), edits, approves and sends them
// to the students and parents. The School Manager reads. Generation needs every grade book of the semester finalized.

const PARTS = [
  ['strengths', 'Điểm nổi bật'],
  ['improvements', 'Cần cố gắng thêm'],
  ['advice', 'Lời khuyên và phối hợp với gia đình'],
];
const STATUS = {
  DRAFT: { label: 'Bản nháp', tone: 'amber' },
  APPROVED: { label: 'Đã duyệt', tone: 'ink' },
  PUBLISHED: { label: 'Đã gửi', tone: 'green' },
};
const SOURCE = { AI: 'Gợi ý từ AI', TEMPLATE: 'Theo mẫu', MANUAL: 'Tự viết' };
const FILTERS = [
  ['ALL', 'Tất cả'],
  ['NONE', 'Chưa có'],
  ['DRAFT', 'Bản nháp'],
  ['APPROVED', 'Đã duyệt'],
  ['PUBLISHED', 'Đã gửi'],
  ['STALE', 'Dữ liệu đã đổi'],
];
const EMPTY = { strengths: '', improvements: '', advice: '' };

function matches(item, filter) {
  const c = item.comment;
  if (filter === 'ALL') return true;
  if (filter === 'NONE') return !c?.content;
  if (filter === 'STALE') return Boolean(c?.stale);
  return c?.content && c.status === filter;
}

export default function SemesterCommentsPage() {
  const toast = useToast();
  const socket = useSocket();
  const options = useGradeOptions();
  const [params, setParams] = useSearchParams();
  const yearId = params.get('schoolYearId') ?? '';
  const semesterId = params.get('semesterId') ?? '';
  const classId = params.get('classId') ?? '';
  const [classes, setClasses] = useState({ items: null, error: '' });
  const [state, setState] = useState({ loading: false, data: null, error: '' });
  const [filter, setFilter] = useState('ALL');
  const [editing, setEditing] = useState(null); // { enrollmentId, content }
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState([]);
  const [confirmSend, setConfirmSend] = useState(false);
  const [job, setJob] = useState(null);

  const update = useCallback(
    (changes) => {
      const next = new URLSearchParams(params);
      for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
      setParams(next, { replace: true });
    },
    [params, setParams],
  );
  const year = options.data?.years.find((y) => String(y.schoolYearId) === yearId);

  useEffect(() => {
    if (options.data && !yearId && options.data.currentYearId) {
      update({ schoolYearId: String(options.data.currentYearId), semesterId: String(options.data.currentSemesterId ?? '') });
    }
  }, [options.data, yearId, update]);
  useEffect(() => {
    if (year && !year.semesters.some((s) => String(s.semesterId) === semesterId)) {
      update({ semesterId: String(year.semesters[0]?.semesterId ?? '') });
    }
  }, [year, semesterId, update]);
  useEffect(() => {
    if (!yearId) return;
    listCommentClasses(yearId)
      .then((d) => setClasses({ items: d.items, error: '' }))
      .catch((err) => setClasses({ items: [], error: errorText(err) }));
  }, [yearId]);
  useEffect(() => {
    if (classes.items?.length && !classes.items.some((c) => String(c.classId) === classId)) {
      update({ classId: String(classes.items[0].classId) });
    }
  }, [classes.items, classId, update]);

  const load = useCallback(() => {
    if (!classId || !semesterId) return;
    setState((s) => ({ ...s, loading: true, error: '' }));
    listSemesterComments(classId, semesterId)
      .then((data) => {
        setState({ loading: false, data, error: '' });
        setJob(data.job);
        setSelected((sel) => sel.filter((id) => data.items.some((i) => i.enrollmentId === id && i.comment?.status === 'APPROVED')));
      })
      .catch((err) => setState({ loading: false, data: null, error: errorText(err) }));
  }, [classId, semesterId]);
  useEffect(load, [load]);
  // Live refresh (17/12/2026): comments changed elsewhere are shown, but not while one is being edited here.
  useLiveReload(LIVE.GRADES, load, { paused: Boolean(editing) });

  // Progress of a running generation: socket first, a slow poll as a fallback (socket dropped, other tab).
  useEffect(() => {
    if (!socket) return undefined;
    const onProgress = (p) => {
      if (String(p.classId) !== classId || String(p.semesterId) !== semesterId) return;
      setJob(p.status === 'RUNNING' ? p : null);
      if (p.status !== 'RUNNING') {
        load();
        toast(`Đã tạo xong nhận xét cho ${p.done} học sinh${p.failed ? `, ${p.failed} học sinh chưa tạo được` : ''}.`);
      }
    };
    socket.on('ai-comment:progress', onProgress);
    return () => socket.off('ai-comment:progress', onProgress);
  }, [socket, classId, semesterId, load, toast]);
  useEffect(() => {
    if (!job?.jobId) return undefined;
    const timer = setInterval(() => {
      getCommentJob(job.jobId)
        .then((p) => {
          if (p.status === 'RUNNING') setJob(p);
          else {
            setJob(null);
            load();
          }
        })
        .catch(() => {});
    }, 8000);
    return () => clearInterval(timer);
  }, [job?.jobId, load]);

  const data = state.data;
  const items = useMemo(() => (data?.items ?? []).filter((i) => matches(i, filter)), [data, filter]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map(([key]) => [key, (data?.items ?? []).filter((i) => matches(i, key)).length])),
    [data],
  );
  const approved = (data?.items ?? []).filter((i) => i.comment?.status === 'APPROVED').map((i) => i.enrollmentId);
  const generating = Boolean(job);
  const missing = (data?.items ?? []).filter((i) => i.hasData && (!i.comment || i.comment.generationStatus === 'FAILED')).length;

  async function generate(enrollmentIds) {
    setBusy(true);
    try {
      const r = await generateSemesterComments(classId, semesterId, enrollmentIds);
      if (!r.total) toast('Không có học sinh nào cần tạo nhận xét.');
      else {
        setJob({ jobId: r.jobId, status: 'RUNNING', total: r.total, done: 0, failed: 0 });
        toast(`Đang tạo nhận xét cho ${r.total} học sinh. Bạn có thể tiếp tục làm việc khác.`);
      }
      load();
    } catch (err) {
      toast(errorText(err), { type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function save(item, approve) {
    setBusy(true);
    try {
      const content = editing?.enrollmentId === item.enrollmentId ? editing.content : item.comment.content;
      await saveSemesterComment(classId, item.enrollmentId, {
        semesterId: Number(semesterId),
        content,
        approve,
        updatedAt: item.comment?.updatedAt ?? null,
      });
      setEditing(null);
      toast(approve ? 'Đã duyệt nhận xét.' : 'Đã lưu nhận xét.');
      load();
    } catch (err) {
      toast(errorText(err), { type: 'error' });
      if (err.code === 'MSG_COMMENT_CHANGED') load();
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    try {
      const r = await publishSemesterComments(classId, Number(semesterId), selected);
      toast(`Đã gửi nhận xét của ${r.published} học sinh cho học sinh và phụ huynh.`);
      setConfirmSend(false);
      setSelected([]);
      load();
    } catch (err) {
      toast(errorText(err), { type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const tooLong = editing && PARTS.some(([k]) => [...(editing.content[k] ?? '')].length > (data?.maxLength ?? 400));

  return (
    <div className="grade-wide">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <span>EduConnect</span>/<span>Học tập</span>/<span className="current">Nhận xét học kỳ</span>
      </nav>
      <div className="page-header">
        <div>
          <h1 className="headline-lg">Nhận xét học kỳ</h1>
          <p>
            Nhận xét của giáo viên chủ nhiệm cho từng học sinh: ưu điểm, điều cần cố gắng và lời khuyên cho gia đình. Bản nháp
            được soạn sẵn từ kết quả học tập và chuyên cần; giáo viên đọc, sửa, duyệt rồi mới gửi.
          </p>
        </div>
      </div>

      <div className="grade-toolbar">
        <label className="field" htmlFor="year">
          <span className="field-label">Năm học</span>
          <select id="year" className="input" value={yearId} onChange={(e) => update({ schoolYearId: e.target.value, semesterId: '', classId: '' })}>
            {(options.data?.years ?? []).map((y) => (
              <option key={y.schoolYearId} value={y.schoolYearId}>
                {y.yearName}
              </option>
            ))}
          </select>
        </label>
        <label className="field" htmlFor="semester">
          <span className="field-label">Học kỳ</span>
          <select id="semester" className="input" value={semesterId} onChange={(e) => update({ semesterId: e.target.value })}>
            {(year?.semesters ?? []).map((s) => (
              <option key={s.semesterId} value={s.semesterId}>
                Học kỳ {s.semesterNo}
              </option>
            ))}
          </select>
        </label>
        <label className="field" htmlFor="class">
          <span className="field-label">Lớp</span>
          <select id="class" className="input" value={classId} onChange={(e) => update({ classId: e.target.value })} disabled={!classes.items?.length}>
            {(classes.items ?? []).map((c) => (
              <option key={c.classId} value={c.classId}>
                {c.className}
              </option>
            ))}
          </select>
        </label>
        {data?.canEdit && (
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={() => generate()} disabled={!data.ready || generating || busy || !missing}>
              <Icon name="auto_awesome" size="sm" /> Soạn nhận xét cho {missing} học sinh chưa có
            </button>
          </div>
        )}
      </div>

      {(options.error || classes.error || state.error) && <p className="form-error">{options.error || classes.error || state.error}</p>}
      {classes.items && !classes.items.length && (
        <div className="notice">
          <Icon name="info" />
          <p>Bạn không chủ nhiệm lớp nào trong năm học này.</p>
        </div>
      )}

      {data && (
        <section className="card card-outline">
          {!data.ready && (
            <div className="notice amber" style={{ marginBottom: 12 }}>
              <Icon name="lock_open" />
              <p>
                Còn {data.notFinalized.length} môn chưa chốt điểm học kỳ này: {data.notFinalized.join(', ')}. Nhận xét chỉ soạn được
                khi mọi môn đã chốt điểm, để nội dung khớp với kết quả phụ huynh nhìn thấy.
              </p>
            </div>
          )}
          {generating && (
            <div className="semc-progress" role="status">
              <span className="caption">
                Đang soạn nhận xét {job.done + job.failed}/{job.total}
              </span>
              <div className="semc-bar">
                <span style={{ width: `${job.total ? ((job.done + job.failed) * 100) / job.total : 0}%` }} />
              </div>
            </div>
          )}

          <div className="semc-filters" role="group" aria-label="Lọc học sinh">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" className={filter === key ? 'on' : ''} onClick={() => setFilter(key)}>
                {label} {counts[key]}
              </button>
            ))}
          </div>

          {data.canEdit && approved.length > 0 && (
            <div className="semc-bulk">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelected(selected.length === approved.length ? [] : approved)}
              >
                {selected.length === approved.length ? 'Bỏ chọn' : `Chọn ${approved.length} nhận xét đã duyệt`}
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setConfirmSend(true)} disabled={!selected.length || busy}>
                <Icon name="send" size="sm" /> Gửi ({selected.length})
              </button>
            </div>
          )}

          <div className="semc-list">
            {items.map((item) => {
              const c = item.comment;
              const isEditing = editing?.enrollmentId === item.enrollmentId;
              const pending = c && ['QUEUED', 'RUNNING'].includes(c.generationStatus);
              return (
                <article key={item.enrollmentId} className="card semc-item">
                  <div className="semc-item-head">
                    {data.canEdit && c?.status === 'APPROVED' && (
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${item.fullName}`}
                        checked={selected.includes(item.enrollmentId)}
                        onChange={(e) =>
                          setSelected((s) => (e.target.checked ? [...s, item.enrollmentId] : s.filter((id) => id !== item.enrollmentId)))
                        }
                      />
                    )}
                    <strong>{item.fullName}</strong>
                    <span className="mono caption muted">{item.studentCode}</span>
                    <LevelTag level={item.level} provisional={false} />
                    {c?.content && <span className={`gtag ${STATUS[c.status].tone}`}>{STATUS[c.status].label}</span>}
                    {c?.content && c.source && <span className="gtag">{SOURCE[c.source]}</span>}
                    {c?.stale && <span className="gtag red" title="Điểm hoặc chuyên cần đã thay đổi sau khi soạn">Dữ liệu đã đổi</span>}
                    {pending && <span className="gtag ink">Đang soạn…</span>}
                    {c?.generationStatus === 'FAILED' && <span className="gtag red">Chưa soạn được</span>}
                    {/* Same tab; hidden while a comment is being written, which leaving the page would lose. */}
                    {!editing && (
                      <Link
                        className="caption"
                        to={`/grades/students/${item.studentId}?schoolYearId=${yearId}`}
                        title="Xem điểm và nhận xét các môn của học sinh"
                      >
                        Xem kết quả
                      </Link>
                    )}
                    {data.canEdit && !isEditing && !pending && (
                      <div className="actions">
                        {c?.content ? (
                          <>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing({ enrollmentId: item.enrollmentId, content: { ...EMPTY, ...c.content } })}>
                              <Icon name="edit" size="sm" /> Sửa
                            </button>
                            {c.status !== 'PUBLISHED' && item.hasData && (
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => generate([item.enrollmentId])} disabled={generating || busy}>
                                <Icon name="refresh" size="sm" /> Soạn lại
                              </button>
                            )}
                            {c.status === 'DRAFT' && (
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => save(item, true)} disabled={busy}>
                                <Icon name="check" size="sm" /> Duyệt
                              </button>
                            )}
                          </>
                        ) : (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing({ enrollmentId: item.enrollmentId, content: { ...EMPTY } })}>
                            <Icon name="edit" size="sm" /> Tự viết
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {!item.hasData && !c?.content && (
                    <p className="caption muted">Chưa có mức đánh giá học kỳ (còn môn chưa có kết quả đã chốt).</p>
                  )}
                  {isEditing ? (
                    <>
                      {PARTS.map(([key, label]) => (
                        <label key={key} className="semc-part">
                          <span className="caption">
                            {label} · {[...(editing.content[key] ?? '')].length}/{data.maxLength}
                          </span>
                          <textarea
                            className="input"
                            rows={3}
                            value={editing.content[key]}
                            onChange={(e) => setEditing((ed) => ({ ...ed, content: { ...ed.content, [key]: e.target.value } }))}
                          />
                        </label>
                      ))}
                      {c?.status === 'PUBLISHED' && (
                        <p className="caption muted">Nhận xét này đã gửi. Lưu thay đổi sẽ đưa về bản nháp; cần duyệt và gửi lại.</p>
                      )}
                      <div className="semc-item-head">
                        <div className="actions">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)} disabled={busy}>
                            Huỷ
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => save(item, false)} disabled={busy || tooLong}>
                            Lưu nháp
                          </button>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => save(item, true)} disabled={busy || tooLong}>
                            Lưu và duyệt
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    c?.content &&
                    PARTS.map(([key, label]) =>
                      c.content[key] ? (
                        <div key={key} className="semc-part">
                          <span className="caption">{label}</span>
                          <p>{c.content[key]}</p>
                        </div>
                      ) : null,
                    )
                  )}
                </article>
              );
            })}
            {!items.length && <p className="muted">Không có học sinh nào trong mục này.</p>}
          </div>
        </section>
      )}

      {confirmSend && (
        <Dialog
          title="Gửi nhận xét"
          icon="send"
          onClose={() => setConfirmSend(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmSend(false)} disabled={busy}>
                Huỷ
              </button>
              <button type="button" className="btn btn-primary" onClick={send} disabled={busy}>
                {busy ? 'Đang gửi…' : 'Gửi'}
              </button>
            </>
          }
        >
          <p>
            Gửi nhận xét học kỳ của {selected.length} học sinh. Học sinh và phụ huynh sẽ nhận được thông báo và xem nhận xét trong
            Kết quả học tập.
          </p>
        </Dialog>
      )}
    </div>
  );
}
