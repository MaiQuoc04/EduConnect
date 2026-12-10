# Permission matrix

Source: Report 3 section 4.4 (draft v1.3). Full = all records; Restricted (n) = see note n; No = no access. Checked against the **active role** (role switcher).

| Entity | Action | System Admin | School Manager | Homeroom Teacher | Teacher | Student | Parent |
|---|---|---|---|---|---|---|---|
| User account | Create / import / export | Full | Restricted (1, 20) | No | No | No | No |
| User account | Change login identifiers | Full | Restricted (24) | No | No | No | No |
| User account | Reset password, lock / unlock | Full | Restricted (1) | No | No | No | No |
| User account | Add a role (Thêm vai trò, UC-99, 24/11/2026) | Full | Restricted (25) | No | No | No | No |
| Password reset request | Send (Forgot Password screen, not signed in) | Full | Full | Full | Full | Full | Full |
| Password reset request | View (incl. the one-time password of accounts without email) | Full | Restricted (1) | No | No | No | No |
| Own account | Sign in, change password, change avatar, update address | Full | Full | Full | Full | Full | Full |
| Own account | Switch the active role (UC-117, accounts with several roles) | Full | Full | Full | Full | Full | Full |
| Own parent profile | Update occupation | No | No | No | No | No | Full |
| Linked child's profile | View (read only) | No | No | No | No | No | Restricted (7) |
| System settings, maintenance banner | View / change | Full | No | No | No | No | No |
| Student / Parent / Teacher profile | View / update | No | Full | Restricted (2) | Restricted (2) | No | No |
| Parent–student link | Link / unlink / import | No | Full | No | No | No | No |
| Enrollment | Transfer / promote | No | Full | No | No | No | No |
| Teaching / homeroom assignment | Assign | No | Full | No | No | No | No |
| Department (tổ chuyên môn) and its subjects | Create / rename / delete (UC-114) | No | Full | No | No | No | No |
| Teacher list | Export to Excel (UC-115) | No | Full | No | No | No | No |
| School year, semester, subject, class type | Create / update / close (reopen a semester) | No | Full | No | No | No | No |
| Class group | Create / import | No | Full | No | No | No | No |
| Class group | View list, detail, members | No | Full (3) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Class group | Add a missing member of the class (17/11/2026) | No | Full | No | No | No | No |
| Class group | Remove a member (17/11/2026: nobody – membership follows the class) | No | No | No | No | No | No |
| Student nickname | Set | No | No | Restricted (5) | No | No | No |
| Team | Create | No | No | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Team | Leave (own membership) | No | No | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Team | Rename (any member, 15/11/2026) | No | No | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Team | Hand the leadership over (team leader only, 15/11/2026) | No | No | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Team | Add / remove members (team leader only, 17/11/2026) | No | No | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Group feed post | View / create / comment / react | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Group feed post | Edit / delete own | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Group feed post | Pin / hide / unhide / approve / reject (never a post stopped by the community standards check – `BLOCKED` posts are seen by their author only, 27/11/2026) | No | Restricted (6) | Restricted (5) | No | No | No |
| Group feed | Turn post approval on / off | No | Restricted (6) | Restricted (5) | No | No | No |
| Group feed comment | Delete | No | Restricted (6) | Restricted (16) | Restricted (16) | Restricted (16) | Restricted (16) |
| Group feed comment | Like (UC-129, 19/11/2026) | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Group feed comment | Report (UC-130, 19/11/2026; not the group moderator) | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Group feed comment | Handle reports – delete / dismiss (UC-131, 19/11/2026) | No | Restricted (6, 31) | Restricted (5) | No | No | No |
| Group / team chat | Send / read | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Private message | Send / read | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Chat message | Reply / react | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Chat message | Delete for everyone | No | Restricted (19) | Restricted (19) | Restricted (19) | Restricted (19) | Restricted (19) |
| Chat message | Delete for me | No | Restricted (6) | Restricted (4) | Restricted (4) | Restricted (4) | Restricted (4) |
| Conversation | Hide from own list (UC-132, 20/11/2026) | No | Restricted (23) | Restricted (23) | Restricted (23) | Restricted (23) | Restricted (23) |
| Extracurricular event | Create / update / cancel / export list | No | No | Restricted (5) | No | No | No |
| Extracurricular event | View | No | No | Restricted (5) | No | Restricted (4) | Restricted (4) |
| Extracurricular event | Register / cancel child | No | No | No | No | No | Restricted (7) |
| School post | Create / update / delete / pin | No | Full | No | No | No | No |
| School post | View | No | Full | Restricted (8) | Restricted (8) | Restricted (8) | Restricted (8) |
| School post (announcement) | React / comment | No | Full | Restricted (15) | Restricted (15) | Restricted (15) | Restricted (15) |
| School post comment | Delete | No | Full | Restricted (17) | Restricted (17) | Restricted (17) | Restricted (17) |
| School post comment | Like (UC-121) | No | Full | Restricted (15) | Restricted (15) | Restricted (15) | Restricted (15) |
| School post comment | Report (UC-119) | No | No | Restricted (22) | Restricted (22) | Restricted (22) | Restricted (22) |
| Reported comment | View queue, delete comment, dismiss reports (UC-120) | No | Full (31) | No | No | No | No |
| Chat message | Report (UC-135, 25/11/2026) | No | Restricted (26) | Restricted (26) | Restricted (26) | Restricted (26) | Restricted (26) |
| Reported chat message | View queue, read the chat around it, hide / keep (UC-136, 25/11/2026) | No | Restricted (27) | No | No | No | No |
| Moderation violation | View statistics, history of a person, by class; export (UC-137, 25/11/2026) | No | Full | No | No | No | No |
| Moderation violation | View one piece of its content (UC-137) | No | Restricted (28) | No | No | No | No |
| Hidden comment / message | Unhide (UC-138, 25/11/2026) | No | Restricted (29) | No | No | No | No |
| Moderation rule | Add / edit / turn off / delete / try a sentence (UC-139, 25/11/2026) | No | Full | No | No | No | No |
| Activity log of content reads (moderation) | View, in the database (no screen) | Restricted (30) | No | No | No | No | No |
| Class timetable | Create / import / update | No | Full | No | No | No | No |
| Class timetable | View | No | Full | Restricted (4) | Restricted (4) | Restricted (7) | Restricted (7) |
| Period times | Configure (UC-122) | No | Full | No | No | No | No |
| Automatic scheduling | Run / apply (UC-123) | No | Full | No | No | No | No |
| School settings (period limits, class size, attendance edit deadline) | View / change (UC-133) | No | Full | No | No | No | No |
| Timetable history | View / export (UC-124) | No | Full | No | No | No | No |
| School calendar | Create / update / delete (UC-126) | No | Full | No | No | No | No |
| School calendar | View (UC-127) | No | Full | Full | Full | Restricted (21) | Restricted (21) |
| Teaching schedule | View | No | No | Restricted (9) | Restricted (9) | No | No |
| Any teacher's teaching schedule | Look up (UC-125) | No | Full | No | No | No | No |
| Class calendar event | Create / update / delete | No | No | Restricted (10) | Restricted (10) | No | No |
| Class calendar event | View | No | No | Restricted (8) | Restricted (8) | Restricted (8) | Restricted (8) |
| Grade structure | Configure / copy | No | Full | No | No | No | No |
| Grade | Enter / import / finalize | No | No | Restricted (11) | Restricted (11) | No | No |
| Grade | Unlock, view change history | No | Full | No | No | No | No |
| Grade, academic level | View | No | Full (view only) | Restricted (12) | Restricted (12) | Restricted (7) | Restricted (7) |
| Grade book | Export to Excel | No | Full | Restricted (12) | Restricted (12) | No | No |
| Subject comment (UC-143) | Write, ask a suggestion | No | No | Restricted (11) | Restricted (11) | No | No |
| Subject comment (UC-143) | View | No | Full | Restricted (12) | Restricted (12) | No | No |
| Semester comment (UC-144) | Generate / write / approve / send | No | No | Restricted (34) | No | No | No |
| Semester comment (UC-144, UC-145) | View | No | Full | Restricted (34) | Restricted (12) | Restricted (35) | Restricted (35) |
| Attendance | Take / edit same day | No | No | Restricted (13) | Restricted (13) | No | No |
| Attendance | Edit after the day | No | Full | Restricted (14) | No | No | No |
| Attendance | View | No | Full | Restricted (12) | Restricted (12) | Restricted (7) | Restricted (7) |
| Attendance email to the family (UC-141) | Send, view results | No | Full | Restricted (32) | Restricted (32) | No | No |
| Attendance statistics (school-wide, UC-94) | View / export | No | Full | No | No | No | No |
| Class attendance report (UC-93) | View / export | No | Full | Restricted (12) | Restricted (12) | No | No |
| Notification | View | Full | Full | Full | Full | Full | Full |
| Important notification email (UC-142) | Receive (automatic, no action) | No | No | No | No | Restricted (33) | Restricted (33) |
| Notification read status | View | No | No | Restricted (18) | Restricted (18) | No | No |

