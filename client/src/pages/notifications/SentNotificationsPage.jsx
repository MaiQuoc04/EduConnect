import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSentNotification, listSentNotifications } from '../../api/notifications.js';
import Avatar from '../../components/Avatar.jsx';
import Icon from '../../components/Icon.jsx';
import { errorText, ROLE_LABELS } from '../../messages.js';
import { fullTime, timeAgo } from './notificationShared.js';
import './notifications.css';

// FE-09 UC-68 View Notification Read Status (teacher; lead 18/11/2026: class events and extracurricular activities the
// teacher created – not school posts). Each item lists its notifications (creation, reminder, change, cancel…) with
// how many have read it; "Xem người đọc" opens the people in two tabs (not read / read), with their phone to remind them.
const PAGE_SIZE = 10;
const ITEM_KIND = {
  CLASS_EVENT: { label: 'Sự kiện lớp', icon: 'event', link: (id) => `/calendar/events/${id}` },
  EXTRACURRICULAR_EVENT: { label: 'Hoạt động ngoại khoá', icon: 'hiking', link: (id) => `/extracurricular/${id}` },
};

// Accent-insensitive match for the search box ("huynh" finds "Huỳnh").
const fold = (text) => (text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

// Who has / has not read one notification: two tabs, people as cards in a responsive grid, search when the list is long.
function Readers({ notificationId }) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [tab, setTab] = useState(null); // 'unread' | 'read'; null = unread when someone has not read yet
  const [query, setQuery] = useState('');
  useEffect(() => {
    let alive = true;
    getSentNotification(notificationId)
      .then((data) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [notificationId]);
  if (state.loading) return <p className="muted ns-pad">Đang tải…</p>;
  if (state.error) return <p className="form-error ns-pad">{state.error}</p>;
  const { recipients } = state.data;
  const unread = recipients.filter((r) => !r.readAt);
  const read = recipients.filter((r) => r.readAt);
  const current = tab ?? (unread.length ? 'unread' : 'read');
  const q = fold(query.trim());
  const shown = (current === 'unread' ? unread : read)
    .filter((r) => !q || fold(`${r.fullName} ${r.studentName ?? ''} ${r.phone ?? ''}`).includes(q))
    .sort((x, y) => (x.studentName ?? x.fullName).localeCompare(y.studentName ?? y.fullName, 'vi'));

  return (
    <div className="ns-readers">
      <div className="ns-readers-bar">
        <div className="ns-tabs" role="tablist" aria-label="Người nhận">
          <button type="button" role="tab" aria-selected={current === 'unread'} className={current === 'unread' ? 'on' : ''} onClick={() => setTab('unread')}>
            Chưa đọc <span className="ns-tab-count">{unread.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={current === 'read'} className={current === 'read' ? 'on' : ''} onClick={() => setTab('read')}>
            Đã đọc <span className="ns-tab-count">{read.length}</span>
          </button>
        </div>
        {recipients.length > 8 && (
          <label className="ns-search">
            <Icon name="search" size="sm" />
            <input
              className="input"
              type="search"
              placeholder="Tìm theo tên học sinh, phụ huynh"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Tìm người nhận"
            />
          </label>
        )}
      </div>
      {shown.length ? (
        <ul className="ns-people">
          {shown.map((r) => (
            <li key={`${r.userId}-${r.role}`} className="ns-person">
              <Avatar name={r.fullName} size={32} />
              <span className="ns-person-main">
                <strong>{r.fullName}</strong>
                <span className="caption muted">
                  {ROLE_LABELS[r.role] ?? r.role}
                  {r.studentName && r.role !== 'STUDENT' ? ` · HS ${r.studentName}` : ''}
                </span>
              </span>
              {r.readAt ? (
                <span className="caption ns-read-at" title={fullTime(r.readAt)}>
                  <Icon name="done_all" size="sm" /> {timeAgo(r.readAt)}
                </span>
              ) : (
                r.phone && (
                  <a className="caption mono ns-phone" href={`tel:${r.phone}`} title="Gọi để nhắc">
                    <Icon name="call" size="sm" /> {r.phone}
                  </a>
                )
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted ns-pad">
          {q ? 'Không có người nào khớp với từ khoá.' : current === 'unread' ? 'Mọi người đã đọc thông báo này.' : 'Chưa có ai đọc thông báo này.'}
        </p>
      )}
    </div>
  );
}

export default function SentNotificationsPage() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, items: [], total: 0, error: '' });
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    listSentNotifications({ page, pageSize: PAGE_SIZE })
      .then((d) => alive && setState({ loading: false, items: d.items, total: d.total, error: '' }))
      .catch((err) => alive && setState((s) => ({ ...s, loading: false, error: errorText(err) })));
    return () => {
      alive = false;
    };
  }, [page]);

  const pages = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  return (
    <div className="nt-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <span>EduConnect</span>/<span>Thông báo</span>/<span className="current">Thông báo đã gửi</span>
      </nav>
      <div className="page-header">
        <div>
          <h1 className="headline-lg">Thông báo đã gửi</h1>
          <p>Thông báo về sự kiện lớp và hoạt động ngoại khoá bạn tạo: ai đã đọc, ai chưa đọc để nhắc lại.</p>
        </div>
      </div>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      {!state.loading && state.items.length === 0 && (
        <div className="card card-outline nb-empty">
          <Icon name="outgoing_mail" />
          <p className="muted">Bạn chưa tạo sự kiện lớp hay hoạt động ngoại khoá nào có gửi thông báo.</p>
        </div>
      )}
      <div className={`ns-items${state.loading ? ' is-refreshing' : ''}`}>
        {state.items.map((it) => {
          const kind = ITEM_KIND[it.targetType];
          return (
            <section key={`${it.targetType}-${it.targetId}`} className="card card-outline ns-item">
              <header className="ns-item-head">
                <span className="nt-icon is-ink" aria-hidden="true">
                  <Icon name={kind?.icon ?? 'notifications'} />
                </span>
                <div>
                  <span className="label-upper">
                    {kind?.label} · Lớp {it.className}
                  </span>
                  <h2 className="title-sm">
                    {kind ? <Link to={kind.link(it.targetId)}>{it.title}</Link> : it.title}
                  </h2>
                  <p className="caption muted">Diễn ra: {fullTime(it.itemAt)}</p>
                </div>
              </header>
              <ul className="plain-list ns-notes">
                {it.notifications.map((n) => {
                  const pct = n.recipients ? Math.round((n.read * 100) / n.recipients) : 0;
                  const isOpen = openId === n.notificationId;
                  const done = n.recipients > 0 && n.read >= n.recipients;
                  return (
                    <li key={n.notificationId} className={`ns-note${isOpen ? ' is-open' : ''}`}>
                      <div className="ns-note-row">
                        <div className="ns-note-main">
                          <strong>{n.title}</strong>
                          <span className="caption muted">
                            {timeAgo(n.createdAt)} · {n.isPersonal ? 'Thông báo quan trọng' : 'Thông báo chung'}
                          </span>
                        </div>
                        <div className={`ns-progress${done ? ' is-done' : ''}`} aria-label={`Đã đọc ${n.read} trên ${n.recipients}`}>
                          <span className="ns-progress-text caption">
                            <span className="mono">
                              <strong>{n.read}</strong>/{n.recipients}
                            </span>{' '}
                            đã đọc
                          </span>
                          <span className="ns-bar">
                            <span style={{ width: `${pct}%` }} />
                          </span>
                        </div>
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm ns-toggle${isOpen ? ' is-open' : ''}`}
                          onClick={() => setOpenId(isOpen ? null : n.notificationId)}
                          aria-expanded={isOpen}
                        >
                          {isOpen ? 'Thu gọn' : 'Xem người đọc'}
                          <Icon name="expand_more" size="sm" />
                        </button>
                      </div>
                      {isOpen && <Readers notificationId={n.notificationId} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {state.total > PAGE_SIZE && (
        <div className="nt-more">
          <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trang trước
          </button>
          <span className="caption">
            Trang {page}/{pages}
          </span>
          <button type="button" className="btn btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Trang sau
          </button>
        </div>
      )}
    </div>
  );
}
