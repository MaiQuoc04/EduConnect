import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  createClassEvent, deleteClassEvent, getClassEvent, getClassEventDay, getClassEventOptions, getClassPeople, updateClassEvent,
} from '../../api/classEvents.js';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText } from '../../messages.js';
import { foldVietnamese } from '../../utils/teacherValidation.js';
import { DeleteDialog } from './CalendarEventPage.jsx';
import { dmy, hm, isoDate, longDate, styleOf } from './calendarUtils.js';
import './calendar.css';
import DateInput from '../../components/DateInput.jsx';

// SCR-40 Create Calendar Event / SCR-42 Update Calendar Event – UC-78 / UC-79 (FE-10, Teacher), Stitch design.
// Business rules §10: own subject (assignment on the event's day); general event = homeroom teacher only; audience
// = tick boxes and/or people picked one by one; only the creator edits, before the event starts.

const TITLE_MAX = 255;
const DESCRIPTION_MAX = 2000;
const GENERAL = 'general';
const PEOPLE_TABS = [['students', 'Học sinh'], ['parents', 'Phụ huynh'], ['teachers', 'Giáo viên']];
// Time rules per category (30/11/2026, Dung – proposed, waiting for Quoc; server calendar.slots.js):
// TEST = 1–2 consecutive lessons of its subject; PARENT_MEETING / CLASS_MEETING = homeroom teacher only, outside the
// class's lessons and the homeroom teacher's own lessons (a class meeting may also take the class's HĐTN period).
const MEETINGS = ['PARENT_MEETING', 'CLASS_MEETING'];
const NEEDS_SUBJECT = ['TEST', 'DEADLINE'];
// The people the event is for must see it (server REQUIRED_AUDIENCE).
const REQUIRED_AUDIENCE = { TEST: 'forStudents', DEADLINE: 'forStudents', CLASS_MEETING: 'forStudents', PARENT_MEETING: 'forParents' };
const MEETING_MIN = 15;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const overlaps = (a, b) => toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

// The first clash of a meeting with the day's lessons (same rule as the server), or ''.
function meetingProblem(code, start, end, day, selfId) {
  if (!day || !start || !end || end <= start) return '';
  const ev = { start, end };
  if (toMin(end) - toMin(start) < MEETING_MIN) return `Buổi họp kéo dài ít nhất ${MEETING_MIN} phút.`;
  const other = day.events.find((e) => MEETINGS.includes(e.categoryCode) && String(e.eventId) !== String(selfId)
    && overlaps({ start: e.start, end: e.end ?? e.start }, ev));
  if (other) return `Lớp đã có lịch ${other.categoryName.toLowerCase()} lúc ${other.start}${other.end ? ` – ${other.end}` : ''}.`;
  const inHdtn = code === 'CLASS_MEETING' && day.classLessons.some((l) => l.isHomeroomSubject && l.start <= start && end <= l.end);
  const taught = day.teacherLessons.find((l) => overlaps(l, ev));
  if (inHdtn) return taught ? `Giờ này bạn đang dạy lớp ${taught.className} tiết ${taught.period} (${taught.start} – ${taught.end}).` : '';
  if (start < day.rules.dayFrom || end > day.rules.dayTo) return `Chỉ đặt lịch họp trong khoảng ${day.rules.dayFrom} – ${day.rules.dayTo}.`;
  const lesson = day.classLessons.find((l) => overlaps(l, ev));
  if (lesson) return `Trùng tiết ${lesson.period} của lớp ${lesson.className} (${lesson.start} – ${lesson.end} · ${lesson.subjectName}).`;
  if (taught) return `Giờ này bạn đang dạy lớp ${taught.className} tiết ${taught.period} (${taught.start} – ${taught.end}).`;
  return '';
}

const periodText = (from, to) => (from === to ? `tiết ${from}` : `tiết ${from}–${to}`);