Notes:

1. Student, parent and teacher accounts only (not System Admin or School Manager accounts).
2. Name and class only, inside groups they belong to; phone number and email visible to teachers and School Manager only.
3. Lists and members only; School Manager does not see class feeds or chats (one deliberate exception through a report or
   a violation: notes 27 and 28, business rules §17).
4. Only the classes, groups and teams the user belongs to.
5. Only the class they are homeroom teacher of. (Until 17/11/2026 the homeroom teacher could also add and remove members of the class groups; since then nobody removes anyone from them and only the School Manager adds missing people of the class.)
6. School-wide teacher group only.
7. Own data, or the selected child's data.
8. Within the audience chosen by the author.
9. Own teaching schedule only.
10. Teacher: events of their own subjects in classes they teach; homeroom teacher also general events of their class; only the creator updates or deletes.
11. Assigned class and subject only; not after finalizing until School Manager unlocks.
12. Classes they teach (homeroom: also their whole class).
13. Periods they teach, until 23:59 the same day.
14. Their class only; switch between excused and unexcused absence, until the semester is closed.
15. Announcements within the audience chosen by the author; news posts are view only.
16. Own comments and any comment on their own posts; homeroom teacher: any comment in their class groups.
17. Own comments only.
18. Notifications about items they created: class events and extracurricular activities (lead, 18/11/2026: school
    announcements are general news, so no read status for the School Manager).
