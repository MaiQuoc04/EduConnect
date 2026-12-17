import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getTimetableEditor, saveClassTimetable } from '../../api/timetables.js';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText } from '../../messages.js';
import { clashWhen, dm, dmy, groupClashes, isMorning, sessionRange, WEEKDAY_LONG, WeekNav, weekNumber } from './WeekTimetable.jsx';
import './timetable.css';
import DateInput from '../../components/DateInput.jsx';
import { LIVE, useLiveReload } from '../../hooks/useLiveVersion.js';

// SCR-28 Create Time Table / SCR-30 Update Time Table – UC-71 / UC-73 (FE-10, School Manager), Stitch design.
// The grid is the weekly pattern (Monday..Saturday × periods); a cell opens a small editor (subject + room). Saving
// applies it from "Áp dụng từ" to "Đến": days before stay as they were, periods with attendance are kept, and each
// period takes the teacher assigned to that subject on its date (the grid shows the teacher of `teacherDate`).
// Week by week (29/11/2026, Dung): the grid shows the timetable in force in the chosen week (?date=, same weeks as
// "Xem theo tuần"), and "Áp dụng từ" starts in that week, so a change saved for some weeks is edited in those weeks.

const DAYS = [1, 2, 3, 4, 5, 6];
const key = (weekday, slotId) => `${weekday}|${slotId}`;
const toCells = (entries = []) =>
  Object.fromEntries(entries.map((e) => [key(e.weekday, e.slotId), { subjectId: String(e.subjectId), room: e.room ?? '' }]));
const weekdayOf = (iso) => ((new Date(`${iso}T00:00:00`).getDay() + 6) % 7) + 1;

