import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext.jsx';

// Live refresh for every screen (Quoc, 17/12/2026). The server sends "live:changed" { topic } after any successful
// write (server middlewares/liveChanges.js); topic = the API area ("grades", "attendances", …). A screen lists the
// areas it shows and adds the returned number to the dependencies of the effect (or useCallback) that loads its data:
//
//   const live = useLiveVersion(LIVE.GRADES);                       // or [...LIVE.PEOPLE, ...LIVE.CLASSES]
//   useEffect(() => { …load… }, [classId, period, live]);
//
// The number goes up (so the load runs again):
//   - shortly after a change in one of the areas (several changes in a row give one reload);
//   - when the tab is shown again, if a change came while it was hidden;
//   - after the socket reconnects (changes may have been missed while it was down);
//   - every 60 s while the socket is down and the tab is visible (safety net).
// `paused`: true while the screen has unsaved edits (a grade sheet, an attendance sheet, a timetable being edited):
// the reload waits until the edits are saved or dropped, so nobody's typing is overwritten.
// The tab that made the change is not told (it sends its socket id in X-Socket-Id, api/client.js).

// A topic starting with "@" is the name of another socket event the server already sends (e.g. "@moderation:report",
// "@group:changed"): it triggers the same reload.

// Areas, as the first part of the API path. A screen subscribes to every area whose changes it shows.
export const LIVE = {
  SCHOOL: ['school-years', 'subjects', 'class-tracks', 'school-settings'],
  STUDENTS: ['students', 'parents', 'admin'],
  TEACHERS: ['teachers', 'departments', 'homeroom-assignments', 'teaching-assignments', 'admin'],
  CLASSES: ['classes', 'groups', 'students', 'school-years', 'homeroom-assignments', 'teaching-assignments'],
  GRADES: ['grades', 'school-years', 'subjects', 'class-tracks', 'classes', 'students'],
  ATTENDANCE: ['attendances', 'timetables', 'school-years', 'classes', 'students'],
  TIMETABLE: ['timetables', 'school-settings', 'teaching-assignments', 'class-events', 'school-years'],
  CALENDAR: ['class-events', 'school-events', 'timetables'],
  ACTIVITIES: ['extracurricular-events'],
  MODERATION: ['moderation', 'comment-reports', 'group-comment-reports', '@moderation:report'],
  ADMIN: ['admin', 'maintenance'],
};

const DELAY_MS = 700;
const POLL_MS = 60_000;

export function useLiveVersion(topics, { paused = false } = {}) {
  const socket = useSocket();
  const [version, setVersion] = useState(0);
  const key = [...new Set(topics)].sort().join(',');
  const pending = useRef(false);
  const timer = useRef(null);
  const pausedRef = useRef(paused);
  const [online, setOnline] = useState(Boolean(socket?.connected));
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');

  const request = useCallback(() => {
    if (pausedRef.current || document.visibilityState === 'hidden') {
      pending.current = true;
      return;
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pending.current = false;
      setVersion((v) => v + 1);
    }, DELAY_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Edits saved or dropped: catch up with what changed meanwhile.
  useEffect(() => {
    pausedRef.current = paused;
    if (!paused && pending.current) request();
  }, [paused, request]);

  useEffect(() => {
    if (!socket) {
      setOnline(false);
      return undefined;
    }
    const all = key.split(',');
    const wanted = new Set(all.filter((t) => !t.startsWith('@')));
    const events = all.filter((t) => t.startsWith('@')).map((t) => t.slice(1));
    // A socket that is not connected yet is the page's own start (its data is being loaded anyway).
    let skipFirstConnect = !socket.connected;
    setOnline(socket.connected);
    const onChange = (payload) => {
      if (wanted.has(payload?.topic)) request();
    };
    const onConnect = () => {
      setOnline(true);
      if (skipFirstConnect) {
        skipFirstConnect = false;
        return;
      }
      request();
    };
    const onDown = () => setOnline(false);
    socket.on('live:changed', onChange);
    events.forEach((e) => socket.on(e, request));
    socket.on('connect', onConnect);
    socket.on('disconnect', onDown);
    socket.on('connect_error', onDown);
    return () => {
      socket.off('live:changed', onChange);
      events.forEach((e) => socket.off(e, request));
      socket.off('connect', onConnect);
      socket.off('disconnect', onDown);
      socket.off('connect_error', onDown);
    };
  }, [socket, key, request]);

  useEffect(() => {
    const onVisibility = () => {
      const shown = document.visibilityState !== 'hidden';
      setVisible(shown);
      if (shown && pending.current) request();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [request]);

  // Socket down (server restarting, token expired): read again every minute while the tab is visible.
  useEffect(() => {
    if (online || !visible) return undefined;
    const poll = setInterval(request, POLL_MS);
    return () => clearInterval(poll);
  }, [online, visible, request]);

  return version;
}

// For a screen that already has a reload function: calls it after each live change (same rules as useLiveVersion).
//   useLiveReload(LIVE.TEACHERS, load);
// The latest `reload` is used, so it may change on every render.
export function useLiveReload(topics, reload, options) {
  const version = useLiveVersion(topics, options);
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });
  useEffect(() => {
    if (version) latest.current?.();
  }, [version]);
}