19. Own messages only, within the time limit (`chat.delete_for_everyone_minutes`), in chats the user may send in (notes 4 and 6).
20. Since 23/11/2026 (supervisor's request): create (UC-95), import (UC-96) and export (UC-98) student, teacher and
    parent accounts from their own lists, with FE-13's pages and checks (teachers: import UC-116, export UC-115). Until
    then teacher import only (UC-116, agreed 07/11/2026). School Manager is the one who manages these accounts day to
    day; System Admin helps and is the only one who manages School Manager and System Admin accounts.
21. Whole-school dates and the dates of the grades of their own (or their children's) classes being studied.
22. Comments of other people on announcements they can see; one report per comment (UC-119, added 18/11/2026).
23. Own 1-1 chats and teams only, in their own list; the class groups and the teacher group cannot be hidden. Nobody else sees a change.
24. Email and phone number of student, teacher and parent accounts (UC-99, 23/11/2026, supervisor's request); the
    username stays System Admin only. System Admin account pages (FE-13, 22–23/11/2026): System Admin sees, creates,
    imports and exports every type except System Admin accounts (listed, edited, locked, reset, never created:
    `npm run seed:admin`) and edits only the fields of the import file (UC-99). School business data (classes, parent
    links, subjects, assignments) stays School Manager only.
25. Teacher or Parent only, added to a teacher or parent account that does not have the School Manager role
    (24/11/2026, business rules §1). Since 29/11/2026 only Teacher and Parent combine, for the System Admin too (no
    longer School Manager). Student, System Admin and School Manager accounts take no other role; roles are never removed.
26. Someone else's message in a chat the user is an active member of (notes 4 and 6); not a system line, a message
    deleted for everyone or hidden; once per person; the sender never learns who reported (business rules §17).
27. Every message report. Reads the reported message alone (not logged), and the 6 messages before and after it only
    after giving a reason (logged, `CHAT_CONTEXT_VIEW` with the reason) – never more of the chat (27/11/2026); both
    only while the message has a pending report and only that chat. Every School Manager sees, on a handled report,
    the decision and every view of the messages around it (who, when, reason). No other chat API is opened to the
    School Manager. A "Cần được hỗ trợ" report needs a
    "Kết quả hỗ trợ" (business rules §17). A message its sender recalled after the report stays readable to the School
    Manager only while its report is open, and the decision is "Xác nhận vi phạm" / "Không vi phạm" (27/11/2026); the
    same holds for a comment its author deleted after the report, for the moderator of that comment only (notes 5, 6,
    31) – never for a School Manager on a class group comment.
28. One piece, logged (`MODERATION_ITEM_VIEW`): any violation found by the automatic check; a violation decided from
    reports only when the School Manager handles those reports (school post comments, chat messages, comments of the
    teacher group) – not comments of class, student or parent groups (decided by the homeroom teacher).
29. Violations found by the automatic check (`AUTO`) that are still active, with a required reason; never a violation
    decided from reports.
30. The System Admin reads the log of these reads (who, when, which report or violation, the reason given) but never
    the content (business rules §13, §17).
31. Where (27/11/2026, FE-08 Anh): the School Manager handles every report it may act on from "Quy chuẩn cộng đồng" –
    tab "Báo cáo tin nhắn" (note 27) and tab "Báo cáo bình luận" (school post comments and teacher group comments,
    never a class, student or parent group). The School Manager's menu has no "Báo cáo bình luận" / "Báo cáo bình luận
    nhóm" item; their old links lead to the tab. The homeroom teacher keeps "Báo cáo bình luận nhóm"
    (/group-comment-reports) and never opens "Quy chuẩn cộng đồng". Client only: the APIs and their checks are unchanged.
32. Send (10/12/2026, business rules §12): only on a sheet the user may save at that moment (subject teacher: note 13;
    homeroom teacher: note 14, also until the school year ends). View the results: whoever can view that sheet (note 12).
33. Receive (10/12/2026, business rules §9, UC-142): automatic, as a student or a parent who receives one of the five
    notifications listed there and has an email; nobody sends it by hand and there is nothing to view.
34. The class they are the current homeroom teacher of (`classes.homeroom_teacher_id`), only once every grade book of
    the semester is finalized (10/12/2026, business rules §11, AI-assisted comments). The School Manager reads every
    class, read only.
35. Own data, or the selected child's data (note 7): only comments that were sent. Teachers of the student's class (note 12) also see the sent comments on the student's academic results
    (`studentComments`, corrected 10/12/2026).
