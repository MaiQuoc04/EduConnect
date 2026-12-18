import { api } from './client.js';

// AI-assisted teacher comments (proposal 08/12/2026, Khanh – AI_semester_comment_plan.md).
const book = (classId, subjectId) => `/grades/books/${classId}/${subjectId}/comments`;

// Level 1 – subject teacher (SCR-44)
export const listSubjectComments = (classId, subjectId, semesterId) =>
  api.get(book(classId, subjectId), { params: { semesterId } }).then((r) => r.data);
export const suggestSubjectComment = (classId, subjectId, semesterId, enrollmentId) =>
  api.post(`${book(classId, subjectId)}/suggest`, { enrollmentId }, { params: { semesterId } }).then((r) => r.data);
// comments = [{ enrollmentId, content, fromSuggestion }]
export const saveSubjectComments = (classId, subjectId, semesterId, comments) =>
  api.put(book(classId, subjectId), { comments }, { params: { semesterId } }).then((r) => r.data);

// Teacher of the class / School Manager: one student's comments from every subject (read only).
export const listStudentSubjectComments = (studentId, schoolYearId) =>
  api.get(`/grades/students/${studentId}/subject-comments`, { params: { schoolYearId } }).then((r) => r.data);

// Level 2 – homeroom teacher (SCR-47 › Nhận xét học kỳ)
export const listCommentClasses = (schoolYearId) =>
  api.get('/grades/semester-comments/classes', { params: { schoolYearId } }).then((r) => r.data);
export const listSemesterComments = (classId, semesterId) =>
  api.get(`/grades/classes/${classId}/semester-comments`, { params: { semesterId } }).then((r) => r.data);
export const generateSemesterComments = (classId, semesterId, enrollmentIds) =>
  api.post(`/grades/classes/${classId}/semester-comments/generate`, { semesterId, enrollmentIds }).then((r) => r.data);
// content = { strengths, improvements, advice }; approve: true approves it.
export const saveSemesterComment = (classId, enrollmentId, body) =>
  api.put(`/grades/classes/${classId}/semester-comments/${enrollmentId}`, body).then((r) => r.data);
export const publishSemesterComments = (classId, semesterId, enrollmentIds) =>
  api.post(`/grades/classes/${classId}/semester-comments/publish`, { semesterId, enrollmentIds }).then((r) => r.data);
export const getCommentJob = (jobId) => api.get(`/grades/ai-comment-jobs/${jobId}`).then((r) => r.data);

// Student / parent: the comments sent to the family in a school year.
export const listStudentSemesterComments = (studentId, schoolYearId) =>
  api.get(`/grades/students/${studentId}/semester-comments`, { params: { schoolYearId } }).then((r) => r.data);
