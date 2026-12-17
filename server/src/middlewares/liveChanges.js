import { emitLiveChange } from '../sockets/index.js';

// Live refresh for every screen (Quoc, 17/12/2026). After a write request under /api/v1 succeeds (POST / PUT / PATCH
// / DELETE with a 2xx/3xx answer), tell every connected session which API area changed: "live:changed" { topic },
// topic = the first part of the path ("/grades/books/12/5" -> "grades"). The response is sent after the service has
// committed, so nobody is told about a change that was rolled back. Clients (hooks/useLiveVersion.js) read the area
// again through the REST API, which applies the permissions; the event itself carries no data and no ids.
// One middleware instead of a push in each module: every module, today's and future ones, is covered the same way.

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Areas that are not live here: sign-in and personal account (no shared screen shows them), and the areas that
// already push their own precise events (FE-06 chat, FE-09 notifications, FE-05 / FE-08 feeds, uploads).
const SKIPPED_TOPICS = new Set([
  'health',
  'auth',
  'account',
  'conversations',
  'notifications',
  'uploads',
  'school-posts',
  'posts',
]);

// FE-05 group posts live under /groups/:groupId/posts (they have their own "post:*" events); the group itself is
// still live (members, teams).
const GROUP_POSTS = /^\/groups\/[^/]+\/posts(\/|$)/;

// POST routes that only read or check (import previews, the timetable check, moderation rule test, AI suggestions,
// "mark as read").
const READ_ONLY_ENDINGS = /\/(preview|check|test|suggest|generate|resolve-students|read|read-all|switch-role|export)$/;

// Writes whose screen lives in another area: UC-02 "ask the school to reset my password" (signed out, under /auth)
// appears on the System Admin / School Manager request list (/admin).
const TOPIC_OF_PATH = { '/auth/password-reset-requests': 'admin' };

// Socket.io ids are 20 url-safe characters; anything else in the header is ignored.
const SOCKET_ID = /^[A-Za-z0-9_-]{10,40}$/;

export function liveChanges(req, res, next) {
  if (!WRITE_METHODS.has(req.method)) return next();
  const path = req.path; // relative to /api/v1, read now: routing changes req.url afterwards
  const topic = TOPIC_OF_PATH[path] ?? path.split('/')[1] ?? '';
  if (!topic || SKIPPED_TOPICS.has(topic) || GROUP_POSTS.test(path) || READ_ONLY_ENDINGS.test(path)) return next();
  const header = req.get('x-socket-id');
  const origin = header && SOCKET_ID.test(header) ? header : null;
  res.on('finish', () => {
    if (res.statusCode < 400) emitLiveChange(topic, origin);
  });
  return next();
}
