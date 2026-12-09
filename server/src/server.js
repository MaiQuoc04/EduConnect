import http from 'node:http';
import { app } from './app.js';
import { env } from './config/env.js';
import { startAiCommentWorker } from './modules/ai-comments/worker.js';
import { startAttendanceEmailWorker } from './modules/attendance/attendance.emails.js';
import { startReminderJob } from './modules/notifications/notifications.jobs.js';
import { initSockets } from './sockets/index.js';
import { startNotificationListener } from './sockets/notificationListener.js';

const server = http.createServer(app);
export const io = initSockets(server);

server.listen(env.port, () => {
  console.log(`EduConnect API running on http://localhost:${env.port}/api/v1`);
  startNotificationListener(); // FE-09 real time: LISTEN for new notification rows
  startReminderJob(); // FE-09 UC-69: hourly reminders (REMINDER_JOB=off stops it)
  startAiCommentWorker(); // AI comments queue (AI_WORKER=off stops it)
  startAttendanceEmailWorker(); // FE-12 UC-141: attendance emails left waiting by a restart become INTERRUPTED
});
