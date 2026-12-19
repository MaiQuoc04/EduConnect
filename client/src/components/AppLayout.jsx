import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLE_LABELS } from '../messages.js';
import { navFor } from '../navigation.js';
import MaintenanceBanner from '../pages/admin/MaintenanceBanner.jsx'; // FE-13 UC-103
import { unreadLabel } from '../pages/chat/chatText.js';
import { useChatUnreadTotal } from '../pages/chat/useChatUnread.js'; // FE-06 menu badge
import { useModerationBadge } from '../pages/moderation/useModerationBadge.js'; // FE-08 moderation menu badge
import { useGroupReportsBadge } from '../pages/groupfeed/useGroupReportsBadge.js'; // FE-08 group comment reports badge
import Avatar from './Avatar.jsx';
import Icon from './Icon.jsx';
import NotificationBell from './NotificationBell.jsx'; // FE-09 UC-67

// App shell from Stitch: 232px graphite-50 navigation rail + content on paper. Below 900px the rail becomes a drawer.
export default function AppLayout() {
  const { user, roles, activeRole, switchRole, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const sections = navFor(activeRole);
  // A menu path that is the parent of another menu path (/notifications vs /notifications/sent, /attendance vs
  // /attendance/stats) is highlighted only on its own page, so two items are never lit at once.
  const allPaths = sections.flatMap((s) => s.items.map((i) => i.to));
  // FE-06 (20/11/2026): unread chat messages on "Trò chuyện", for the roles that have it in the menu.
  const chatUnread = useChatUnreadTotal(sections.some((s) => s.items.some((i) => i.to === '/chat')));
  // FE-08 moderation (25/11/2026): reports waiting on "Quy chuẩn cộng đồng" (messages, and since 27/11/2026 comments of
  // the school feed and the teacher group), highlighted when one is "Cần được hỗ trợ".
  const moderation = useModerationBadge(sections.some((s) => s.items.some((i) => i.to === '/moderation')));
  // FE-08 29/11/2026: the homeroom teacher's group comment reports waiting (TEACHER menu), same highlight rule.
  const groupReports = useGroupReportsBadge(sections.some((s) => s.items.some((i) => i.to === '/group-comment-reports')));
  const BADGES = { '/chat': chatUnread, '/moderation': moderation.pendingCount, '/group-comment-reports': groupReports.pendingCount };
  const BADGE_TEXT = { '/moderation': 'báo cáo đang chờ xử lý', '/group-comment-reports': 'báo cáo đang chờ xử lý' }; // default: unread messages (FE-06)
  const HIGHLIGHT = { '/moderation': moderation.hasSupport, '/group-comment-reports': groupReports.hasSupport };

  useEffect(() => setNavOpen(false), [location.pathname]);

  // Collapsible menu groups (lead, 19/12/2026): every group starts collapsed except the group of the page being opened
  // (a URL typed in, or the landing page after sign-in, e.g. "Trường" for the school feed). Going to a page of another
  // group opens that group; groups opened or closed by hand stay so until the page is reloaded or the role changes.
  const currentLabel = sections.find((s) => s.items.some((i) => isCurrentPath(location.pathname, i.to)))?.label;
  const [openState, setOpenState] = useState(() => (currentLabel ? { [currentLabel]: true } : {}));
  useEffect(() => setOpenState(currentLabel ? { [currentLabel]: true } : {}), [activeRole]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (currentLabel) setOpenState((prev) => (prev[currentLabel] ? prev : { ...prev, [currentLabel]: true }));
  }, [currentLabel]);
  const isOpen = (section) => Boolean(openState[section.label]);
  function toggleSection(section) {
    setOpenState((prev) => ({ ...prev, [section.label]: !prev[section.label] }));
  }

  // UC-03 Sign Out
  function handleSignOut() {
    signOut();
    navigate('/login', { replace: true });
  }

  async function handleSwitchRole(role) {
    await switchRole(role);
    navigate('/', { replace: true });
  }

  return (
    <div className={`shell${navOpen ? ' nav-open' : ''}`}>
      <aside className="sidebar" aria-label="Điều hướng chính">
        <div className="sidebar-brand">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <Icon name="edit" />
            </span>
            EduConnect
          </Link>
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => {
            const open = isOpen(section);
            const sectionBadge = section.items.reduce((sum, i) => sum + (BADGES[i.to] ?? 0), 0);
            const sectionUrgent = section.items.some((i) => HIGHLIGHT[i.to] && (BADGES[i.to] ?? 0) > 0);
            const panelId = `nav-section-${section.label}`;
            return (
              <div className={`nav-section${open ? ' is-open' : ''}`} key={section.label}>
                <button
                  type="button"
                  className="nav-section-toggle"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => toggleSection(section)}
                >
                  <span className="label-upper">{section.label}</span>
                  {!open && sectionBadge > 0 && (
                    <span className={`nav-badge${sectionUrgent ? ' is-urgent' : ''}`} aria-hidden="true">
                      {unreadLabel(sectionBadge)}
                    </span>
                  )}
                  <Icon name="expand_more" size="sm" className="nav-chevron" />
                </button>
                <div className="nav-section-items" id={panelId} hidden={!open}>
                  {section.items.map((item) => {
                    const badge = BADGES[item.to] ?? 0;
                    return (
                      <NavLink
                        key={`${item.to}-${item.label}`}
                        to={item.to}
                        end={allPaths.some((to) => to.startsWith(`${item.to}/`))}
                        className="nav-item"
                        aria-label={badge ? `${item.label}, ${badge} ${BADGE_TEXT[item.to] ?? 'tin nhắn chưa đọc'}` : undefined}
                      >
                        <Icon name={item.icon} />
                        <span className="nav-label">{item.label}</span>
                        {badge > 0 && (
                          <span className={`nav-badge${HIGHLIGHT[item.to] ? ' is-urgent' : ''}`} aria-hidden="true">
                            {unreadLabel(badge)}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <Link to="/profile" className="user-card">
            <Avatar src={user.avatarUrl} name={user.fullName} size={32} />
            <div>
              <div className="name">{user.fullName}</div>
              <div className="caption muted">{ROLE_LABELS[activeRole] ?? activeRole}</div>
            </div>
          </Link>
          {roles.length > 1 && (
            <select
              className="role-select"
              value={activeRole}
              onChange={(e) => handleSwitchRole(e.target.value)}
              aria-label="Chuyển vai trò"
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  Vai trò: {ROLE_LABELS[r] ?? r}
                </option>
              ))}
            </select>
          )}
          <div className="footer-links">
            <button type="button" className="footer-link" onClick={handleSignOut}>
              <Icon name="logout" size="sm" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>
      <div className="backdrop" onClick={() => setNavOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-icon menu-button"
            onClick={() => setNavOpen(true)}
            aria-label={chatUnread ? `Mở menu, ${chatUnread} tin nhắn chưa đọc` : 'Mở menu'}
          >
            <Icon name="menu" />
            {chatUnread > 0 && <span className="menu-dot" aria-hidden="true" />}
          </button>
          <Link to="/" className="brand">
            EduConnect
          </Link>
          <span className="spacer" />
          <NotificationBell />
          <Link to="/profile" aria-label="Hồ sơ của tôi">
            <Avatar src={user.avatarUrl} name={user.fullName} size={36} />
          </Link>
        </header>
        <MaintenanceBanner />
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function isCurrentPath(pathname, to) {
  return pathname === to || pathname.startsWith(`${to}/`);
}
