import { useCallback, useEffect, useRef, useState } from 'react';
import { listGroupCommentReports } from '../../api/groupPosts.js';
import { MODERATION_CHANGED } from '../../api/moderation.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';

// Badge of "Báo cáo bình luận nhóm" in the menu (FE-08 Anh, 29/11/2026, business-rules §5): the comments of the
// homeroom teacher's class feeds that have a report waiting, highlighted when one of them is "Cần được hỗ trợ". Same
// shape as useModerationBadge, existing API only: GET /group-comment-reports?status=PENDING&pageSize=1 →
//   - count = pendingCount (server countPendingReports: one per comment with a pending report, whatever the page);
//   - hasSupport = the first item has hasNeedsSupport (PENDING is sorted "Cần được hỗ trợ" first, listReports).
// Read again when the app opens, on a role switch, on a socket reconnection, every minute, on 'moderation:report' (a
// new report on one of their classes, 29/11/2026 – the bell notification itself comes from FE-09), and when a decision
// is taken on the page (MODERATION_CHANGED, sent by GroupCommentReportsPage). A teacher without a homeroom class gets 0
// (the server lists nothing). An error keeps the last known number (0 at first): the menu still works.
const PAUSE_MS = 300;
const POLL_MS = 60_000;
const EMPTY = { pendingCount: 0, hasSupport: false };
const FIRST_PENDING = { status: 'PENDING', page: 1, pageSize: 1 };

export function useGroupReportsBadge(enabled) {
  const socket = useSocket();
  const { activeRole } = useAuth();
  const [summary, setSummary] = useState(EMPTY);
  const timer = useRef(null);

  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      listGroupCommentReports(FIRST_PENDING)
        .then((page) =>
          setSummary({ pendingCount: page.pendingCount ?? 0, hasSupport: Boolean(page.items?.[0]?.hasNeedsSupport) }),
        )
        .catch(() => {});
    }, PAUSE_MS);
  }, []);

  useEffect(() => {
    setSummary(EMPTY);
    if (!enabled) return undefined;
    refresh();
    window.addEventListener(MODERATION_CHANGED, refresh);
    const poll = setInterval(refresh, POLL_MS);
    return () => {
      clearTimeout(timer.current);
      clearInterval(poll);
      window.removeEventListener(MODERATION_CHANGED, refresh);
    };
  }, [enabled, activeRole, refresh]);

  useEffect(() => {
    if (!socket || !enabled) return undefined;
    socket.on('moderation:report', refresh);
    socket.on('connect', refresh);
    return () => {
      socket.off('moderation:report', refresh);
      socket.off('connect', refresh);
    };
  }, [socket, enabled, refresh]);

  return enabled ? summary : EMPTY;
}
