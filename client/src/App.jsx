import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import AppLayout from './components/AppLayout.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { HOME_BY_ROLE } from './navigation.js';
import ChangePasswordPage from './pages/account/ChangePasswordPage.jsx';
import ChildProfilePage from './pages/account/ChildProfilePage.jsx';
import EditAvatarPage from './pages/account/EditAvatarPage.jsx';
import ForgotPasswordPage from './pages/account/ForgotPasswordPage.jsx';
import LoginPage from './pages/account/LoginPage.jsx';
import ProfilePage from './pages/account/ProfilePage.jsx';
import ChatPage from './pages/chat/ChatPage.jsx';
import ClassTrackPage from './pages/class-tracks/ClassTrackPage.jsx';
import ClassListPage from './pages/classes/ClassListPage.jsx';
import GroupLayout from './pages/groups/GroupLayout.jsx';
import GroupListPage from './pages/groups/GroupListPage.jsx';
import GroupMembersPage from './pages/groups/GroupMembersPage.jsx';
import MemberProfilePage from './pages/groups/MemberProfilePage.jsx';
import GroupOverview from './pages/groups/GroupOverview.jsx';
import FeedGuard from './pages/groupfeed/FeedGuard.jsx';
import GroupFeedPage from './pages/groupfeed/GroupFeedPage.jsx';
import GroupPostDetailPage from './pages/groupfeed/GroupPostDetailPage.jsx';
import GroupPostFormPage from './pages/groupfeed/GroupPostFormPage.jsx';
import ActivityDetailPage from './pages/extracurricular/ActivityDetailPage.jsx';
import ActivityFormPage from './pages/extracurricular/ActivityFormPage.jsx';
import ActivityListPage from './pages/extracurricular/ActivityListPage.jsx';
import RegistrationListPage from './pages/extracurricular/RegistrationListPage.jsx';
import GroupCommentReportsPage from './pages/groupfeed/GroupCommentReportsPage.jsx';
import ModerationPage from './pages/moderation/ModerationPage.jsx'; // FE-08 moderation (Anh)
import CreateSchoolPostPage from './pages/schoolfeed/CreateSchoolPostPage.jsx';
import SchoolFeedPage from './pages/schoolfeed/SchoolFeedPage.jsx';
import { SCHOOL_FEED_ROLES } from './pages/schoolfeed/schoolFeedShared.jsx';
import SchoolPostDetailPage from './pages/schoolfeed/SchoolPostDetailPage.jsx';
import UpdateSchoolPostPage from './pages/schoolfeed/UpdateSchoolPostPage.jsx';
import ParentDetailPage from './pages/parents/ParentDetailPage.jsx';
import ParentListPage from './pages/parents/ParentListPage.jsx';
import UpdateParentPage from './pages/parents/UpdateParentPage.jsx';
import SchoolYearPage from './pages/school-years/SchoolYearPage.jsx';
import ImportParentLinksPage from './pages/students/ImportParentLinksPage.jsx';
import StudentDetailPage from './pages/students/StudentDetailPage.jsx';
import StudentListPage from './pages/students/StudentListPage.jsx';
import StudentParentsPage from './pages/students/StudentParentsPage.jsx';
import TransferStudentPage from './pages/students/TransferStudentPage.jsx';
import UpdateStudentPage from './pages/students/UpdateStudentPage.jsx';
import UpdateStudentRelationshipPage from './pages/students/UpdateStudentRelationshipPage.jsx';
import SubjectDetailPage from './pages/subjects/SubjectDetailPage.jsx';
import SubjectListPage from './pages/subjects/SubjectListPage.jsx';
import HomeroomAssignmentPage from './pages/teachers/HomeroomAssignmentPage.jsx';
import DepartmentsPage from './pages/teachers/DepartmentsPage.jsx';
import TeachingSchedulePage from './pages/timetable/TeachingSchedulePage.jsx';
import TimetableEditorPage from './pages/timetable/TimetableEditorPage.jsx';
import TimetableHistoryPage from './pages/timetable/TimetableHistoryPage.jsx';
import TimetableImportPage from './pages/timetable/TimetableImportPage.jsx';
import PeriodTimesPage from './pages/timetable/PeriodTimesPage.jsx';
import SchoolSettingsPage from './pages/settings/SchoolSettingsPage.jsx';
import TimetableAutoPage from './pages/timetable/TimetableAutoPage.jsx';
import SchoolEventsPage from './pages/calendar/SchoolEventsPage.jsx';
import TimetableManagementPage from './pages/timetable/TimetableManagementPage.jsx';
import TimetableViewPage from './pages/timetable/TimetableViewPage.jsx';
import ClassCalendarPage from './pages/calendar/ClassCalendarPage.jsx';
import CalendarEventPage from './pages/calendar/CalendarEventPage.jsx';
import CalendarEventFormPage from './pages/calendar/CalendarEventFormPage.jsx';
import TeacherDetailPage from './pages/teachers/TeacherDetailPage.jsx';
import TeacherEditPage from './pages/teachers/TeacherEditPage.jsx';
import TeacherImportPage from './pages/teachers/TeacherImportPage.jsx';
import TeacherListPage from './pages/teachers/TeacherListPage.jsx';
import TeachingAssignmentPage from './pages/teachers/TeachingAssignmentPage.jsx';
import CreateAccountPage from './pages/admin/CreateAccountPage.jsx';
import ProfileImportPage from './pages/admin/ProfileImportPage.jsx';
import { PROFILE_KINDS } from './pages/admin/profileKinds.js';
import AccountDetailPage from './pages/admin/AccountDetailPage.jsx';
import AccountListPage from './pages/admin/AccountListPage.jsx';
import EditAccountPage from './pages/admin/EditAccountPage.jsx';
import EditContactPage from './pages/admin/EditContactPage.jsx';
import MaintenancePage from './pages/admin/MaintenancePage.jsx';
import SystemSettingsPage from './pages/admin/SystemSettingsPage.jsx';
import PasswordResetRequestsPage from './pages/admin/PasswordResetRequestsPage.jsx';
import GradeControlPage from './pages/grades/GradeControlPage.jsx';
import GradeEntryPage from './pages/grades/GradeEntryPage.jsx';
import GradeHistoryPage from './pages/grades/GradeHistoryPage.jsx';
import GradeResultsPage, { StudentResultsPage } from './pages/grades/GradeResultsPage.jsx';
import AttendanceHome from './pages/attendance/AttendanceHome.jsx';
import AttendanceStatsPage from './pages/attendance/AttendanceStatsPage.jsx';
import StudentAttendancePage from './pages/attendance/StudentAttendancePage.jsx';
import NotificationsPage from './pages/notifications/NotificationsPage.jsx';
import SentNotificationsPage from './pages/notifications/SentNotificationsPage.jsx';
import GradeStructurePage from './pages/grades/GradeStructurePage.jsx';
import SemesterCommentsPage from './pages/grades/SemesterCommentsPage.jsx';
import ProtectedRoute from './routes/ProtectedRoute.jsx';

