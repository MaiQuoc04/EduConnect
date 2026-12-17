import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { exportAccounts, listAccounts, listClassOptions } from '../../api/admin.js';
import Avatar from '../../components/Avatar.jsx';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText, ROLE_LABELS } from '../../messages.js';
import { formatDate } from '../../utils/format.js';
import { listPath, PROFILE_KINDS } from './profileKinds.js';
import './admin.css';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

// SCR-59 Account List (UC-97 View Account List, UC-98 Export Account List). The System Admin home page.
// Filters live in the URL (?search=&role=&status=&classId=&page=) so Back returns to the same list. A class shows its
// students, their parents and its homeroom teacher (current school year).
// With `kind` (profileKinds.js) it is one of the profile pages: the role is fixed, and the page creates (UC-95) and
// imports (UC-96) accounts of that role. Without it (all accounts) it only lists, exports and opens accounts.

const ROLE_OPTIONS = ['STUDENT', 'PARENT', 'TEACHER', 'SCHOOL_MANAGER', 'SYSTEM_ADMIN'];

function useDebounced(value, ms) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export default function AccountListPage({ kind }) {
  const profile = kind ? PROFILE_KINDS[kind] : null;
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const debounced = useDebounced(search.trim(), 350);
  const role = profile ? profile.role : (params.get('role') ?? '');
  const status = params.get('status') ?? '';
  const classId = params.get('classId') ?? '';
  const [classes, setClasses] = useState([]);
  const page = Number(params.get('page')) || 1;
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [exporting, setExporting] = useState(false);

  function update(changes) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  }

  useEffect(() => {
    if ((params.get('search') ?? '') !== debounced) update({ search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  useEffect(() => {
    listClassOptions()
      .then(setClasses)
      .catch(() => setClasses([]));
  }, []);

  const filterParams = () => ({
    search: params.get('search') || undefined,
    role: role || undefined,
    status: status || undefined,
    classId: classId || undefined,
  });

  // Live refresh (17/12/2026).
  const live = useLiveVersion([...LIVE.STUDENTS, ...LIVE.TEACHERS, 'classes']);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    listAccounts({ ...filterParams(), page })
      .then((data) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, role, status, classId, page, live]);

  async function handleExport() {
    setExporting(true);
    try {
      await exportAccounts(filterParams());
    } catch (err) {
      toast(errorText(err), { type: 'error' });
    } finally {
      setExporting(false);
    }
  }

  const { data } = state;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = Boolean(params.get('search') || (!profile && role) || status || classId);
  const showClassFilter = !profile || profile.classFilter;
  const unit = profile ? `tài khoản ${profile.label.toLowerCase()}` : 'tài khoản';

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <span>EduConnect</span>/<span>{profile ? 'Quản lý tài khoản' : 'Quản trị hệ thống'}</span>/
        <span className="current">{profile ? profile.title : 'Tài khoản'}</span>
      </nav>
      <div className="page-header">
        <div>
          <h1 className="headline-lg">{profile ? profile.title : 'Tài khoản người dùng'}</h1>
          <p>{profile ? profile.intro : 'Tìm kiếm và quản lý trạng thái đăng nhập của mọi tài khoản trong trường.'}</p>
        </div>
        {profile?.canCreate && (
          <div className="actions-row header-actions">
            <Link to={`${listPath(kind)}/import`} className="btn btn-secondary">
              <Icon name="upload_file" size="sm" />
              Nhập từ file
            </Link>
            <Link to={`${listPath(kind)}/new`} className="btn btn-primary">
              <Icon name="person_add" size="sm" />
              Thêm {profile.label.toLowerCase()}
            </Link>
          </div>
        )}
      </div>

      <section className="card card-outline admin-wide list-card">
        <div className="filters">
          <div className="input-wrap search-box">
            <span className="input-icon" aria-hidden="true">
              <Icon name="search" size="sm" />
            </span>
            <input
              className="input has-icon"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo họ tên, tên đăng nhập, email, SĐT hoặc mã"
              aria-label="Tìm kiếm tài khoản"
            />
          </div>
          {!profile && (
            <select className="input" value={role} onChange={(e) => update({ role: e.target.value })} aria-label="Lọc theo vai trò">
              <option value="">Tất cả vai trò</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          )}
          {showClassFilter && (
            <select className="input" value={classId} onChange={(e) => update({ classId: e.target.value })} aria-label="Lọc theo lớp">
              <option value="">Tất cả lớp</option>
              {classId && !classes.some((c) => String(c.id) === classId) && <option value={classId}>Lớp đã chọn</option>}
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <select className="input" value={status} onChange={(e) => update({ status: e.target.value })} aria-label="Lọc theo trạng thái">
            <option value="">Mọi trạng thái</option>
            <option value="ACTIVE">Hoạt động</option>
            <option value="LOCKED">Đã khoá</option>
          </select>
          <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting || !data?.total}>
            <Icon name="download" size="sm" />
            {exporting ? 'Đang xuất…' : 'Xuất Excel'}
          </button>
        </div>

        <div className="list-meta caption muted">
          {data && `${data.total} ${unit}${filtered ? ' phù hợp' : ''}`}
          {filtered && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setSearch('');
                setParams(new URLSearchParams(), { replace: true });
              }}
            >
              Xoá bộ lọc
            </button>
          )}
        </div>

        {state.error && (
          <p className="form-error" role="alert">
            <Icon name="error" size="sm" />
            {state.error}
          </p>
        )}

        <div className={`table-scroll${state.loading ? ' is-loading' : ''}`}>
          <table className="table accounts-table">
            <thead>
              <tr>
                <th>Người dùng</th>
                <th>Vai trò</th>
                <th>Liên hệ</th>
                <th>Trạng thái</th>
                <th className="col-date">Ngày tạo</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((a) => (
                <tr key={a.id} className="clickable" onClick={() => navigate(`/admin/accounts/${a.id}`)}>
                  <td>
                    <Link to={`/admin/accounts/${a.id}`} className="user-cell" onClick={(e) => e.stopPropagation()}>
                      <Avatar name={a.fullName} size={32} />
                      <span>
                        <span className="name">{a.fullName}</span>
                        <span className="caption muted mono">
                          {a.username}
                          {a.code && ` · ${a.code}`}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <span className="chips">
                      {a.roles.map((r) => (
                        <span key={r} className="chip">
                          {ROLE_LABELS[r] ?? r}
                        </span>
                      ))}
                    </span>
                    {a.classNames && <span className="caption muted class-names">Lớp {a.classNames}</span>}
                  </td>
                  <td>
                    {a.email || a.phone ? (
                      <div className="contact-cell">
                        {a.email && (
                          <span className="email" title={a.email}>
                            {a.email}
                          </span>
                        )}
                        {a.phone && <span className="caption muted mono">{a.phone}</span>}
                      </div>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <span className="status-cell">
                      <span className={`pill ${a.status === 'ACTIVE' ? 'green' : 'red'}`}>
                        {a.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khoá'}
                      </span>
                      {a.tempLocked && (
                        <span className="tag amber" title="Khoá đăng nhập tạm thời do nhập sai mật khẩu">
                          <Icon name="timer" size="sm" />
                          Khoá tạm
                        </span>
                      )}
                      {a.mustChangePassword && (
                        <span className="tag" title="Đang dùng mật khẩu tạm thời">
                          <Icon name="key" size="sm" />
                          Chưa đổi MK
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="mono col-date">{formatDate(a.createdAt)}</td>
                </tr>
              ))}
              {data && !data.items.length && (
                <tr>
                  <td colSpan={5} className="empty-row">
                    Không có kết quả tìm kiếm.
                  </td>
                </tr>
              )}
              {!data && state.loading && (
                <tr>
                  <td colSpan={5} className="empty-row">
                    Đang tải…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {data && pages > 1 && (
          <div className="pager">
            <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
              <Icon name="chevron_left" size="sm" />
              Trước
            </button>
            <span className="caption muted">
              Trang {page} / {pages}
            </span>
            <button type="button" className="btn btn-secondary" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
              Sau
              <Icon name="chevron_right" size="sm" />
            </button>
          </div>
        )}
      </section>
    </>
  );
}