// Small editor anchored in a cell.
function CellEditor({ value, subjects, label, alignRight, onChange, onClose }) {
  const ref = useRef(null);
  const [subjectId, setSubjectId] = useState(value?.subjectId ?? '');
  const [room, setRoom] = useState(value?.room ?? '');
  useEffect(() => {
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector('select')?.focus();
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  const apply = (e) => {
    e.preventDefault();
    onChange({ subjectId, room });
    onClose();
  };
  return (
    <form ref={ref} className={`tt-pop${alignRight ? ' is-right' : ''}`} onSubmit={apply} aria-label={label}>
      <span className="label-upper">{label}</span>
      <label className="tt-pop-field">
        <span>Môn học</span>
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          <option value="">— Không có tiết —</option>
          {subjects.map((s) => <option key={s.subjectId} value={s.subjectId}>{s.name}</option>)}
        </select>
      </label>
      <label className="tt-pop-field">
        <span>Phòng học</span>
        <input value={room} maxLength={50} placeholder="Ví dụ: P.204" onChange={(e) => setRoom(e.target.value)} disabled={!subjectId} />
      </label>
      <div className="tt-pop-actions">
        {value?.subjectId && <button type="button" className="btn btn-danger" onClick={() => { onChange({ subjectId: '', room: '' }); onClose(); }}>Xoá tiết</button>}
        <button type="submit" className="btn btn-primary">Xong</button>
      </div>
    </form>
  );
}

// Periods of each subject in the pattern against track_subjects.periods_per_week. Fewer periods are allowed (the
// panel shows "Thiếu"); more are refused here and by the server (MSG_TIMETABLE_OVER_QUOTA, 26/11/2026, Dung).
function overQuota(subjects, cells) {
  const count = {};
  for (const v of Object.values(cells)) if (v.subjectId) count[v.subjectId] = (count[v.subjectId] ?? 0) + 1;
  return subjects
    .filter((s) => (count[String(s.subjectId)] ?? 0) > s.periodsPerWeek)
    .map((s) => ({ subject: s.name, periods: count[String(s.subjectId)], periodsPerWeek: s.periodsPerWeek }));
}

// Days with more periods than classMaxDay and the week total against classMaxWeek (school settings "Cài đặt hệ
// thống", 26/11/2026). Same rule as the server (MSG_TIMETABLE_CLASS_LIMIT). null when the pattern fits.
function classLimit(cells, limits) {
  if (!limits) return null;
  const byDay = {};
  let periods = 0;
  for (const [k, v] of Object.entries(cells)) {
    if (!v.subjectId) continue;
    const w = Number(k.split('|')[0]);
    byDay[w] = (byDay[w] ?? 0) + 1;
    periods += 1;
  }
  const days = Object.entries(byDay).filter(([, n]) => n > limits.classMaxDay).map(([w, n]) => ({ weekday: Number(w), periods: n }));
  if (!days.length && periods <= limits.classMaxWeek) return null;
  return { days, maxDay: limits.classMaxDay, periods, maxWeek: limits.classMaxWeek };
}

// The text of the blocking dialog: subjects over their periods per week, or the class over its limits.
// A subject over its periods per week is only a warning (27/11/2026): the period is added, and saving asks first.
const subjectAlert = (saving, items, onConfirm) => ({
  warn: true,
  onConfirm,
  label: 'Số tiết theo loại lớp',
  title: saving ? 'Vẫn lưu thời khoá biểu?' : 'Môn vượt số tiết quy định',
  intro: saving ? 'Có môn vượt số tiết quy định trong một tuần:' : 'Đã thêm tiết, nhưng môn này vượt số tiết quy định trong một tuần:',
  lines: items.map((i) => ({ key: i.subject, strong: i.subject, text: `: ${i.periods} / ${i.periodsPerWeek} tiết${i.periods > i.periodsPerWeek ? ` (thừa ${i.periods - i.periodsPerWeek})` : ''}` })),
  hint: saving ? 'Bạn có thể quay lại bớt tiết, hoặc vẫn lưu như hiện tại.' : 'Đây chỉ là cảnh báo; nếu thêm nhầm, hãy xoá tiết vừa thêm.',
});
const classAlert = (saving, l) => ({
  label: 'Giới hạn số tiết của lớp',
  title: saving ? 'Không thể lưu thời khoá biểu' : 'Không thể thêm tiết',
  intro: saving ? 'Thời khoá biểu của lớp vượt giới hạn của nhà trường:' : 'Thêm tiết này thì lớp vượt giới hạn của nhà trường:',
  lines: [
    ...l.days.map((d) => ({ key: `d${d.weekday}`, strong: WEEKDAY_LONG[d.weekday - 1], text: `: ${d.periods} tiết (tối đa ${l.maxDay} tiết/ngày)` })),
    ...(l.periods > l.maxWeek ? [{ key: 'week', strong: 'Cả tuần', text: `: ${l.periods} tiết (tối đa ${l.maxWeek} tiết/tuần)` }] : []),
  ],
  hint: saving ? 'Hãy bớt tiết rồi lưu lại. Giới hạn đặt ở Cài đặt hệ thống.' : 'Hãy chọn ô ở ngày khác hoặc bớt tiết. Giới hạn đặt ở Cài đặt hệ thống.',
});

// Blocking message with one button.
function LimitDialog({ alert, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose(); // Enter presses the focused button
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="tt-overlay" onClick={onClose}>
      <div className="tt-dialog tt-dialog-sm" role="alertdialog" aria-modal="true" aria-labelledby="tt-quota-title"
        aria-describedby="tt-quota-body" onClick={(e) => e.stopPropagation()}>
        <header className="tt-dialog-head">
          <div>
            <span className="label-upper">{alert.label}</span>
            <h2 id="tt-quota-title" className="tt-dialog-title">{alert.title}</h2>
          </div>
          <button type="button" className="tt-navbtn is-plain" onClick={onClose} aria-label="Đóng"><Icon name="close" size="sm" /></button>
        </header>
        <div className="tt-dialog-body tt-quota-alert" id="tt-quota-body">
          <Icon name={alert.warn ? 'warning' : 'cancel'} filled className={`tt-quota-icon${alert.warn ? ' is-warn' : ''}`} />
          <div>
            <p>{alert.intro}</p>
            <ul>{alert.lines.map((i) => <li key={i.key}><strong>{i.strong}</strong>{i.text}</li>)}</ul>
            <p className="tt-muted">{alert.hint}</p>
          </div>
        </div>
        <footer className="tt-dialog-foot"><span />
          {alert.onConfirm ? (
            <span className="tt-dialog-actions">
              <button ref={ref} type="button" className="btn btn-secondary" onClick={onClose}>Quay lại sửa</button>
              <button type="button" className="btn btn-primary" onClick={alert.onConfirm}>Vẫn lưu</button>
            </span>
          ) : (
            <button ref={ref} type="button" className="btn btn-primary" onClick={onClose}>OK</button>
          )}
        </footer>
      </div>
    </div>
  );
}

export default function TimetableEditorPage() {
  const { classId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [cells, setCells] = useState({});
  const [initial, setInitial] = useState({});
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState(null);
  const [quotaAlert, setQuotaAlert] = useState(null); // dialog text: subjectAlert() / classAlert()
  const [saving, setSaving] = useState(false);
  const [shift, setShift] = useState('all');
  const [editing, setEditing] = useState(null);
  const [defaults, setDefaults] = useState({ start: '', end: '' });
  const [touched, setTouched] = useState(() => new Set()); // cells edited after the last failed save

  const weekParam = params.get('date') ?? '';
  const load = useCallback(async (date) => {
    setLoadError('');
    try {
      const d = await getTimetableEditor(classId, date || undefined);
      setData(d);
      const c = toCells(d.shown?.entries);
      setCells(c);
      setInitial(c);
      const min = d.today > d.class.schoolYear.startDate ? d.today : d.class.schoolYear.startDate;
      // Default range: from the chosen week (not before today, not before the shown version's start) to the end of
      // the shown version; with no version shown, to the end of the year.
      const s0 = [min, d.week?.weekStart ?? '', d.shown?.startDate ?? ''].sort().at(-1);
      const e0 = d.shown && d.shown.endDate >= s0 ? d.shown.endDate : d.class.schoolYear.endDate;
      setStart(s0);
      setEnd(e0);
      setDefaults({ start: s0, end: e0 });
      setTouched(new Set());
      const periodOf = Object.fromEntries(d.timeSlots.map((s) => [String(s.slotId), s.period]));
      setShift((d.shown?.entries ?? []).some((e) => periodOf[String(e.slotId)] > 5) ? 'all' : 'am');
      setSaveError(null);
      setEditing(null);
    } catch (err) {
      setLoadError(errorText(err));
    }
  }, [classId]);
  useEffect(() => { load(weekParam); }, [load, weekParam]);

  const cellsDirty = JSON.stringify(cells) !== JSON.stringify(initial);
  const dirty = cellsDirty || start !== defaults.start || end !== defaults.end;
  // Live refresh (17/12/2026): a timetable saved elsewhere is shown, but never over changes being made here.
  useLiveReload(LIVE.TIMETABLE, () => load(weekParam), { paused: dirty || Boolean(editing) });
  // Another week: unsaved changes are lost, so ask first.
  const goWeek = (d) => {
    if (dirty && !window.confirm('Các thay đổi chưa lưu sẽ bị bỏ khi chuyển sang tuần khác. Tiếp tục?')) return;
    setParams((p) => { const n = new URLSearchParams(p); n.set('date', d); return n; });
  };
  // Unsaved changes: ask before closing the tab or reloading.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const subjectsById = useMemo(() => Object.fromEntries((data?.subjects ?? []).map((s) => [String(s.subjectId), s])), [data]);
  const counts = useMemo(() => {
    const c = {};
    for (const v of Object.values(cells)) if (v.subjectId) c[v.subjectId] = (c[v.subjectId] ?? 0) + 1;
    return c;
  }, [cells]);

  // Problems from the last save: teacher clashes (per cell) and subjects without a teacher on some dates.
  const { clashByCell, noTeacherSubjects } = useMemo(() => {
    const byCell = {};
    const missing = new Set();
    const items = saveError?.details?.items ?? [];
    if (saveError?.code === 'MSG_TIMETABLE_TEACHER_CLASH' && data) {
      for (const p of items) {
        const slot = data.timeSlots.find((s) => s.period === p.period);
        if (!slot) continue;
        const k = key(weekdayOf(p.date), slot.slotId);
        if (touched.has(k)) continue; // already changed by the user
        (byCell[k] ??= []).push(`${p.teacher} dạy ${p.otherClass} (${dm(p.date)})`);
      }
    }
    if (saveError?.code === 'MSG_TIMETABLE_NO_TEACHER') {
      for (const p of items) {
        const s = (data?.subjects ?? []).find((x) => x.name === p.subject);
        if (s) missing.add(String(s.subjectId));
      }
    }
    return { clashByCell: byCell, noTeacherSubjects: missing };
  }, [saveError, data, touched]);

  if (loadError) {
    return (
      <div className="tt-page">
        <div className="notice amber"><Icon name="error_outline" /><div><p>{loadError}</p>
          <Link to="/timetables" className="btn btn-secondary">Về danh sách lớp</Link></div></div>
      </div>
    );
  }
  if (!data) return <div className="tt-page" aria-busy="true"><p className="tt-muted">Đang tải…</p></div>;

  const cls = data.class;
  const week = data.week;
  const creating = data.versions.length === 0;
  const pastWeek = week && week.weekEnd < data.today;
  const min = data.today > cls.schoolYear.startDate ? data.today : cls.schoolYear.startDate;
  const total = Object.values(cells).filter((v) => v.subjectId).length;
  const planned = data.subjects.reduce((n, s) => n + s.periodsPerWeek, 0);
  const clashSubjects = new Set(Object.keys(clashByCell).map((k) => cells[k]?.subjectId).filter(Boolean));
  // Red = the server refused the save for this subject; amber = no teacher on teacherDate (the server checks every
  // date of the range on save, a teacher may start later inside the range).
  const noTeacher = (sid) => noTeacherSubjects.has(sid);
  const noTeacherToday = (sid) => !subjectsById[sid]?.teacher;
  const problemCount = Object.keys(clashByCell).length
    + Object.entries(cells).filter(([, v]) => v.subjectId && noTeacher(v.subjectId)).length;
  const rangeError = !start ? 'Chọn ngày bắt đầu áp dụng.' : start < min ? `Ngày bắt đầu phải từ ${dmy(min)} trở đi.`
    : end && end < start ? 'Ngày kết thúc phải sau ngày bắt đầu.' : end > cls.schoolYear.endDate || start > cls.schoolYear.endDate
      ? `Thời gian phải nằm trong năm học (đến ${dmy(cls.schoolYear.endDate)}).` : '';
  const periodOf = Object.fromEntries(data.timeSlots.map((s) => [String(s.slotId), s.period]));
  const hidden = shift === 'all' ? 0 : Object.entries(cells)
    .filter(([k, v]) => v.subjectId && (isMorning(periodOf[k.split('|')[1]]) !== (shift === 'am'))).length;
  const groups = [true, false]
    .filter((am) => shift === 'all' || (shift === 'am') === am)
    .map((am) => ({ am, slots: data.timeSlots.filter((s) => isMorning(s.period) === am) }))
    .filter((g) => g.slots.length);

  const setCell = (k, v) => {
    // A period over the subject's periods per week is added with a warning (27/11/2026 – no longer refused).
    let overWarn = null;
    if (v.subjectId && String(v.subjectId) !== cells[k]?.subjectId) {
      const s = subjectsById[String(v.subjectId)];
      const n = Object.entries(cells).filter(([x, c]) => x !== k && c.subjectId === String(v.subjectId)).length;
      if (s && n >= s.periodsPerWeek) overWarn = subjectAlert(false, [{ subject: s.name, periods: n + 1, periodsPerWeek: s.periodsPerWeek }]);
    }
    // A new period in an empty cell must keep the class inside its limits a day and a week.
    if (v.subjectId && !cells[k]?.subjectId) {
      const l = classLimit({ ...cells, [k]: { subjectId: String(v.subjectId) } }, data.limits);
      const w = Number(k.split('|')[0]);
      // Only what this period breaks: its own day, or the week.
      const days = l ? l.days.filter((d) => d.weekday === w) : [];
      if (l && (days.length || l.periods > l.maxWeek)) {
        setQuotaAlert(classAlert(false, { ...l, days }));
        return;
      }
    }
    setTouched((t) => new Set(t).add(k));
    setCells((c) => {
      const next = { ...c };
      if (v.subjectId) next[k] = { subjectId: String(v.subjectId), room: v.room ?? '' };
      else delete next[k];
      return next;
    });
    if (overWarn) setQuotaAlert(overWarn);
  };

  async function save(confirmedOver = false) {
    if (rangeError) return;
    const limit = classLimit(cells, data.limits);
    if (limit) {
      setQuotaAlert(classAlert(true, limit));
      return;
    }
    const over = overQuota(data.subjects, cells);
    if (over.length && !confirmedOver) {
      setQuotaAlert(subjectAlert(true, over, () => { setQuotaAlert(null); save(true); }));
      return;
    }
    if (total === 0 && !window.confirm(`Mẫu thời khoá biểu đang trống. Lưu sẽ xoá các tiết chưa điểm danh của lớp ${cls.className} từ ${dmy(start)} đến ${dmy(end || cls.schoolYear.endDate)}. Tiếp tục?`)) return;
    setSaving(true);
    setSaveError(null);
    setTouched(new Set());
    const entries = Object.entries(cells)
      .filter(([, v]) => v.subjectId)
      .map(([k, v]) => {
        const [weekday, slotId] = k.split('|');
        return { weekday: Number(weekday), slotId: Number(slotId), subjectId: Number(v.subjectId), room: v.room.trim() || undefined };
      });
    try {
      const r = await saveClassTimetable(classId, { startDate: start, endDate: end, entries, stamp: data.stamp });
      if (r.unchanged) toast(`Thời khoá biểu lớp ${cls.className} từ ${dmy(r.startDate)} đến ${dmy(r.endDate)} không có gì thay đổi nên không lưu bản mới.`);
      else toast(`Đã lưu thời khoá biểu lớp ${cls.className} từ ${dmy(r.startDate)} đến ${dmy(r.endDate)}: tạo ${r.generated} tiết${r.kept ? `, giữ ${r.kept} tiết đã điểm danh` : ''}.`);
      if (r.startDate === weekParam) await load(r.startDate);
      else setParams((p) => { const n = new URLSearchParams(p); n.set('date', r.startDate); return n; });
    } catch (err) {
      if (err.code === 'MSG_TIMETABLE_CLASS_LIMIT' && err.details) setQuotaAlert(classAlert(true, err.details));
      else setSaveError(err);
    } finally {
      setSaving(false);
    }
  }
  function cancel() {
    if (dirty) {
      setCells(initial); setStart(defaults.start); setEnd(defaults.end); setSaveError(null); setEditing(null); setTouched(new Set());
    } else navigate('/timetables');
  }

  const problems = saveError?.code === 'MSG_TIMETABLE_TEACHER_CLASH' ? groupClashes(saveError.details?.items) : saveError?.details?.items;

  return (
    <div className="tt-page tt-page-wide">
      <nav className="tt-crumb" aria-label="Breadcrumb">
        <span>EduConnect</span><span className="tt-crumb-sep">/</span><span>Đào tạo</span><span className="tt-crumb-sep">/</span>
        <Link to="/timetables">Thời khoá biểu</Link><span className="tt-crumb-sep">/</span>
        {creating ? <strong className="tt-ink">Tạo mới TKB</strong> : <><span>Lớp {cls.className}</span><span className="tt-crumb-sep">/</span><strong className="tt-ink">Sửa</strong></>}
      </nav>
      <div className="tt-head">
        <div>
          <div className="tt-title-row">
            <h1 className="headline-lg">{creating ? 'Tạo' : 'Cập nhật'} thời khoá biểu – Lớp {cls.className}</h1>
            {dirty && <span className="tt-tag-draft"><i />Bản thảo chưa lưu</span>}
          </div>
          <p>Năm học {cls.schoolYear.name} · Khối {cls.gradeName} · {cls.trackName} (Áp dụng từ {dmy(start)})</p>
        </div>
        {!data.ended && (
          <div className="tt-head-actions">
            <button type="button" className="btn btn-secondary" onClick={cancel} disabled={saving}>{dirty ? 'Huỷ thay đổi' : 'Huỷ'}</button>
            <button type="button" className="btn btn-primary" disabled={saving || !!rangeError || (!creating && !dirty)} onClick={() => save()}
              title={rangeError || (!creating && !dirty ? 'Chưa có thay đổi nào để lưu' : undefined)}>
              <Icon name={creating ? 'done_all' : 'check'} size="sm" /> {saving ? 'Đang lưu…' : creating ? 'Lưu TKB' : 'Lưu thay đổi'}
            </button>
          </div>
        )}
      </div>

      {!creating && (
        <div className="tt-callout">
          <Link to={`/timetable?classId=${cls.classId}${week ? `&date=${week.weekStart}` : ''}`} className="tt-link">Xem theo tuần</Link>
        </div>
      )}
      {data.ended && <div className="notice amber"><Icon name="lock" /><p>Năm học đã kết thúc nên chỉ xem được thời khoá biểu.</p></div>}

      <div className="tt-edit-layout">
        <div className="tt-edit-main">
          <div className="tt-edit-toolbar">
            <div className="tt-edit-shift">
              <span className="label-upper">Hiển thị ca:</span>
              <div className="tt-seg is-small" role="tablist" aria-label="Ca học">
                {[['all', 'Cả ngày (1–10)'], ['am', 'Buổi sáng (1–5)'], ['pm', 'Buổi chiều (6–10)']].map(([k, t]) => (
                  <button key={k} type="button" role="tab" aria-selected={shift === k} onClick={() => setShift(k)}>{t}</button>
                ))}
              </div>
            </div>
            {week && <WeekNav week={week} busy={saving} weekNo={weekNumber(week.weekStart, cls.schoolYear.startDate)} onGo={goWeek} />}
            <div className="tt-edit-range">
              <label>Áp dụng từ
                <DateInput value={start} min={min} max={cls.schoolYear.endDate} disabled={data.ended} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label>đến
                <DateInput value={end} min={start || min} max={cls.schoolYear.endDate} disabled={data.ended} onChange={(e) => setEnd(e.target.value)} />
              </label>
              {problemCount > 0 && <span className="tt-conflicts"><i />{problemCount} ô cần xử lý</span>}
              {rangeError && !data.ended && <span className="tt-range-error" role="alert">{rangeError}</span>}
            </div>
          </div>

          {week && !creating && (
            <p className="tt-hidden-note caption">
              <Icon name="info" size="sm" />
              {data.shown
                ? `Đang hiện thời khoá biểu áp dụng ${dmy(data.shown.startDate)} – ${dmy(data.shown.endDate)} trong tuần ${dm(week.weekStart)} – ${dmy(week.days[5])}.`
                : `Tuần ${dm(week.weekStart)} – ${dmy(week.days[5])} chưa có thời khoá biểu; xếp tiết rồi lưu để áp dụng từ tuần này.`}
              {data.alsoInWeek?.length > 0 && ` Từ ${dmy(data.alsoInWeek[0].startDate)} tuần này dùng bản khác – chọn tuần sau để xem.`}
              {pastWeek && ' Tuần đã qua: lưu sẽ chỉ áp dụng từ hôm nay trở đi.'}
            </p>
          )}
          {hidden > 0 && (
            <p className="tt-hidden-note caption">
              <Icon name="visibility_off" size="sm" />Đang ẩn {hidden} tiết của buổi {shift === 'am' ? 'chiều' : 'sáng'}; các tiết này vẫn được lưu.
              <button type="button" className="tt-link" onClick={() => setShift('all')}>Hiện cả ngày</button>
            </p>
          )}
          <div className="tt-sheet">
            <div className="tt-sheet-head">
              <span><Icon name="calendar_view_week" size="sm" /><strong>Bảng phân bổ tiết học tuần</strong></span>
              <span className="caption tt-muted">GVCN: <strong>{cls.homeroomTeacher ?? 'Chưa phân công'}</strong> · Giáo viên tính tại ngày {dmy(data.teacherDate)}</span>
            </div>
            {/* Same look as "Xem theo tuần" (WeekTimetable): day + date header, session bands, flat cells (29/11/2026). */}
            <div className="tt-sheet-scroll">
              <table className="tt-wgrid tt-wgrid-edit">
                <thead>
                  <tr>
                    <th scope="col" className="tt-wgrid-corner">Tiết học</th>
                    {DAYS.map((d) => {
                      const date = week?.days[d - 1];
                      const today = date && date === week.today;
                      return (
                        <th key={d} scope="col" className={today ? 'is-today' : undefined}>
                          <span className="tt-day-name">{WEEKDAY_LONG[d - 1]}{today && <i className="tt-today-dot" aria-hidden="true" />}</span>
                          {date && <span className="tt-day-date">{dmy(date)}{today ? ' (Hôm nay)' : ''}</span>}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={String(g.am)}>
                    <tr className="tt-band">
                      <td colSpan={7}>
                        <span><Icon name={g.am ? 'wb_sunny' : 'wb_twilight'} size="sm" />Buổi {g.am ? 'sáng' : 'chiều'} · {sessionRange(g.slots, g.am)}</span>
                        <span className="caption">{g.slots.length} tiết</span>
                      </td>
                    </tr>
                    {g.slots.map((s) => (
                      <tr key={s.slotId}>
                        <th scope="row"><span className="tt-period">Tiết {s.period}</span><span className="tt-time">{s.start} – {s.end}</span></th>
                        {DAYS.map((d) => {
                          const k = key(d, s.slotId);
                          const v = cells[k];
                          const old = initial[k];
                          const sub = v ? subjectsById[v.subjectId] : null;
                          const changed = (v?.subjectId ?? '') !== (old?.subjectId ?? '') || (v?.room ?? '') !== (old?.room ?? '');
                          const clash = clashByCell[k];
                          const missing = v && noTeacher(v.subjectId);
                          const warn = v && !missing && noTeacherToday(v.subjectId);
                          const label = `${WEEKDAY_LONG[d - 1]}, tiết ${s.period}`;
                          const today = week && week.days[d - 1] === week.today;
                          return (
                            <td key={d} className={`${today ? 'is-today' : ''}${editing === k ? ' is-editing' : ''}`}>
                              {v ? (
                                <button type="button" disabled={data.ended} onClick={() => setEditing(k)} aria-label={`${label}: ${sub?.name ?? ''}`}
                                  className={`tt-cell tt-cell-edit${clash || missing ? ' is-bad' : warn ? ' is-warn' : ''}${changed ? ' is-changed' : ''}`}>
                                  <span className="tt-cell-top">
                                    <span className="tt-cell-subject">{sub?.name ?? 'Môn không còn trong loại lớp'}</span>
                                    {clash || missing ? <Icon name={clash ? 'error' : 'warning'} size="sm" className="tt-cell-alert" />
                                      : v.room ? <span className="tt-cell-room">{v.room}</span> : null}
                                  </span>
                                  <span className={`tt-cell-sub${missing ? ' is-missing' : warn ? ' is-warn' : ''}`}>
                                    {sub?.teacher ? sub.teacher.teacherName : `Chưa có GV ngày ${dm(data.teacherDate)}`}
                                  </span>
                                  {clash && <span className="tt-pen">* Trùng lịch: {clash[0]}{clash.length > 1 ? ` (+${clash.length - 1})` : ''}</span>}
                                  {!clash && missing && <span className="tt-pen">* Chưa phân công giáo viên</span>}
                                  {!clash && !missing && changed && old && old.subjectId !== v.subjectId && (
                                    <span className="tt-swap"><s>{subjectsById[old.subjectId]?.name}</s><Icon name="arrow_forward" size="sm" /><em>{sub?.name}</em></span>
                                  )}
                                  {!clash && !missing && changed && <span className="tt-cell-flag is-edited">{old ? 'Vừa sửa' : 'Vừa thêm'}</span>}
                                </button>
                              ) : (
                                <button type="button" className={`tt-cell-empty tt-cell-add${old ? ' is-removed' : ''}`} disabled={data.ended}
                                  onClick={() => setEditing(k)} aria-label={`${label}: chọn môn`}>
                                  {old ? <span><s>{subjectsById[old.subjectId]?.name}</s> · đã xoá</span> : (
                                    <>
                                      <span className="tt-add-dash">—</span>
                                      <span className="tt-add-hint"><Icon name="add" size="sm" />Chọn môn</span>
                                    </>
                                  )}
                                </button>
                              )}
                              {editing === k && (
                                <CellEditor value={v} subjects={data.subjects} label={label} alignRight={d >= 5}
                                  onChange={(nv) => setCell(k, nv)} onClose={() => setEditing(null)} />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
            <div className="tt-sheet-foot caption">
              <span><Icon name="touch_app" size="sm" />Bấm vào ô để chọn môn và phòng · Esc để đóng</span>
            </div>
          </div>

          {saveError && (
            <div className="tt-pen-callout" role="alert">
              <Icon name="draw" />
              <div>
                <strong>{errorText(saveError)}</strong>
                {saveError.code === 'MSG_TIMETABLE_STALE' && (
                  <button type="button" className="btn btn-secondary tt-reload" onClick={() => load(weekParam)}>Tải lại thời khoá biểu</button>
                )}
                {problems && (
                  <ul>
                    {problems.map((p, i) => (
                      <li key={i}>
                        {p.teacher
                          ? `${clashWhen(p)}${p.subject ? ` – ${p.subject}` : ''}: ${p.teacher} đang dạy lớp ${p.otherClass}`
                          : `${p.subject}: chưa có giáo viên từ ${dmy(p.from)} đến ${dmy(p.to)} (${p.periods} tiết)`}
                      </li>
                    ))}
                  </ul>
                )}
                {problems?.some((p) => !p.teacher) && (
                  <Link to="/teaching-assignments" className="tt-link"><Icon name="co_present" size="sm" /> Phân công giáo viên cho các môn còn thiếu</Link>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="tt-side">
          <div className="card tt-quota">
            <div className="tt-quota-head">
              <h2 className="title-sm">Số tiết đã xếp / Yêu cầu</h2>
              <span className={`tt-quota-chip${total === planned ? ' is-ok' : ''}`}>{total} / {planned} tiết</span>
            </div>
            <div className="tt-progress"><i style={{ width: `${planned ? Math.min(100, (total / planned) * 100) : 0}%` }} /></div>
            <ul className="tt-quota-list">
              {data.subjects.map((s) => {
                const sid = String(s.subjectId);
                const n = counts[sid] ?? 0;
                const bad = clashSubjects.has(sid) ? 'Trùng lịch' : noTeacher(sid) && n > 0 ? 'Chưa có GV' : null;
                const warnText = !bad && n > 0 && noTeacherToday(sid) ? 'Chưa có GV' : null;
                const state = bad ? 'bad' : warnText || n !== s.periodsPerWeek ? 'warn' : 'ok';
                const text = bad ?? warnText ?? (n === s.periodsPerWeek ? 'Đủ' : n < s.periodsPerWeek ? `Thiếu ${s.periodsPerWeek - n}` : `Thừa ${n - s.periodsPerWeek}`);
                return (
                  <li key={s.subjectId}>
                    <Icon name={state === 'ok' ? 'check_circle' : state === 'bad' ? 'warning' : 'pending'} size="sm" className={`tt-q-${state}`} />
                    <span className="tt-quota-name">
                      <strong>{s.name}</strong>
                      <span className={`caption${s.teacher ? ' tt-muted' : ' tt-red'}`}>
                        {s.teacher ? `${s.teacher.teacherName}${s.teacher.endDate < cls.schoolYear.endDate ? ` (đến ${dm(s.teacher.endDate)})` : ''}` : 'Chưa phân công giáo viên'}
                      </span>
                    </span>
                    <span className="tt-quota-n">{n} / {s.periodsPerWeek} tiết</span>
                    <span className={`tt-q-pill tt-q-${state}`}>{text}</span>
                  </li>
                );
              })}
            </ul>
            <Link to="/teaching-assignments" className="tt-link"><Icon name="co_present" size="sm" /> Mở phân công giảng dạy</Link>
          </div>

          {data.versions.length > 0 && (
            <Link to={`/timetables/classes/${cls.classId}/history`} className="btn btn-secondary">
              <Icon name="history" size="sm" /> Lịch sử thời khoá biểu
            </Link>
          )}
        </aside>
      </div>
      {quotaAlert && <LimitDialog alert={quotaAlert} onClose={() => setQuotaAlert(null)} />}
    </div>
  );
}