// SCR-26 is a pop-up since 17/11/2026: the old edit link opens it on the subject detail.
function SubjectEditRedirect() {
  const { id } = useParams();
  return <Navigate to={`/subjects/${id}?edit`} replace />;
}

// FE-08 Anh 27/11/2026: the School Manager handles comment reports in "Quy chuẩn cộng đồng" (tab "Báo cáo bình luận").
// Its old pages lead there (replace), with the source the page showed. Homeroom teachers keep /group-comment-reports.
const SM_COMMENT_REPORTS = '/moderation?tab=comments';
function GroupCommentReportsRoute() {
  const { activeRole } = useAuth();
  if (activeRole === 'SCHOOL_MANAGER') return <Navigate to={`${SM_COMMENT_REPORTS}&source=teacher`} replace />;
  return <GroupCommentReportsPage />;
}

function RoleHome() {
  const { activeRole } = useAuth();
  return <Navigate to={HOME_BY_ROLE[activeRole] ?? '/profile'} replace />;
}

// Add each screen from the screen list under the protected layout, e.g.
//   <Route path="students" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><StudentListPage /></ProtectedRoute>} />
// and its menu entry in navigation.js.
export default function App() {
  return (
    <Routes>
      {/* FE-01 Personal Account – signed out */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<RoleHome />} />
        {/* FE-08 School Feed: SCR-02 (home of every role except System Admin, navigation.js HOME_BY_ROLE) and SCR-05.
            System Admin sees no content (business-rules §1); the server answers 403 to SA as well. */}
        <Route
          path="school-feed"
          element={
            <ProtectedRoute roles={SCHOOL_FEED_ROLES}>
              <SchoolFeedPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="school-feed/:schoolPostId"
          element={
            <ProtectedRoute roles={SCHOOL_FEED_ROLES}>
              <SchoolPostDetailPage />
            </ProtectedRoute>
          }
        />
        {/* SCR-31 (UC-60) and SCR-06 (UC-61): School Manager only (permissions.md "School post – Create / update").
            "new" is a static segment, so React Router ranks it above ":schoolPostId". */}
        <Route
          path="school-feed/new"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <CreateSchoolPostPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="school-feed/:schoolPostId/edit"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <UpdateSchoolPostPage />
            </ProtectedRoute>
          }
        />
        {/* FE-08 reported comments of the school feed (17/11/2026): School Manager only. Since 27/11/2026 a tab of
            "Quy chuẩn cộng đồng": the old link leads there. */}
        <Route
          path="comment-reports"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <Navigate to={`${SM_COMMENT_REPORTS}&source=school`} replace />
            </ProtectedRoute>
          }
        />
        {/* FE-08 moderation (25/11/2026): "Quy chuẩn cộng đồng" – violations, rules, message reports. School Manager
            only; the server checks every call too. */}
        <Route
          path="moderation"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <ModerationPage />
            </ProtectedRoute>
          }
        />
        {/* FE-05 reported comments of the group feeds (19/11/2026): the feeds' moderators – homeroom teachers, the School
            Manager for the teacher group; the server lists only the feeds the user moderates. FE-08 Anh 27/11/2026: the
            School Manager is sent to the moderation page (GroupCommentReportsRoute); teachers see this page as before. */}
        <Route
          path="group-comment-reports"
          element={
            <ProtectedRoute roles={['TEACHER', 'SCHOOL_MANAGER']}>
              <GroupCommentReportsRoute />
            </ProtectedRoute>
          }
        />
        {/* FE-01 Personal Account */}
        <Route path="profile" element={<ProfilePage />} />
        <Route path="profile/avatar" element={<EditAvatarPage />} />
        <Route
          path="profile/children/:studentId"
          element={
            <ProtectedRoute roles={['PARENT']}>
              <ChildProfilePage />
            </ProtectedRoute>
          }
        />
        <Route path="change-password" element={<ChangePasswordPage />} />
        {/* FE-02 Student Management */}
        <Route
          path="students"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <StudentListPage />
            </ProtectedRoute>
          }
        />
        {/* UC-11 Promote Students (SCR-11, promotion tab): a batch action, not one student. Declared before
            students/:studentId so the reading order matches the server's routes. */}
        <Route
          path="students/promote"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TransferStudentPage />
            </ProtectedRoute>
          }
        />
        {/* UC-14 Import Parent–Student Links (SCR-07 "Nhập liên kết phụ huynh"). Declared before students/:studentId. */}
        <Route
          path="students/parent-links/import"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <ImportParentLinksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="students/:studentId"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <StudentDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="students/:studentId/edit"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <UpdateStudentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="students/:studentId/transfer"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TransferStudentPage />
            </ProtectedRoute>
          }
        />
        {/* UC-12 View Student's Parents (SCR-12), opened from Student Detail; no menu entry. */}
        <Route
          path="students/:studentId/parents"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <StudentParentsPage />
            </ProtectedRoute>
          }
        />
        {/* UC-13 Link / Unlink Parent–Student (SCR-13), opened from SCR-12; no menu entry. */}
        <Route
          path="students/:studentId/parents/edit"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <UpdateStudentRelationshipPage />
            </ProtectedRoute>
          }
        />
        {/* FE-14 Parent Management (Anh) */}
        <Route
          path="parents"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <ParentListPage />
            </ProtectedRoute>
          }
        />
        {/* UC-105 View Parent Detail (SCR-10), opened from SCR-69. */}
        <Route
          path="parents/:parentId"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <ParentDetailPage />
            </ProtectedRoute>
          }
        />
        {/* UC-106 Update Parent Information (SCR-16), opened from SCR-10. */}
        <Route
          path="parents/:parentId/edit"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <UpdateParentPage />
            </ProtectedRoute>
          }
        />
        {/* FE-04 Class & Group Management */}
        <Route
          path="school-years"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <SchoolYearPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="subjects"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <SubjectListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="subjects/new"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <Navigate to="/subjects?new" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="subjects/:id"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <SubjectDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="subjects/:id/edit"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <SubjectEditRedirect />
            </ProtectedRoute>
          }
        />
        <Route
          path="class-tracks"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <ClassTrackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="classes"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <ClassListPage />
            </ProtectedRoute>
          }
        />
        {/* FE-07 Extracurricular (Dung): list, SCR-66 create / update, UC-53 detail, SCR-67 registration list */}
        <Route path="extracurricular" element={<ProtectedRoute roles={['TEACHER', 'STUDENT', 'PARENT']}><ActivityListPage /></ProtectedRoute>} />
        <Route path="extracurricular/new" element={<ProtectedRoute roles={['TEACHER']}><ActivityFormPage /></ProtectedRoute>} />
        <Route path="extracurricular/:eventId" element={<ProtectedRoute roles={['TEACHER', 'STUDENT', 'PARENT']}><ActivityDetailPage /></ProtectedRoute>} />
        <Route path="extracurricular/:eventId/edit" element={<ProtectedRoute roles={['TEACHER']}><ActivityFormPage /></ProtectedRoute>} />
        <Route path="extracurricular/:eventId/registrations" element={<ProtectedRoute roles={['TEACHER']}><RegistrationListPage /></ProtectedRoute>} />
        <Route
          path="groups"
          element={
            <ProtectedRoute roles={['TEACHER', 'STUDENT', 'PARENT']}>
              <GroupListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="groups/:id"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT']}>
              <GroupLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<GroupOverview />} />
          {/* FE-05 Group Feed (Khanh): SCR-35..SCR-38. The pages check canSeeContent / feed groups themselves. */}
          <Route path="feed" element={<FeedGuard />}>
            <Route index element={<GroupFeedPage />} />
            <Route path="new" element={<GroupPostFormPage />} />
            <Route path=":postId" element={<GroupPostDetailPage />} />
            <Route path=":postId/edit" element={<GroupPostFormPage />} />
          </Route>
          <Route path="members" element={<GroupMembersPage />} />
          {/* SCR-22: homeroom teacher views a student's profile read only (the server checks the homeroom teacher). */}
          <Route path="members/:userId" element={<MemberProfilePage />} />
        </Route>
        {/* Split chat view: shell from FE-04, messages by FE-06 (Khanh); School Manager: teacher group only. */}
        {['chat', 'chat/:groupId'].map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute roles={['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT']}>
                <ChatPage />
              </ProtectedRoute>
            }
          />
        ))}
        {/* SCR-14 Teacher List */}
        <Route
          path="teachers"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TeacherListPage />
            </ProtectedRoute>
          }
        />
        {/* FE-10 timetable (Dung): SCR-27 management, UC-72 import, SCR-28/30 editor, SCR-29/45 view, SCR-57 teaching schedule */}
        <Route path="timetables" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><TimetableManagementPage /></ProtectedRoute>} />
        <Route path="school-events" element={<ProtectedRoute roles={['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT']}><SchoolEventsPage /></ProtectedRoute>} />
        <Route path="timetables/auto" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><TimetableAutoPage /></ProtectedRoute>} />
        <Route path="timetables/period-times" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><PeriodTimesPage /></ProtectedRoute>} />
        {/* School Manager settings (Dung, 21/11/2026; no SCR id yet) */}
        <Route path="school-settings" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><SchoolSettingsPage /></ProtectedRoute>} />
        <Route path="timetables/import" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><TimetableImportPage /></ProtectedRoute>} />
        <Route path="timetables/classes/:classId/edit" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><TimetableEditorPage /></ProtectedRoute>} />
        <Route path="timetables/classes/:classId/history" element={<ProtectedRoute roles={['SCHOOL_MANAGER']}><TimetableHistoryPage /></ProtectedRoute>} />
        <Route path="timetable" element={<ProtectedRoute roles={['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT']}><TimetableViewPage /></ProtectedRoute>} />
        <Route path="teaching-schedule" element={<ProtectedRoute roles={['TEACHER']}><TeachingSchedulePage /></ProtectedRoute>} />
        {/* FE-10 class calendar (Dung, It3): SCR-39 calendar, SCR-40 create, SCR-41 detail, SCR-42 update */}
        <Route path="calendar" element={<ProtectedRoute roles={['TEACHER', 'STUDENT', 'PARENT']}><ClassCalendarPage /></ProtectedRoute>} />
        <Route path="calendar/events/new" element={<ProtectedRoute roles={['TEACHER']}><CalendarEventFormPage /></ProtectedRoute>} />
        <Route path="calendar/events/:eventId" element={<ProtectedRoute roles={['TEACHER', 'STUDENT', 'PARENT']}><CalendarEventPage /></ProtectedRoute>} />
        <Route path="calendar/events/:eventId/edit" element={<ProtectedRoute roles={['TEACHER']}><CalendarEventFormPage /></ProtectedRoute>} />
        {/* UC-116 Import Teachers (above teachers/:teacherId) */}
        <Route
          path="teachers/import"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TeacherImportPage />
            </ProtectedRoute>
          }
        />
        {/* UC-114 Manage Departments */}
        <Route
          path="departments"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <DepartmentsPage />
            </ProtectedRoute>
          }
        />
        {/* SCR-15 Teacher Detail */}
        <Route
          path="teachers/:teacherId"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TeacherDetailPage />
            </ProtectedRoute>
          }
        />
        {/* SCR-17 Update Teacher */}
        <Route
          path="teachers/:teacherId/edit"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TeacherEditPage />
            </ProtectedRoute>
          }
        />
        {/* SCR-18 Homeroom Assignment (UC-19) */}
        <Route
          path="homeroom-assignments"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <HomeroomAssignmentPage />
            </ProtectedRoute>
          }
        />
        {/* SCR-19 Teaching Assignment (UC-18) */}
        <Route
          path="teaching-assignments"
          element={
            <ProtectedRoute roles={['SCHOOL_MANAGER']}>
              <TeachingAssignmentPage />
            </ProtectedRoute>
          }
        />
        {/* FE-13 System Administration (System Admin only) */}
        {[
          // The list of every account was dropped (23/11/2026): old links go to the student accounts.
          ['admin/accounts', <Navigate to="/admin/students" replace />],
          // Profile pages, one per account type (22/11/2026): list (UC-97), create (UC-95), import (UC-96).
          ...Object.keys(PROFILE_KINDS).flatMap((kind) => [
            [`admin/${kind}`, <AccountListPage key={kind} kind={kind} />],
            // System Admin accounts are never created from the UI (business rules §3): no create / import pages.
            ...(PROFILE_KINDS[kind].canCreate
              ? [
                  [`admin/${kind}/new`, <CreateAccountPage key={kind} kind={kind} />],
                  [`admin/${kind}/import`, <ProfileImportPage key={kind} kind={kind} />],
                ]
              : []),
          ]),
          ['admin/accounts/:id', <AccountDetailPage />], // UC-100, UC-101
          ['admin/accounts/:id/edit', <EditAccountPage />], // UC-99 username + the fields of the import file
          ['admin/settings', <SystemSettingsPage />], // UC-102
          ['admin/maintenance', <MaintenancePage />], // UC-103
        ].map(([path, page]) => (
          <Route key={path} path={path} element={<ProtectedRoute roles={['SYSTEM_ADMIN']}>{page}</ProtectedRoute>} />
        ))}
        {/* FE-13 for School Manager (23/11/2026): create (UC-95) and import (UC-96) student, teacher and parent
            accounts from their own lists (teachers import with FE-03's UC-116 page), edit email / phone (UC-99). */}
        {[
          ['students/new', <CreateAccountPage key="students" kind="students" />],
          ['students/import', <ProfileImportPage key="students" kind="students" />],
          ['teachers/new', <CreateAccountPage key="teachers" kind="teachers" />],
          ['parents/new', <CreateAccountPage key="parents" kind="parents" />],
          ['parents/import', <ProfileImportPage key="parents" kind="parents" />],
          ['accounts/:id/contact', <EditContactPage />],
        ].map(([path, page]) => (
          <Route key={path} path={path} element={<ProtectedRoute roles={['SCHOOL_MANAGER']}>{page}</ProtectedRoute>} />
        ))}
        <Route
          path="admin/password-reset-requests"
          element={
            <ProtectedRoute roles={['SYSTEM_ADMIN', 'SCHOOL_MANAGER']}>
              <PasswordResetRequestsPage />
            </ProtectedRoute>
          }
        />
        {/* FE-09 Notifications (Quoc): SCR-04 for every role, UC-68 for teachers */}
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="notifications/sent" element={<ProtectedRoute roles={['TEACHER']}><SentNotificationsPage /></ProtectedRoute>} />
        {/* FE-12 Attendance Management (Quoc) */}
        {[
          ['attendance', ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'], <AttendanceHome />], // SCR-52 / SCR-56, SCR-53..55
          ['attendance/stats', ['SCHOOL_MANAGER'], <AttendanceStatsPage />], // SCR-51 UC-94
          ['attendance/students/:studentId', ['SCHOOL_MANAGER', 'TEACHER'], <StudentAttendancePage />], // UC-92 from UC-93
        ].map(([path, roles, page]) => (
          <Route key={path} path={path} element={<ProtectedRoute roles={roles}>{page}</ProtectedRoute>} />
        ))}
        {/* FE-11 Grade Management */}
        {[
          ['grades/structure', ['SCHOOL_MANAGER'], <GradeStructurePage />], // SCR-25 UC-81, UC-82
          ['grades/control', ['SCHOOL_MANAGER'], <GradeControlPage />], // SCR-68 UC-86
          ['grades/history', ['SCHOOL_MANAGER'], <GradeHistoryPage />], // SCR-68 UC-87
          ['grades/entry', ['TEACHER'], <GradeEntryPage />], // SCR-44 UC-83, UC-84, UC-85
          ['grades/results', ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'], <GradeResultsPage />], // SCR-47 UC-88
          ['grades/semester-comments', ['TEACHER', 'SCHOOL_MANAGER'], <SemesterCommentsPage />], // SCR-94 UC-144 Nhận xét học kỳ (AI-assisted comments)
          // SCR-48 Class Ranking removed 23/11/2026 (Circular 22 does not compare students): old links go to the results.
          ['grades/ranking', ['SCHOOL_MANAGER', 'TEACHER', 'STUDENT', 'PARENT'], <Navigate to="/grades/results" replace />],
          ['grades/students/:studentId', ['SCHOOL_MANAGER', 'TEACHER'], <StudentResultsPage />], // SCR-47 UC-88
        ].map(([path, roles, page]) => (
          <Route key={path} path={path} element={<ProtectedRoute roles={roles}>{page}</ProtectedRoute>} />
        ))}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
