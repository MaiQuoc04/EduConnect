import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import Icon from '../../components/Icon.jsx';
import { errorText } from '../../messages.js';
import { yearLabel } from '../school-years/schoolYearLabels.js';
import { fold, periodsText, scopeText } from './subjectText.js';
import { trackLabel } from '../class-tracks/trackLabel.js';
import SubjectFormDialog from './SubjectFormDialog.jsx';
import SubjectScopePopover from './SubjectScopePopover.jsx';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

// SCR-23 Subject List – UC-22 View Subject List (School Manager). Figures (class types, periods, classes) are for
// the chosen school year; search and filters run here because a school has only ~15 subjects, so no paging.
export default function SubjectListPage() {
  const navigate = useNavigate();
  const [years, setYears] = useState([]);
  const [params, setParams] = useSearchParams();
  const [yearId, setYearId] = useState(() => params.get('schoolYearId') ?? ''); // back from the detail page
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [query, setQuery] = useState('');
  const [trackId, setTrackId] = useState('');
  const [onlyUnset, setOnlyUnset] = useState(false); // subjects with no class type in the chosen year
  const [adding, setAdding] = useState(() => params.has('new')); // UC-24 pop-up (?new: the old /subjects/new link)
  const [reloadKey, setReloadKey] = useState(0);
  const [scope, setScope] = useState(null); // { subjectId, anchor } – the "Xem chi tiết" pop-up that is open
  const closeScope = useCallback(() => setScope(null), []);

  useEffect(() => {
    api
      .get('/school-years')
      .then(({ data }) => setYears(data))
      .catch(() => setYears([]));
  }, []);

  // Live refresh (17/12/2026).
  const live = useLiveVersion([...LIVE.SCHOOL, 'departments']);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    api
      .get('/subjects', { params: yearId ? { schoolYearId: yearId } : {} })
      .then(({ data }) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [yearId, reloadKey, live]);

  // A new list or other filters: the open pop-up's link may be gone, so close it.
  useEffect(() => setScope(null), [yearId, reloadKey, query, trackId, onlyUnset]);

  function closeAdd() {
    setAdding(false);
    if (params.has('new')) {
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  }

  const subjects = useMemo(() => state.data?.subjects ?? [], [state.data]);
  const tracks = useMemo(() => {
    const byId = new Map();
    subjects.forEach((s) => s.tracks.forEach((t) => byId.set(t.trackId, trackLabel(t))));
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [subjects]);
  const unsetCount = useMemo(() => subjects.filter((s) => !s.tracks.length).length, [subjects]);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return subjects.filter(
      (s) =>
        (!q || fold(s.subjectCode).includes(q) || fold(s.subjectName).includes(q)) &&
        (!trackId || s.tracks.some((t) => String(t.trackId) === trackId)) &&
        (!onlyUnset || !s.tracks.length),
    );
  }, [subjects, query, trackId, onlyUnset]);

  // The subject whose class types pop-up is open; it closes when the list reloads or the subject is filtered out.
  const scopeSubject = scope && !state.loading ? shown.find((s) => s.subjectId === scope.subjectId) : null;

  const schoolYear = state.data?.schoolYear;
  // UC-23: the detail page opens on the same school year.
  const detailHref = (id) => `/subjects/${id}${yearId ? `?schoolYearId=${yearId}` : ''}`;
  const selectedYear = yearId || (schoolYear ? String(schoolYear.schoolYearId) : '');
  const filtered = Boolean(query.trim() || trackId || onlyUnset);

  function clearFilters() {
    setQuery('');
    setTrackId('');
    setOnlyUnset(false);
  }

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <span>EduConnect</span>/<span>Đào tạo</span>/<span className="current">Môn học</span>
      </nav>
      <div className="page-header">
        <div>
          <h1 className="headline-lg">Danh mục môn học</h1>
          <p>
            {subjects.length ? `${subjects.length} môn học của trường.` : 'Các môn học của trường.'} Số tiết và số lớp
            tính theo năm học đang chọn.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          <Icon name="add" size="sm" />
          Thêm môn học
        </button>
      </div>

      <div className="card card-outline subject-toolbar">
        <div className="input-wrap subject-search">
          <Icon name="search" size="sm" className="subject-search-icon" />
          <input
            className="input"
            type="search"
            placeholder="Tìm theo tên hoặc mã môn…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Tìm môn học"
          />
        </div>
        <select className="input" value={trackId} onChange={(e) => setTrackId(e.target.value)} aria-label="Loại lớp">
          <option value="">Tất cả loại lớp</option>
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={selectedYear}
          onChange={(e) => {
            setYearId(e.target.value);
            setTrackId('');
            setOnlyUnset(false);
          }}
          aria-label="Năm học"
          disabled={!years.length}
        >
          {!years.length && <option value="">{schoolYear ? `Năm học ${yearLabel(schoolYear.yearName)}` : 'Năm học'}</option>}
          {years.map((y) => (
            <option key={y.schoolYearId} value={y.schoolYearId}>
              Năm học {yearLabel(y.yearName)}
            </option>
          ))}
        </select>
        {unsetCount > 0 && (
          <button
            type="button"
            className={`class-filter-chip subject-unset-chip${onlyUnset ? ' is-on' : ''}`}
            aria-pressed={onlyUnset}
            onClick={() => setOnlyUnset((v) => !v)}
          >
            <Icon name="warning" size="sm" />
            Chưa thiết lập ({unsetCount})
          </button>
        )}
      </div>

      {state.error ? (
        <p className="form-error">{state.error}</p>
      ) : state.loading && !state.data ? (
        <p className="loading">Đang tải môn học…</p>
      ) : (
        <div className={`card card-outline subject-table${state.loading ? ' is-loading' : ''}`}>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Môn học</th>
                  <th>Loại lớp áp dụng</th>
                  <th className="num">Tiết/tuần</th>
                  <th className="num">Lớp đang dạy</th>
                  <th className="num">Giáo viên dạy được</th>
                  <th className="subject-arrow-col" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.subjectId} className="row-link" onClick={() => navigate(detailHref(s.subjectId))}>
                    <td>
                      <Link
                        to={detailHref(s.subjectId)}
                        className="subject-cell"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="subject-name">{s.subjectName}</span>
                        <span className="mono caption subject-code">{s.subjectCode}</span>
                      </Link>
                    </td>
                    <td>
                      {s.tracks.length ? (
                        // 27/11/2026: one summary line, the types themselves in a pop-up (12 chips made rows too tall).
                        <span className="subject-scope">
                          {scopeText(s.tracks)}
                          {' · '}
                          <button
                            type="button"
                            className="link-button subject-scope-open"
                            aria-haspopup="dialog"
                            aria-expanded={scope?.subjectId === s.subjectId}
                            onClick={(e) => {
                              e.stopPropagation(); // the row opens SCR-24
                              const anchor = e.currentTarget;
                              setScope((cur) => (cur?.subjectId === s.subjectId ? null : { subjectId: s.subjectId, anchor }));
                            }}
                          >
                            Xem chi tiết
                          </button>
                        </span>
                      ) : (
                        <span className="class-warn">Chưa thiết lập cho năm học này</span>
                      )}
                    </td>
                    <td className="num">{periodsText(s)}</td>
                    <td className="num">
                      {s.classCount ? `${s.classCount} lớp` : <span className="muted">Chưa phân công</span>}
                    </td>
                    <td className="num">
                      {s.teacherCount ? `${s.teacherCount} giáo viên` : <span className="class-warn">Chưa có</span>}
                    </td>
                    <td className="subject-arrow-col">
                      <Icon name="chevron_right" size="sm" className="subject-arrow" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shown.length === 0 && (
            <div className="subject-empty muted">
              <p>{subjects.length ? 'Không tìm thấy môn học phù hợp.' : 'Trường chưa có môn học nào.'}</p>
              {filtered && (
                <button type="button" className="btn btn-tertiary" onClick={clearFilters}>
                  Xoá bộ lọc
                </button>
              )}
            </div>
          )}
          <p className="subject-foot caption muted">
            Hiển thị {shown.length} / {subjects.length} môn học
            {schoolYear && ` · Năm học ${yearLabel(schoolYear.yearName)}`}
            {filtered && shown.length > 0 && (
              <>
                {' · '}
                <button type="button" className="link-button" onClick={clearFilters}>
                  Xoá bộ lọc
                </button>
              </>
            )}
          </p>
        </div>
      )}

      {scopeSubject && (
        <SubjectScopePopover
          anchor={scope.anchor}
          subject={scopeSubject}
          schoolYear={schoolYear}
          highlightTrackId={trackId}
          onClose={closeScope}
        />
      )}

      {adding && (
        <SubjectFormDialog
          onClose={closeAdd}
          onSaved={() => {
            closeAdd();
            setReloadKey((k) => k + 1); // the new subject shows in the list
          }}
        />
      )}

      <div className="notice subject-note">
        <Icon name="info" />
        <p>
          Số tiết/tuần của môn được thiết lập theo loại lớp cho từng năm học, tại màn{' '}
          <Link to="/class-tracks">Loại lớp & số tiết</Link>.
        </p>
      </div>
    </>
  );
}
