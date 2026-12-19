import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import * as semester from './semesterComments.service.js';
import * as subject from './subjectComments.service.js';

// AI-assisted teacher comments (Khanh, merged 08/12/2026; FE-11 UC-143 subject comments, UC-144 semester comments,
// UC-145 view – numbered by the lead 10/12/2026; business-rules §11). Mounted at /grades next to FE-11 (whose routes are untouched). Permissions on the ACTIVE role, data scope
// checked in the services. System Admin never reaches these routes (no content for System Admin, business-rules §1).
const router = Router();
const TEACHER = requireRole('TEACHER');
const STAFF = requireRole('SCHOOL_MANAGER', 'TEACHER');
const bookParams = (req) => ({ classId: req.params.classId, subjectId: req.params.subjectId, semesterId: req.query.semesterId });

router.use(requireAuth);

// Level 1 – subject teacher, SCR-44 Grade Entry
router.get('/books/:classId/:subjectId/comments', STAFF, async (req, res) => {
  res.json(await subject.listSubjectComments(bookParams(req), req.user));
});
router.post('/books/:classId/:subjectId/comments/suggest', TEACHER, async (req, res) => {
  res.json(await subject.suggestSubjectComment(bookParams(req), req.body, req.user));
});
router.put('/books/:classId/:subjectId/comments', TEACHER, async (req, res) => {
  res.json(await subject.saveSubjectComments(bookParams(req), req.body, req.user));
});

// Every subject comment of one student, read only: SCR-47 opened by a teacher of the class or the School Manager.
router.get('/students/:studentId/subject-comments', STAFF, async (req, res) => {
  res.json(await subject.studentSubjectComments(req.params.studentId, req.query, req.user));
});

// Level 2 – homeroom teacher, SCR-47 Academic Results › Nhận xét học kỳ
router.get('/semester-comments/classes', STAFF, async (req, res) => {
  res.json(await semester.commentClasses(req.query, req.user));
});
router.get('/classes/:classId/semester-comments', STAFF, async (req, res) => {
  res.json(await semester.listClassComments(req.params.classId, req.query, req.user));
});
router.post('/classes/:classId/semester-comments/generate', TEACHER, async (req, res) => {
  res.status(202).json(await semester.startGeneration(req.params.classId, req.body, req.user));
});
router.post('/classes/:classId/semester-comments/publish', TEACHER, async (req, res) => {
  res.json(await semester.publishComments(req.params.classId, req.body, req.user, req.ip));
});
router.put('/classes/:classId/semester-comments/:enrollmentId', TEACHER, async (req, res) => {
  res.json(await semester.saveComment(req.params.classId, req.params.enrollmentId, req.body, req.user));
});
router.get('/ai-comment-jobs/:jobId', TEACHER, async (req, res) => {
  res.json(await semester.getJob(req.params.jobId, req.user));
});

// Student / parent (and the student's teachers, School Manager): comments sent to the family.
router.get('/students/:studentId/semester-comments', requireRole('SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'), async (req, res) => {
  res.json(await semester.studentComments(req.params.studentId, req.query, req.user));
});

export default router;