function PeoplePicker({ classId, selected, onChange, onClose }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('students');
  const [q, setQ] = useState('');
  useEffect(() => {
    getClassPeople(classId).then(setPeople).catch((err) => setError(errorText(err)));
  }, [classId]);
  // People saved on the event earlier who are no longer in the class (left, moved, locked): the server drops them on save.
  const gone = people ? [...selected].filter((id) => !['students', 'parents', 'teachers'].some((k) => people[k].some((p) => String(p.userId) === id))) : [];
  const list = (people?.[tab] ?? []).filter((p) => !q.trim() || foldVietnamese(`${p.name} ${p.children ?? ''} ${p.code ?? ''}`).includes(foldVietnamese(q.trim())));
  const toggle = (id) => {
    const n = new Set(selected);
    n.has(id) ? n.delete(id) : n.add(id);
    onChange(n);
  };
  return (
    <div className="cal-picker-panel">
      <div className="cal-picker-top">
        <div className="cal-seg is-small" role="tablist">
          {PEOPLE_TABS.map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {t}{people ? ` (${people[k].length})` : ''}
            </button>
          ))}
        </div>
        <button type="button" className="cal-link" onClick={onClose}>Xong</button>
      </div>
      <label className="cal-search"><Icon name="search" size="sm" />
        <input type="search" value={q} maxLength={50} placeholder="Tìm theo tên…" onChange={(e) => setQ(e.target.value)} aria-label="Tìm người" />
      </label>
      {error && <p className="field-error">{error}</p>}
      {gone.length > 0 && (
        <p className="cal-warn cal-small"><Icon name="person_off" size="sm" />{gone.length} người đã chọn trước đây không còn thuộc lớp; khi lưu sẽ tự bỏ khỏi danh sách.
          <button type="button" className="cal-link" onClick={() => { const n = new Set(selected); gone.forEach((id) => n.delete(id)); onChange(n); }}>Bỏ ngay</button></p>
      )}
      {!people && !error && <p className="cal-muted cal-small">Đang tải…</p>}
      <ul className="cal-picker-list">
        {people && list.length === 0 && <li className="cal-muted cal-small">Không có ai phù hợp.</li>}
        {list.map((p) => (
          <li key={p.userId}>
            <label>
              <input type="checkbox" checked={selected.has(String(p.userId))} onChange={() => toggle(String(p.userId))} />
              <span><strong>{p.name}</strong>
                <em>{p.code ?? (p.children ? `Phụ huynh của ${p.children}` : `${p.isHomeroom ? 'Chủ nhiệm · ' : ''}${p.subjects}`)}</em>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LeaveDialog({ onStay, onLeave }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onStay();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStay]);
  return (
    <div className="cal-overlay" onClick={onStay}>
      <div className="cal-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cal-leave-title" onClick={(e) => e.stopPropagation()}>
        <div className="cal-dialog-row">
          <span className="cal-dialog-icon is-ink"><Icon name="edit_note" /></span>
          <div>
            <h2 id="cal-leave-title">Bỏ các thay đổi chưa lưu?</h2>
            <p>Nội dung bạn vừa nhập trong biểu mẫu sẽ mất nếu rời trang.</p>
          </div>
        </div>
        <div className="cal-dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onStay}>Ở lại</button>
          <button type="button" className="btn btn-primary" onClick={onLeave}>Rời trang</button>
        </div>
      </div>
    </div>
  );
}

export default function CalendarEventFormPage() {
  const { eventId } = useParams();
  const editing = !!eventId;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [options, setOptions] = useState(null);
  const [original, setOriginal] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(null);
  const [initial, setInitial] = useState('');
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [day, setDay] = useState(null); // lessons and free windows of the chosen day (getClassEventDay)
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leaveTo, setLeaveTo] = useState(null); // path the user tried to open while the form had unsaved changes
  const [reloadKey, setReloadKey] = useState(0);
  const [prefillNote, setPrefillNote] = useState(''); // a link asked for a class / date the form could not use

  // Load the form data (and the event when editing).
  useEffect(() => {
    (async () => {
      try {
        setLoadError('');
        setSaveError(null);
        const o = await getClassEventOptions();
        setOptions(o);
        let f;
        if (editing) {
          const ev = await getClassEvent(eventId);
          setOriginal(ev);
          f = {
            classId: String(ev.classId), subjectId: ev.subjectId ? String(ev.subjectId) : GENERAL, categoryId: String(ev.categoryId),
            title: ev.title, description: ev.description ?? '', date: ev.startAt.slice(0, 10), start: hm(ev.startAt),
            end: ev.endAt && ev.endAt.slice(0, 10) === ev.startAt.slice(0, 10) ? hm(ev.endAt) : '',
            forStudents: ev.forStudents, forParents: ev.forParents, forSubjectTeachers: ev.forSubjectTeachers,
            viewerIds: new Set((ev.viewers ?? []).map((v) => String(v.userId))),
          };
        } else {
          const cls = o.classes.find((c) => String(c.classId) === params.get('classId')) ?? o.classes[0];
          const today = o.now.slice(0, 10);
          const date = isoDate(params.get('date')) && params.get('date') >= today ? params.get('date') : today;
          const notes = [];
          if (params.get('classId') && cls && String(cls.classId) !== params.get('classId')) {
            notes.push(`Bạn không chủ nhiệm hoặc dạy lớp đã chọn nên biểu mẫu chuyển sang lớp ${cls.className}.`);
          }
          if (isoDate(params.get('date')) && params.get('date') < today) notes.push(`Ngày ${dmy(params.get('date'))} đã qua nên biểu mẫu chọn hôm nay.`);
          setPrefillNote(notes.join(' '));
          // From a timetable lesson (LessonCalendarLinks): ?start=HH:MM&end=HH:MM&subjectId= prefill the period.
          const time = (k) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(params.get(k) ?? '') ? params.get(k) : '');
          const askedSubject = cls?.subjects.some((s) => String(s.subjectId) === params.get('subjectId')) ? params.get('subjectId') : '';
          f = {
            // A homeroom teacher who teaches no subject in the class starts on "Khác" (a test needs a subject).
            classId: cls ? String(cls.classId) : '', subjectId: askedSubject,
            categoryId: String((cls && !cls.subjects.length ? o.categories.find((c) => c.code === 'OTHER') : null)?.categoryId ?? o.categories[0]?.categoryId ?? ''),
            title: '', description: '', date, start: time('start'), end: time('end') > time('start') ? time('end') : '',
            forStudents: true, forParents: false, forSubjectTeachers: false, viewerIds: new Set(),
          };
        }
        setForm(f);
        setInitial(JSON.stringify({ ...f, viewerIds: [...f.viewerIds].sort() }));
      } catch (err) {
        setLoadError(errorText(err));
      }
    })();
  }, [editing, eventId, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const cls = options?.classes.find((c) => String(c.classId) === form?.classId);
  const catCode = options?.categories.find((c) => String(c.categoryId) === form?.categoryId)?.code;
  const isTest = catCode === 'TEST';
  const isMeeting = MEETINGS.includes(catCode);
  const needsSubject = NEEDS_SUBJECT.includes(catCode);
  const requiredAudience = REQUIRED_AUDIENCE[catCode];
  // Subjects of the teacher in this class on the chosen day (+ "general" for the homeroom teacher).
  const subjects = useMemo(() => {
    if (!cls || !form) return [];
    const seen = new Map();
    for (const s of cls.subjects) {
      const covers = !form.date || (s.from <= form.date && form.date <= s.to);
      const prev = seen.get(String(s.subjectId));
      if (!prev || covers) seen.set(String(s.subjectId), { ...s, covers });
    }
    return [...seen.values()];
  }, [cls, form]);

  // Default subject when the class or the category changes: a meeting is a general event (homeroom teacher); a test
  // needs a subject; otherwise the first subject taught that day, else general (homeroom), else the first.
  useEffect(() => {
    if (!form || !cls) return;
    if (isMeeting && !cls.isHomeroom) {
      // Another class where the teacher is not homeroom teacher: meetings are not allowed there.
      const next = options.categories.find((c) => c.code === (subjects.length ? 'TEST' : 'OTHER'));
      if (next) setForm((f) => ({ ...f, categoryId: String(next.categoryId), start: '', end: '' }));
      return;
    }
    if (isMeeting) {
      if (form.subjectId !== GENERAL) setForm((f) => ({ ...f, subjectId: GENERAL }));
      return;
    }
    const valid = form.subjectId === GENERAL ? cls.isHomeroom && !needsSubject : subjects.some((s) => String(s.subjectId) === form.subjectId);
    if (!valid) {
      const first = subjects.find((s) => s.covers) ?? subjects[0];
      setForm((f) => ({ ...f, subjectId: first ? String(first.subjectId) : cls.isHomeroom && !needsSubject ? GENERAL : '' }));
    }
  }, [cls, subjects, catCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // The chosen day of the class: lessons ("Khớp lịch học", test periods, HĐTN period) and free windows (meetings).
  useEffect(() => {
    setDay(null);
    if (!form?.classId || !isoDate(form.date)) return undefined;
    let alive = true;
    getClassEventDay(form.classId, form.date).then((d) => { if (alive) setDay(d); }).catch(() => {});
    return () => { alive = false; };
  }, [form?.classId, form?.date]); // eslint-disable-line react-hooks/exhaustive-deps

  const snapshot = form ? JSON.stringify({ ...form, viewerIds: [...form.viewerIds].sort() }) : '';
  const dirty = !!form && snapshot !== initial;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // In-app links (sidebar, breadcrumb, Huỷ) while the form has unsaved changes: ask first. (BrowserRouter has no
  // useBlocker; the browser Back button is not caught.)
  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);

  if (loadError) {
    return <div className="cal-page"><div className="notice amber"><Icon name="error_outline" /><div><p>{loadError}</p><Link to="/calendar" className="btn btn-secondary">Về lịch lớp</Link></div></div></div>;
  }
  if (!form || !options) return <div className="cal-page" aria-busy="true"><p className="cal-muted">Đang tải…</p></div>;
  if (editing && original && !original.canEdit) {
    return (
      <div className="cal-page">
        <div className="notice"><Icon name="lock" /><div>
          <p>{original.isMine ? 'Sự kiện đã bắt đầu nên không sửa được nữa.' : 'Chỉ người tạo mới được sửa sự kiện này.'}</p>
          <Link to={`/calendar/events/${eventId}`} className="btn btn-secondary">Xem sự kiện</Link>
        </div></div>
      </div>
    );
  }
  if (!editing && options.classes.length === 0) {
    return <div className="cal-page"><div className="notice"><Icon name="info" /><p>Bạn chưa chủ nhiệm hoặc được phân công dạy lớp nào trong năm học này nên chưa tạo được sự kiện.</p></div></div>;
  }

  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setSaveError(null); };
  const now = options.now;
  const startAt = form.date && form.start ? `${form.date}T${form.start}` : '';
  const lesson = day?.date === form.date && form.start
    ? day.classLessons.find((l) => l.start <= form.start && form.start < l.end) ?? null : null;
  // Editing an event saved before the rules: they apply only when its category, subject or time changes.
  const timingChanged = !editing || !original || String(original.categoryId) !== form.categoryId
    || (original.subjectId ? String(original.subjectId) : GENERAL) !== form.subjectId
    || original.startAt !== startAt || (original.endAt ?? '') !== (form.end ? `${form.date}T${form.end}` : '');
  const ready = day?.date === form.date;
  const future = (l) => `${form.date}T${l.start}` > now;
  // TEST: lessons of the subject that day, and the ones the chosen time covers.
  const testOptions = isTest && ready ? day.classLessons.filter((l) => String(l.subjectId) === form.subjectId) : [];
  // A period that already has a test of the class (another event) cannot get a second one.
  const testTaken = (l) => (day?.events ?? []).find((e) => e.categoryCode === 'TEST' && String(e.eventId) !== String(eventId ?? '')
    && overlaps({ start: e.start, end: e.end ?? e.start }, l));
  const testPicked = testOptions.filter((l) => form.start && form.end && form.start <= l.start && l.end <= form.end);
  const testOk = testPicked.length > 0 && testPicked[0].start === form.start && testPicked[testPicked.length - 1].end === form.end
    && testPicked.every((l, i) => i === 0 || l.period === testPicked[i - 1].period + 1) && testPicked.length <= (day?.rules.testMaxPeriods ?? 2);
  const pickTest = (l) => {
    const sel = testPicked.map((x) => x.period);
    let next;
    if (sel.includes(l.period)) next = sel.length === 2 ? sel.filter((p) => p !== l.period) : [];
    else if (sel.length === 1 && Math.abs(sel[0] - l.period) === 1) next = [...sel, l.period].sort((a, b) => a - b);
    else next = [l.period];
    const chosen = testOptions.filter((x) => next.includes(x.period));
    set(chosen.length ? { start: chosen[0].start, end: chosen[chosen.length - 1].end } : { start: '', end: '' });
  };
  // MEETINGS: the HĐTN period of the class (class meeting) and the free windows.
  const hdtnLessons = catCode === 'CLASS_MEETING' && ready ? day.classLessons.filter((l) => l.isHomeroomSubject && future(l)) : [];
  const clash = isMeeting && ready ? meetingProblem(catCode, form.start, form.end, day, eventId) : '';
  const testClash = testPicked.map(testTaken).find(Boolean);
  // "Các khoảng không chọn được": lessons of the class, lessons of the homeroom teacher, meetings already planned.
  const busyList = isMeeting && ready ? [
    ...day.busy.map((x) => ({ key: `${x.kind}${x.className}${x.fromPeriod}`, start: x.start, end: x.end,
      text: x.kind === 'CLASS' ? `Lớp ${x.className} học ${periodText(x.fromPeriod, x.toPeriod)}` : `Bạn dạy lớp ${x.className} ${periodText(x.fromPeriod, x.toPeriod)}` })),
    ...day.events.filter((e) => MEETINGS.includes(e.categoryCode) && String(e.eventId) !== String(eventId ?? ''))
      .map((e) => ({ key: `e${e.eventId}`, start: e.start, end: e.end, text: `Đã có lịch ${e.categoryName.toLowerCase()}` })),
  ].sort((x, y) => x.start.localeCompare(y.start)) : [];
  const subjectName = subjects.find((s) => String(s.subjectId) === form.subjectId)?.name ?? 'của môn đã chọn';
  const ruleProblem = !timingChanged ? ''
    : isMeeting && !cls?.isHomeroom ? 'Chỉ giáo viên chủ nhiệm của lớp được tạo lịch họp phụ huynh và sinh hoạt lớp.'
      : needsSubject && form.subjectId === GENERAL ? `${isTest ? 'Lịch kiểm tra' : 'Hạn nộp bài'} phải gắn với một môn.`
        : isTest && testClash ? `Lớp đã có lịch kiểm tra ${testClash.subjectName ?? ''} lúc ${testClash.start} – ${testClash.end}.`
        : isTest && ready && !testOk ? (testOptions.length ? 'Chọn tiết kiểm tra (1 hoặc 2 tiết liền nhau).' : `Ngày này lớp không có tiết ${subjectName}.`)
          : isMeeting && form.start && !form.end ? 'Vui lòng nhập giờ kết thúc buổi họp.'
            : clash;
  const audienceProblem = requiredAudience && !form[requiredAudience]
    ? (requiredAudience === 'forParents' ? 'Lịch họp phụ huynh phải gửi cho phụ huynh học sinh.' : 'Sự kiện loại này phải gửi cho học sinh của lớp.') : '';
  const problems = {
    title: !form.title.trim() ? 'Vui lòng nhập tiêu đề sự kiện.' : '',
    time: !form.date || !form.start ? (isTest ? 'Chọn tiết kiểm tra.' : 'Chọn ngày và giờ bắt đầu.')
      : startAt <= now ? 'Thời gian bắt đầu phải sau thời điểm hiện tại.'
        : cls && (form.date > cls.yearEnd || form.date < cls.yearStart) ? `Sự kiện phải nằm trong năm học (${dmy(cls.yearStart)} – ${dmy(cls.yearEnd)}).`
          : form.end && form.end <= form.start ? 'Giờ kết thúc phải sau giờ bắt đầu.' : '',
    subject: !form.subjectId ? 'Bạn không có môn nào được phân công ở lớp này vào ngày đã chọn.'
      : form.subjectId !== GENERAL && !subjects.find((s) => String(s.subjectId) === form.subjectId)?.covers
        ? `Bạn không được phân công dạy môn này vào ngày ${dmy(form.date)}.` : '',
    description: form.description.length > DESCRIPTION_MAX ? `Mô tả tối đa ${DESCRIPTION_MAX} ký tự.` : '',
    rule: ruleProblem,
    audience: audienceProblem,
  };
  const invalid = Object.values(problems).some(Boolean);
  const noAudience = !form.forStudents && !form.forParents && !form.forSubjectTeachers && form.viewerIds.size === 0;
  const fieldError = (code) => (saveError?.code === code ? errorText(saveError) : '');

  async function submit(e) {
    e.preventDefault();
    if (invalid || saving) return;
    setSaving(true);
    setSaveError(null);
    const body = {
      subjectId: form.subjectId === GENERAL ? null : Number(form.subjectId),
      categoryId: Number(form.categoryId),
      title: form.title,
      description: form.description,
      startAt,
      endAt: form.end && catCode !== 'DEADLINE' ? `${form.date}T${form.end}` : null,
      forStudents: form.forStudents,
      forParents: form.forParents,
      forSubjectTeachers: form.forSubjectTeachers,
      viewerIds: [...form.viewerIds].map(Number),
      ...(editing ? { stamp: original.stamp } : {}),
    };
    try {
      const saved = editing ? await updateClassEvent(eventId, body) : await createClassEvent({ ...body, classId: Number(form.classId) });
      setInitial(snapshot);
      toast(editing ? 'Đã lưu thay đổi sự kiện.' : 'Đã tạo sự kiện. Người được xem đã nhận thông báo.');
      navigate(`/calendar/events/${saved.eventId}`);
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteClassEvent(eventId);
      setInitial(snapshot);
      toast('Đã xoá sự kiện.');
      navigate(`/calendar?date=${original.startAt.slice(0, 10)}`);
    } catch (err) {
      setSaveError(err);
      setAsking(false);
    } finally {
      setDeleting(false);
    }
  }

  const back = editing ? `/calendar/events/${eventId}` : `/calendar?date=${form.date}`;

  return (
    <div className="cal-page cal-page-narrow">
      <nav className="cal-crumb" aria-label="Breadcrumb">
        <span>EduConnect</span><span>/</span><span>Lớp &amp; Thời khoá biểu</span><span>/</span>
        <Link to={`/calendar${form.classId ? `?classId=${form.classId}` : ''}`}>Lịch lớp{cls ? ` ${cls.className}` : ''}</Link><span>/</span>
        <strong>{editing ? 'Sửa sự kiện' : 'Tạo sự kiện'}</strong>
      </nav>
      <div className="cal-head">
        <div>
          <div className="cal-title-row">
            <h1 className="headline-lg">{editing ? 'Sửa sự kiện' : 'Tạo sự kiện lớp'}</h1>
            {dirty && <span className="cal-class-tag is-draft">Chưa lưu</span>}
          </div>
          {editing ? (
            <p>Lớp {original.className} · Người tạo: <strong>{original.createdByName}</strong> · Tạo ngày {dmy(original.createdAt)}
              {original.updatedAt ? ` · Sửa gần nhất ${hm(original.updatedAt)} ${dmy(original.updatedAt)}` : ''}</p>
          ) : <p>Sự kiện hiện trên lịch lớp của những người bạn chọn; họ nhận thông báo ngay và được nhắc trước 1 ngày.</p>}
        </div>
      </div>

      {prefillNote && <div className="notice"><Icon name="info" /><p>{prefillNote}</p></div>}
      <form className="cal-form" onSubmit={submit} noValidate>
        <div className="cal-form-row">
          <div className="cal-field">
            <label htmlFor="ev-class">Lớp áp dụng <span className="cal-req">*</span>
              <span className="cal-hint">{editing ? 'Không đổi lớp khi sửa' : 'Chỉ các lớp bạn chủ nhiệm hoặc giảng dạy'}</span></label>
            <div className="cal-select">
              <select id="ev-class" value={form.classId} disabled={editing} onChange={(e) => set({ classId: e.target.value, viewerIds: new Set() })}>
                {editing && !cls && <option value={form.classId}>Lớp {original.className}</option>}
                {options.classes.map((c) => <option key={c.classId} value={c.classId}>Lớp {c.className} · {c.isHomeroom ? 'GVCN' : 'Giáo viên bộ môn'}</option>)}
              </select>
              <Icon name={editing ? 'lock' : 'expand_more'} size="sm" />
            </div>
          </div>
          <div className="cal-field">
            <label htmlFor="ev-subject">Môn học <span className="cal-req">*</span>
              {isMeeting ? <span className="cal-hint">Họp và sinh hoạt lớp là sự kiện chung của lớp</span>
                : cls?.isHomeroom && <span className="cal-hint is-ink">GVCN được tạo sự kiện chung</span>}</label>
            <div className="cal-select">
              <select id="ev-subject" value={form.subjectId} disabled={isMeeting && cls?.isHomeroom} onChange={(e) => set({ subjectId: e.target.value, ...(isTest ? { start: '', end: '' } : {}) })}>
                {!form.subjectId && <option value="">— Không có môn —</option>}
                {cls?.isHomeroom && !needsSubject && <option value={GENERAL}>Chung của lớp (không theo môn)</option>}
                {subjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>{s.name}{s.covers ? '' : ` (phân công ${dmy(s.from)} – ${dmy(s.to)})`}</option>
                ))}
              </select>
              <Icon name="expand_more" size="sm" />
            </div>
            {problems.subject && <p className="field-error">{problems.subject}</p>}
            {fieldError('MSG_EVENT_SUBJECT_NOT_TAUGHT') && <p className="field-error">{fieldError('MSG_EVENT_SUBJECT_NOT_TAUGHT')}</p>}
            {fieldError('MSG_EVENT_DEADLINE_SUBJECT') && <p className="field-error">{fieldError('MSG_EVENT_DEADLINE_SUBJECT')}</p>}
          </div>
        </div>

        <div className="cal-field">
          <span className="cal-label">Loại sự kiện <span className="cal-req">*</span></span>
          <div className="cal-types" role="radiogroup" aria-label="Loại sự kiện">
            {options.categories.map((c) => {
              const locked = MEETINGS.includes(c.code) && !cls?.isHomeroom;
              const on = String(c.categoryId) === form.categoryId;
              return (
                <label key={c.categoryId} className={[on ? 'is-on' : '', locked ? 'is-locked' : ''].filter(Boolean).join(' ') || undefined}
                  title={locked ? 'Chỉ giáo viên chủ nhiệm của lớp' : undefined}>
                  <input type="radio" name="category" value={c.categoryId} checked={on} disabled={locked}
                    onChange={() => set({
                      categoryId: String(c.categoryId),
                      ...(c.code === 'TEST' || MEETINGS.includes(c.code) ? { start: '', end: '' } : {}),
                      ...(c.code === 'DEADLINE' ? { end: '' } : {}),
                      ...(REQUIRED_AUDIENCE[c.code] ? { [REQUIRED_AUDIENCE[c.code]]: true } : {}),
                    })} />
                  <Icon name={locked ? 'lock' : styleOf(c.code).icon} size="sm" />{c.name}
                </label>
              );
            })}
          </div>
          {!cls?.isHomeroom && <p className="cal-muted cal-small">Họp phụ huynh và sinh hoạt lớp chỉ giáo viên chủ nhiệm tạo.</p>}
          {fieldError('MSG_EVENT_CATEGORY_HOMEROOM_ONLY') && <p className="field-error">{fieldError('MSG_EVENT_CATEGORY_HOMEROOM_ONLY')}</p>}
        </div>

        <div className="cal-field">
          <label htmlFor="ev-title">Tiêu đề sự kiện <span className="cal-req">*</span>
            <span className="cal-hint cal-mono">{form.title.length} / {TITLE_MAX}</span></label>
          <input id="ev-title" className="cal-input" value={form.title} maxLength={TITLE_MAX} placeholder="Ví dụ: Kiểm tra 15 phút Đại số chương II"
            onChange={(e) => set({ title: e.target.value })} />
          {fieldError('MSG_EVENT_TITLE') && <p className="field-error">{fieldError('MSG_EVENT_TITLE')}</p>}
        </div>

        <div className="cal-timebox">
          <div className={`cal-form-row${isTest ? '' : ' is-three'}`}>
            <div className="cal-field">
              <label htmlFor="ev-date">Ngày diễn ra <span className="cal-req">*</span></label>
              <DateInput id="ev-date" className="cal-input" value={form.date} min={cls?.yearStart > now.slice(0, 10) ? cls.yearStart : now.slice(0, 10)} max={cls?.yearEnd}
                onChange={(e) => set({ date: e.target.value, ...(isTest || isMeeting ? { start: '', end: '' } : {}) })} />
            </div>
            {!isTest && (
              <>
                <div className="cal-field">
                  <label htmlFor="ev-start">{catCode === 'DEADLINE' ? 'Giờ hạn nộp' : 'Giờ bắt đầu'} <span className="cal-req">*</span></label>
                  <input id="ev-start" type="time" className="cal-input" value={form.start} onChange={(e) => set({ start: e.target.value })} />
                </div>
                {catCode !== 'DEADLINE' ? (
                  <div className="cal-field">
                    <label htmlFor="ev-end">Giờ kết thúc {isMeeting && <span className="cal-req">*</span>}</label>
                    <input id="ev-end" type="time" className="cal-input" value={form.end} onChange={(e) => set({ end: e.target.value })} />
                  </div>
                ) : <span />}
              </>
            )}
          </div>

          {ready && day.schoolEvents?.length > 0 && (
            <div className="cal-school-note" role="note">
              <Icon name="campaign" size="sm" />
              <div>
                <strong>Ngày {dmy(form.date)} trường có lịch:</strong>
                <ul>
                  {day.schoolEvents.map((e) => (
                    <li key={`${e.title}${e.startDate}`}>
                      {e.title} ({e.startDate === e.endDate ? (e.start && e.start !== '00:00' ? `${e.start}${e.end ? ` – ${e.end}` : ''}` : 'cả ngày')
                        : `${dmy(e.startDate)} – ${dmy(e.endDate)}`}{' · '}{e.wholeSchool ? 'toàn trường' : `khối ${e.gradeName}`})
                    </li>
                  ))}
                </ul>
                <span className="cal-small">Kiểm tra lại trước khi đặt lịch cho lớp.</span>
              </div>
            </div>
          )}

          {isTest && (
            <div className="cal-slots">
              <span className="cal-label">Tiết kiểm tra <span className="cal-req">*</span>
                <span className="cal-hint">Chọn 1 tiết, hoặc thêm tiết liền kề để làm bài 2 tiết</span></span>
              {!ready ? <p className="cal-muted cal-small">Đang tải thời khoá biểu…</p>
                : testOptions.length === 0 ? <p className="cal-muted cal-small"><Icon name="event_busy" size="sm" />{longDate(form.date)} lớp {cls?.className} không có tiết {subjectName}.</p>
                  : (
                    <div className="cal-chips">
                      {testOptions.map((l) => (
                        <button key={l.period} type="button" className={`cal-chip${testPicked.some((x) => x.period === l.period) ? ' is-on' : ''}`}
                          disabled={!future(l) || !!testTaken(l)} aria-pressed={testPicked.some((x) => x.period === l.period)} onClick={() => pickTest(l)}
                          title={testTaken(l) ? 'Tiết này lớp đã có lịch kiểm tra' : !future(l) ? 'Tiết đã qua' : undefined}>
                          Tiết {l.period} ({l.start} – {l.end}){testTaken(l) ? ' · đã có KT' : ''}
                        </button>
                      ))}
                    </div>
                  )}
              {testOk && <p className="cal-small"><Icon name="schedule" size="sm" />{form.start} – {form.end} · {periodText(testPicked[0].period, testPicked[testPicked.length - 1].period)}</p>}
            </div>
          )}

          {isMeeting && cls?.isHomeroom && (
            <div className="cal-slots">
              <span className="cal-label">Khung giờ có thể {catCode === 'PARENT_MEETING' ? 'họp' : 'sinh hoạt'}
                <span className="cal-hint">Bấm để điền giờ; có thể sửa giờ trong khung</span></span>
              {!ready ? <p className="cal-muted cal-small">Đang tải thời khoá biểu…</p> : (
                <>
                  {hdtnLessons.length + day.free.length > 0 ? (
                    <div className="cal-chips">
                      {hdtnLessons.map((l) => (
                        <button key={`h${l.period}`} type="button" className={`cal-chip${form.start === l.start && form.end === l.end ? ' is-on' : ''}`}
                          onClick={() => set({ start: l.start, end: l.end })}>
                          Tiết {l.period} ({l.start} – {l.end}) · Tiết HĐTN của lớp
                        </button>
                      ))}
                      {day.free.map((w) => (
                        <button key={w.start} type="button" className={`cal-chip${form.start === w.start && form.end === w.end ? ' is-on' : ''}`}
                          onClick={() => set({ start: w.start, end: w.end })}>
                          {w.start} – {w.end}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="cal-small"><Icon name="event_busy" size="sm" />
                      <span>Ngày này không còn khung trống.
                        {day.nextFree.length > 0 && <> Gần nhất:{' '}
                          {day.nextFree.map((n, i) => (
                            <span key={n.date}>{i > 0 && ', '}<button type="button" className="cal-link" onClick={() => set({ date: n.date, start: '', end: '' })}>
                              {longDate(n.date)} (từ {n.start})</button></span>
                          ))}
                        </>}
                      </span>
                    </p>
                  )}
                  <details className="cal-busy">
                    <summary>Xem các khoảng không chọn được ({busyList.length + 1})</summary>
                    <ul>
                      {busyList.map((b) => <li key={b.key}>{b.start}{b.end ? ` – ${b.end}` : ''}{'  '}{b.text}</li>)}
                      <li>Trước {day.rules.dayFrom} và sau {day.rules.dayTo}: ngoài giờ đặt lịch họp</li>
                    </ul>
                  </details>
                </>
              )}
            </div>
          )}

          <div className="cal-timebox-foot">
            {!isTest && !isMeeting && (lesson ? (
              <span className="cal-match"><Icon name="check_circle" size="sm" />Khớp lịch học: Tiết {lesson.period} ({lesson.start} – {lesson.end}) · {lesson.subjectName}{lesson.room ? ` · ${lesson.room}` : ''}</span>
            ) : form.start && ready ? <span className="cal-muted cal-small">Không trùng tiết học nào của lớp vào giờ này.</span> : null)}
            {problems.time && (form.start || form.end) && <span className="field-error">{problems.time}</span>}
            {!problems.time && problems.rule && (form.start || form.end || (isTest && ready && !testOptions.length)) && <span className="field-error">{problems.rule}</span>}
            {fieldError('MSG_EVENT_TIME') && <span className="field-error">{fieldError('MSG_EVENT_TIME')}</span>}
            {fieldError('MSG_EVENT_BUSY') && <span className="field-error">{fieldError('MSG_EVENT_BUSY')}</span>}
            {fieldError('MSG_EVENT_TEST_PERIOD') && <span className="field-error">{fieldError('MSG_EVENT_TEST_PERIOD')}</span>}
            {fieldError('MSG_EVENT_DUPLICATE') && <span className="field-error">{fieldError('MSG_EVENT_DUPLICATE')}</span>}
          </div>
        </div>

        <div className="cal-field">
          <label htmlFor="ev-desc">Mô tả chi tiết &amp; dặn dò
            <span className="cal-hint cal-mono">{form.description.length} / {DESCRIPTION_MAX}</span></label>
          <div className="cal-notebook-input">
            <textarea id="ev-desc" rows={4} value={form.description} maxLength={DESCRIPTION_MAX}
              placeholder="Nội dung, địa điểm, đồ dùng cần chuẩn bị…" onChange={(e) => set({ description: e.target.value })} />
          </div>
        </div>

        <div className="cal-field cal-audience-field">
          <span className="cal-label">Ai được xem <span className="cal-hint">GVCN và bạn luôn thấy sự kiện</span></span>
          <div className="cal-checks">
            <label><input type="checkbox" checked={form.forStudents} disabled={requiredAudience === 'forStudents' && form.forStudents}
              onChange={(e) => set({ forStudents: e.target.checked })} />Học sinh lớp {cls?.className ?? ''}{requiredAudience === 'forStudents' && <span className="cal-hint">bắt buộc</span>}</label>
            <label><input type="checkbox" checked={form.forParents} disabled={requiredAudience === 'forParents' && form.forParents}
              onChange={(e) => set({ forParents: e.target.checked })} />Phụ huynh học sinh{requiredAudience === 'forParents' && <span className="cal-hint">bắt buộc</span>}</label>
            <label><input type="checkbox" checked={form.forSubjectTeachers} onChange={(e) => set({ forSubjectTeachers: e.target.checked })} />Giáo viên dạy lớp</label>
          </div>
          <div className="cal-pick-row">
            <button type="button" className="btn btn-secondary" onClick={() => setPicking((v) => !v)} disabled={!form.classId}>
              <Icon name="person_add" size="sm" /> Chọn từng người{form.viewerIds.size ? ` (${form.viewerIds.size})` : ''}
            </button>
            {form.viewerIds.size > 0 && <button type="button" className="cal-link" onClick={() => set({ viewerIds: new Set() })}>Bỏ chọn tất cả</button>}
            {noAudience && <span className="cal-warn"><Icon name="visibility_off" size="sm" />Chưa chọn ai: chỉ bạn và giáo viên chủ nhiệm thấy sự kiện.</span>}
          </div>
          {picking && form.classId && (
            <PeoplePicker classId={form.classId} selected={form.viewerIds} onChange={(s) => set({ viewerIds: s })} onClose={() => setPicking(false)} />
          )}
          {fieldError('MSG_EVENT_VIEWERS') && <p className="field-error">{fieldError('MSG_EVENT_VIEWERS')}</p>}
          {problems.audience && <p className="field-error">{problems.audience}</p>}
          {fieldError('MSG_EVENT_AUDIENCE') && <p className="field-error">{fieldError('MSG_EVENT_AUDIENCE')}</p>}
        </div>

        {saveError && !['MSG_EVENT_TITLE', 'MSG_EVENT_TIME', 'MSG_EVENT_VIEWERS', 'MSG_EVENT_SUBJECT_NOT_TAUGHT', 'MSG_EVENT_BUSY', 'MSG_EVENT_TEST_PERIOD',
          'MSG_EVENT_DUPLICATE', 'MSG_EVENT_AUDIENCE', 'MSG_EVENT_DEADLINE_SUBJECT', 'MSG_EVENT_CATEGORY_HOMEROOM_ONLY'].includes(saveError.code) && (
          <div className="notice amber" role="alert"><Icon name="error_outline" />
            <div>
              <p>{errorText(saveError)}</p>
              {saveError.code === 'MSG_EVENT_CHANGED' && (
                <button type="button" className="btn btn-secondary" onClick={() => { setForm(null); setPicking(false); setReloadKey((k) => k + 1); }}>
                  <Icon name="refresh" size="sm" /> Tải lại
                </button>
              )}
            </div>
          </div>
        )}

        <div className={`cal-form-actions${editing ? ' is-sticky' : ''}`}>
          {editing ? (
            <button type="button" className="btn cal-btn-text-danger" onClick={() => setAsking(true)}><Icon name="delete" size="sm" /> Xoá sự kiện</button>
          ) : <span />}
          <div>
            <Link to={back} className="btn btn-secondary">Huỷ</Link>
            <button type="submit" className="btn btn-primary" disabled={invalid || saving || (editing && !dirty)}
              title={invalid ? Object.values(problems).find(Boolean) : undefined}>
              <Icon name={editing ? 'save' : 'add_circle'} size="sm" /> {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo sự kiện'}
            </button>
          </div>
        </div>
      </form>

      {leaveTo && <LeaveDialog onStay={() => setLeaveTo(null)} onLeave={() => { const to = leaveTo; setLeaveTo(null); setInitial(snapshot); navigate(to); }} />}
      {asking && original && <DeleteDialog ev={original} busy={deleting} onCancel={() => setAsking(false)} onConfirm={remove} />}
    </div>
  );
}
