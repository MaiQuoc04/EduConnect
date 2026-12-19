# Use cases (UC-01..UC-145, UC-89 and UC-125 removed) – numbering after the 20/10/2026 database review

UC-117..UC-128 (added 18/11/2026 by the lead): features already built in the code that had no use case yet; each is
listed under its feature below. UC-129..UC-131 (added 20/11/2026 by the lead): the group feed comment likes and
reports merged on 19/11/2026 (FE-05, Khanh; business rules §5). UC-132 (proposed by Khanh, approved by the lead 20/11/2026):
hide a 1-1 chat or a team from one's own conversation list (FE-06; business rules §6). UC-133 (added 24/11/2026 by the
lead): the School Manager settings page merged on 24/11/2026 (FE-10, Dung; screen SCR-86). UC-134..UC-139 (added
25/11/2026, FE-08 Anh): community standards – automatic content check, message reports, violation statistics, unhide
and rules (business rules §17; screens SCR-87..SCR-93); listed under FE-08 with the sub-feature "Community Standards".
UC-140 (FE-02 Anh, used in the code since 30/11/2026; row added 10/12/2026 by the lead): record / undo a student
leaving (business rules §4). UC-141 (added 10/12/2026 by the lead, FE-12 Quoc): email chosen students and their
parents the attendance of a period with their semester figures (business rules §12; on the existing sheets SCR-52,
SCR-56, SCR-57). UC-142 (added 10/12/2026 by the lead, FE-09 Quoc): the class event reminder and the four
extracurricular activity notifications are also emailed to the students and parents who receive them (business
rules §9; no screen). UC-143..UC-145 (added 10/12/2026 by the lead): AI-assisted teacher comments merged on
08/12/2026 (FE-11, built by Khanh; business rules §11 "AI-assisted comments"; screens SCR-44, SCR-47, SCR-94).

Source: Report 3 section 4.2 (draft v1.3). Actor "User" = any signed-in account. "Homeroom Teacher" is not a role: it is a Teacher who is `classes.homeroom_teacher_id` of that class.

## FE-01 Personal Account

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-01 | Sign In | User | Authentication | Sign in with email, phone number or username and a password; temporary sign-in lock after 5 failed attempts; forced password change at first sign-in. |
| UC-02 | Reset Forgotten Password | User, Email Service | Password Management | Receive an OTP by email, verify it and set a new password. Or send a reset request (sign-in name + full name must match): the system resets the password at once and emails it, or, without an email, shows it to System Admin / School Manager. |
| UC-03 | Sign Out | User | Authentication | End the current session. |
| UC-04 | View Profile | User | Personal Profile | View personal, school, class and role information. |
| UC-05 | Change Password | User | Password Management | Change the current password following the password rules (current password asked, except in the forced change right after signing in with a temporary password). |
| UC-06 | Change Avatar | User | Personal Profile | Upload or replace the profile picture. |
| UC-107 | Update Address | User | Personal Profile | Update or clear one's own address, the only profile field users edit themselves (added 28/10/2026). |
| UC-108 | Update Occupation | Parent | Personal Profile | Update or clear one's own occupation (added 29/10/2026). |
| UC-109 | View Child Profile | Parent | Personal Profile | View the profile of a linked child: personal, school and class information, read only (added 01/11/2026). |
| UC-117 | Switch Active Role | User | Authentication | An account with several roles switches the active role from the header; menus, home screen and permissions follow the chosen role (added 18/11/2026). |

## FE-02 Student Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-07 | View Student List | School Manager | Student Records | Search and filter students by class and status. Graduated students (business rules §4, 07/12/2026) are not “without a class”: they are listed after the students with a class with their last grade-12 class and year, and have their own filter “Đã ra trường”. |
| UC-08 | View Student Detail | School Manager | Student Records | View a student's profile, class history and linked parents. |
| UC-09 | Update Student | School Manager | Student Records | Update a student's profile, address included (not login identifiers). |
| UC-10 | Transfer Student | School Manager | Enrollment Changes | Move a student to another class of the same school year and the same grade. |
| UC-11 | Promote Students | School Manager | Enrollment Changes | Enroll students of the previous school year into classes of the new one (next grade or the same grade when repeating); the only way a previous-year student enters a new year's class; old class groups become read-only. From a grade-12 class (07/12/2026) only the students who stay in grade 12 or do not continue (“Nghỉ học”, recorded as leaving) are chosen; the others graduate when the school year ends, with nothing to do (business rules §4 “Graduated”). A grade-12 student who failed the graduation exam and repeats stays in grade 12; “Nghỉ học” is only for students who quit or move school. In every grade the UC-140 choice is named “Nghỉ học” (was “Không lên lớp”) and takes effect as soon as the promotion is confirmed (07/12/2026, Anh). |
| UC-12 | View Student's Parents | School Manager | Parent Linking | View the parents linked to a student. |
| UC-13 | Link / Unlink Parent–Student | School Manager | Parent Linking | Link or unlink a parent and a student (at most 2 parents per student), from the student or the parent side. |
| UC-14 | Import Parent–Student Links | School Manager | Parent Linking | Link parents and students in bulk from a file (student code, parent phone, relationship), with a preview; valid rows are saved, invalid ones listed (same pattern as UC-96). |
| UC-140 | Record / Undo Student Leaving | School Manager | Enrollment Changes | Record that a student stops studying (“Nghỉ học”, reason optional, kept in the activity log): the enrollment of that school year becomes `DROPPED` at once, the student leaves the class groups and teams, the parents leave the general and parent groups, the student is off the attendance list from that day; the account is not locked. Done from the student detail (“Ghi nhận nghỉ học”, SCR-08) or as the “Nghỉ học” choice of a promotion (UC-11, SCR-11). Undo (“Huỷ ghi nhận nghỉ học”) reopens the enrollment and the class group memberships (not teams), refused while the student studies in another class of that year. A graduated student's grade-12 row cannot be recorded as leaving (business rules §4; used in the code since 30/11/2026, row added 10/12/2026). |

## FE-03 Teacher Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-15 | View Teacher List | School Manager | Teacher Records | Search and filter teachers. |
| UC-16 | View Teacher Detail | School Manager | Teacher Records | View a teacher's profile and teaching assignments. |
| UC-17 | Update Teacher | School Manager | Teacher Records | Update a teacher's profile (not login identifiers). |
| UC-18 | Assign Teaching Classes & Subjects | School Manager | Teaching Assignment | Assign a teacher to (class, subject) pairs for a date range (start today or later, end by default the end of the school year; history kept); one teacher per pair at a time; reassign when a teacher is locked (date ranges added 07/11/2026). |
| UC-19 | Assign Homeroom Teacher | School Manager | Teaching Assignment | Designate one homeroom teacher per class per school year. |
| UC-114 | Manage Departments | School Manager | Teacher Records | Create, rename and delete departments (tổ chuyên môn) and choose the subjects of each; a subject belongs to at most one department (added 07/11/2026). |
| UC-115 | Export Teacher List | School Manager | Teacher Records | Download the teacher list with the current filters as an Excel file (added 07/11/2026). |
| UC-116 | Import Teachers | School Manager | Teacher Records | Create teacher accounts from a file with a preview, same template and checks as UC-96 (added 07/11/2026). |

## FE-04 Class & Group Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-20 | Manage School Years | School Manager | Academic Year & Subject Setup | Create and update school years. |
| UC-21 | Manage Semesters | School Manager | Academic Year & Subject Setup | Create the two semesters of a school year, close a semester (closing ends attendance corrections) and reopen a closed one. |
| UC-22 | View Subject List | School Manager | Academic Year & Subject Setup | List the school's subjects. |
| UC-23 | View Subject Detail | School Manager | Academic Year & Subject Setup | View a subject and where it is taught. |
| UC-24 | Create Subject | School Manager | Academic Year & Subject Setup | Add a subject. |
| UC-25 | Update Subject | School Manager | Academic Year & Subject Setup | Update a subject. |
| UC-26 | Manage Class Types | School Manager | Academic Year & Subject Setup | Define class types (each for one grade, at least one grade required) and, for each school year, their subjects and periods per week; subjects lock once grades exist. Every subject weight is 1 (not shown). |
| UC-27 | Import Class List | School Manager | Class Groups | Import classes and their students (accounts must exist; only students not studying in a class of the previous school year); automatically creates the general, student and parent groups of each class. |
| UC-28 | Create Class Group | School Manager | Class Groups | Create a class manually (its three groups are created too) and add students not studying in a class of the previous school year nor this year, also to an existing class (class size: above the recommended size – default 45 – only after a confirmation, never above the hard cap – default 55; both School Manager settings, UC-133, business rules §4, 27/11/2026). |
| UC-29 | View Group List | Teacher, Student, Parent, School Manager | Class Groups | View the groups the user belongs to (School Manager: all class groups, without their feeds or chats). |
| UC-30 | View Group Detail | Teacher, Student, Parent, School Manager | Class Groups | View a group's information. |
| UC-31 | View Group Members | Teacher, Student, Parent, School Manager | Class Groups | View the members of a group. |
| UC-32 | Add Group Member | School Manager, Team Leader | Class Groups | Class groups: the School Manager adds people of the class who are missing (e.g. a student who transferred in). Teams: the leader adds people of the team's class (teacher team: teachers) – "A đã thêm B vào nhóm" (17/11/2026). |
| UC-33 | Remove Group Member | Team Leader | Class Groups | Teams only: the leader removes another member – "A đã xoá B khỏi nhóm". Nobody removes anyone from the three class groups; their members follow the class (17/11/2026). |
| UC-34 | Set Student Nickname | Homeroom Teacher | Class Groups | Set a nickname shown only inside that class. |
| UC-35 | Create Team Chat | Teacher, Student, Parent | Teams | Create a chat-only team with members of one class; a teacher can also create a teacher team with teachers of the school (no class). Members can leave it later (the last one leaving closes it); after creation only the team leader adds and removes members (3–55 people, only in a class of the current school year; business rules §4, Khanh 17/11/2026; row corrected 10/12/2026). The creator is the team leader, who hands the leadership over (at any time, and before leaving while others remain); any member can rename the team; leaving, renaming and handing over show as system lines in the team chat (15/11/2026). |

## FE-05 Group Feed

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-36 | View Group Feed | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | View the feed of a class general group or the teacher group. |
| UC-37 | View Post Detail | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | View a post with its comments and reactions. |
| UC-38 | Create Post | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | Create a post; it waits for approval when approval applies. Its text is checked against the community standards (moderator's posts excepted): a match is saved as BLOCKED, seen by the author only (business-rules §5, §17; 27/11/2026). |
| UC-39 | Edit Own Post | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | Edit one's own post. Every saved edit is checked too: a match makes it BLOCKED; a BLOCKED post edited clean is posted as a new post (business-rules §5, §17; 27/11/2026). |
| UC-40 | Delete Own Post | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | Delete one's own post. |
| UC-41 | Comment on Post | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | Comment on a post. |
| UC-42 | Delete Comment | Teacher, Student, Parent, School Manager | Posting & Interaction | Delete one's own comment, or any comment on one's own post (group posts and school announcements). |
| UC-43 | React to Post | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | React to a post. |
| UC-44 | Pin / Unpin Post | Homeroom Teacher (class), School Manager (teacher group) | Moderation | Pin or unpin a post. |
| UC-45 | Hide Post / Delete Comment | Homeroom Teacher (class), School Manager (teacher group) | Moderation | Hide an inappropriate post, or delete any comment in the group. |
| UC-46 | Approve / Reject Post | Homeroom Teacher (class), School Manager (teacher group) | Moderation | Approve or reject pending posts. |
| UC-118 | Turn Post Approval On / Off | Homeroom Teacher (class), School Manager (teacher group) | Moderation | Turn post approval on or off for the group feed from the group detail screen; approval is on by default (added 18/11/2026). |
| UC-129 | Like Group Post Comment | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | Like or unlike a comment on a live post of the group feed (one like per person, no notification). |
| UC-130 | Report Group Post Comment | Teacher, Student, Parent, School Manager (teacher group) | Posting & Interaction | Report another member's comment with a reason (note required for "other"; since 25/11/2026 also "Cần được hỗ trợ", with the help line shown to the reporter, business rules §17); not the group moderator, not the moderator's own comments, once per person; the reporter stays anonymous. |
| UC-131 | Handle Group Comment Reports | Homeroom Teacher (class), School Manager (teacher group) | Moderation | Review the reported comments of one's groups ("Báo cáo bình luận nhóm") and delete the comment (its author is notified) or dismiss the reports. Since 25/11/2026: "Cần được hỗ trợ" reports come first and need a "Kết quả hỗ trợ"; when every report is one, only "Ghi nhận" (keep) is possible; a deletion is counted as a violation (business rules §17). |

## FE-06 Messaging

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-47 | Chat in Group | Teacher, Student, Parent, School Manager (teacher group) | Group & Team Chat | Send and receive real-time messages in a group or team. |
| UC-48 | View Conversation List | Teacher, Student, Parent, School Manager | Private Messaging | View group, team and private conversations; the menu shows the total number of unread messages (20/11/2026). |
| UC-49 | Send Private Message | Teacher, Student, Parent, School Manager (teacher group) | Private Messaging | Search a member within one's classes (School Manager: within the teacher group) and chat one-to-one. |
| UC-110 | Reply to Message | Teacher, Student, Parent, School Manager (teacher group) | Message Actions | Answer a message with a quote of it; clicking the quote goes to the original (added 07/11/2026). |
| UC-111 | React to Message | Teacher, Student, Parent, School Manager (teacher group) | Message Actions | Add, change or remove one's reaction from a fixed set of six; see who reacted (added 07/11/2026). |
| UC-112 | Insert Emoji | Teacher, Student, Parent, School Manager (teacher group) | Message Actions | Choose an emoji from a list while writing a message (added 07/11/2026). |
| UC-113 | Delete Message | Teacher, Student, Parent, School Manager (teacher group) | Message Actions | Delete one's own message for everyone within the time limit, or any visible message for oneself (added 07/11/2026). |
| UC-132 | Hide Conversation | Teacher, Student, Parent, School Manager | Private Messaging | Hide a 1-1 chat or a team from one's own conversation list until something new happens in it; class groups and the teacher group cannot be hidden (added 20/11/2026). |

## FE-07 Extracurricular Event Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-50 | Create Event | Homeroom Teacher | Event Posts | Post an extracurricular event in the class feed with a registration deadline. |
| UC-51 | Update Event | Homeroom Teacher | Event Posts | Update an event. |
| UC-52 | Cancel Event | Homeroom Teacher | Event Posts | Cancel an event and notify registered parents. |
| UC-53 | View Event Detail | Homeroom Teacher, Student, Parent | Event Posts | View an event and its registration status. |
| UC-54 | Register Child for Event | Parent | Registration | Register a selected child before the deadline. |
| UC-55 | Cancel Child Registration | Parent | Registration | Cancel a child's registration before the deadline. |
| UC-56 | View Registration List | Homeroom Teacher | Registration List | View registered students. |
| UC-57 | Export Registration List | Homeroom Teacher | Registration List | Export the registration list to Excel. |

## FE-08 School Feed

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-58 | View School Feed & News | Teacher, Student, Parent, School Manager | Feed & News View | View school posts and news addressed to the user. |
| UC-59 | View School Post Detail | Teacher, Student, Parent, School Manager | Feed & News View | View a school post. |
| UC-60 | Create School Post | School Manager | School Announcements | Create an announcement or news post and choose its audience. |
| UC-61 | Update School Post | School Manager | School Announcements | Update a school post. |
| UC-62 | Delete School Post | School Manager | School Announcements | Delete a school post. |
| UC-63 | Pin / Unpin School Post | School Manager | School Announcements | Pin or unpin a school post. |
| UC-64 | React to School Post | Teacher, Student, Parent, School Manager | Feed Interaction | React to a school announcement (news posts are view only). |
| UC-65 | Comment on School Post | Teacher, Student, Parent, School Manager | Feed Interaction | Comment on a school announcement (news posts are view only). |
| UC-66 | Delete School Post Comment | School Manager | School Announcements | Delete an inappropriate comment on a school announcement. |
| UC-119 | Report School Post Comment | Teacher, Student, Parent | Feed Interaction | Report someone else's comment on a school announcement with a reason (inappropriate language, harassment, spam, false information, other with a note, and since 25/11/2026 "Cần được hỗ trợ" – the reporter is shown where to get help at once and every School Manager is notified at once, business rules §17); one report per person per comment; the author never learns who reported (added 18/11/2026). |
| UC-120 | Handle Comment Reports | School Manager | School Announcements | Review the queue of reported comments (pending / handled) and either delete the comment (its author is notified) or dismiss the reports (the comment stays); one decision closes every report of that comment (added 18/11/2026). Since 25/11/2026: "Cần được hỗ trợ" reports come first and need a "Kết quả hỗ trợ"; when every report is one, only "Ghi nhận" (keep) is possible; a deletion is counted as a violation (business rules §17). |
| UC-121 | Like School Post Comment | Teacher, Student, Parent, School Manager | Feed Interaction | Like or unlike a comment on a school announcement (added 18/11/2026). |
| UC-134 | Check Content When Sent | System | Community Standards | Every comment and chat message is checked against the School Manager's rules when it is sent; a match is saved hidden at once (only its author still sees it), recorded as a violation and its author is notified with the category, never the content. Self-harm content has no rule (added 25/11/2026, business rules §17). |
| UC-135 | Report Chat Message | Teacher, Student, Parent, School Manager | Community Standards | An active member of a chat reports someone else's message with a reason (inappropriate language, harassment, spam, false information, "Cần được hỗ trợ", other with a note); not one's own, a system line, a deleted or hidden message; once per person; the sender never learns who reported (added 25/11/2026). |
| UC-136 | Handle Message Reports | School Manager | Community Standards | Review the queue of reported messages ("Cần được hỗ trợ" first), read the reported message alone and, after giving a reason, the 6 messages before and after it – never more (each such view logged; changed 27/11/2026), then hide the message or keep it; handled reports show the decision and every view of the messages around it; a "Kết quả hỗ trợ" is required for "Cần được hỗ trợ" reports (added 25/11/2026). |
| UC-137 | View Violation Statistics | School Manager | Community Standards | Filter and list the people with violations (totals by category, source, way found, trend against the previous period), export them to Excel, view violations by class and the history of one person, and open exactly one piece of content of a violation (logged); no content in the lists (added 25/11/2026). |
| UC-138 | Unhide Content | School Manager | Community Standards | Show again a comment or message hidden by the automatic check, with a required reason; the violation stops counting and its rules count one wrong hit; the author is notified; violations decided from reports cannot be unhidden (added 25/11/2026). |
| UC-139 | Manage Moderation Rules | School Manager | Community Standards | Add, edit, turn off and delete the words and phrases of the automatic check, see how often each matched and was unhidden, and try a sentence; changes apply at once and are logged (added 25/11/2026). |

## FE-09 Notifications

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-67 | View Notifications | User | In-app Notifications | View notifications, mark them as read and open the source item. |
| UC-68 | View Notification Read Status | Teacher | In-app Notifications | See who has not yet read the notifications about a class event or an extracurricular activity one created, in order to remind them (School Manager / school announcements removed by the lead 18/11/2026). |
| UC-69 | Send Event Reminders | Scheduler | Scheduled Reminders | Send a reminder 1 day before a class event to everyone who can see it. |
| UC-142 | Email Important Notifications | Scheduler, Email Service | In-app Notifications | Email the class event reminder and the extracurricular notifications (new activity, registration deadline close, activity changed, activity cancelled) to the students and parents who receive them and have an email, automatically after the notification is created; no setting, no record of each email, a failure is only logged on the server (added 10/12/2026). |

## FE-10 Schedule Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-70 | View Timetable Management | School Manager | Class Timetable | View all class timetables. |
| UC-71 | Create Class Timetable | School Manager | Class Timetable | Enter a class timetable. |
| UC-72 | Import Class Timetable | School Manager | Class Timetable | Import timetables from a file, checking clashes and teaching assignments. |
| UC-73 | Update Class Timetable | School Manager | Class Timetable | Update a timetable; changes appear at once in class and teacher views. |
| UC-74 | View Class Timetable | Teacher, Student, Parent | Class Timetable | View a class timetable (parent selects a child first). |
| UC-75 | View Teaching Schedule | Teacher | Teaching Schedule | View the schedule built automatically from teaching assignments. |
| UC-76 | View Class Calendar | Teacher, Student, Parent | Class Calendar Events | View class events by day; events appear automatically for their audience. |
| UC-77 | View Calendar Event Detail | Teacher, Student, Parent | Class Calendar Events | View a class event. |
| UC-78 | Create Calendar Event | Teacher | Class Calendar Events | Create a class event for one's own subject (homeroom teacher: also general class events) and choose its audience. Test = 1–2 lessons of its subject; parent / class meeting = homeroom teacher, outside lessons (business rules §10, approved by the lead 30/11/2026). |
| UC-79 | Update Calendar Event | Teacher (event creator) | Class Calendar Events | Update one's own event. |
| UC-80 | Delete Calendar Event | Teacher (event creator) | Class Calendar Events | Delete one's own event. |
| UC-122 | Configure Period Times | School Manager | Class Timetable | Set the start of each session, one length for every period and the break after each period (short breaks and recess, 0–30 minutes – added 29/11/2026); every timetable, past weeks included, shows the new times (added 18/11/2026). |
| UC-123 | Schedule Automatically | School Manager | Class Timetable | Make a draft of teaching assignments and / or class timetables for a semester that follows the hard and soft scheduling rules, review it and apply it; nothing is saved before applying (added 18/11/2026). |
| UC-133 | Configure School Settings | School Manager | Class Timetable | Set the school-wide values used by other features: the school-wide period limits (most periods a teacher teaches a week, most periods a class has a day and a week – replaced the teacher norms 26/11/2026; most periods of one subject a week and the class size – recommended size and hard cap – added 27/11/2026) and the time until which a subject teacher can edit the attendance of the day (default 23:59); every change is logged (added 24/11/2026). |
| UC-124 | View Timetable History | School Manager | Class Timetable | View every saved timetable of a class (who saved it and when, dates still in force, what replaced it, periods held) and export the history to CSV (added 18/11/2026). |
| UC-125 | Look Up Teacher Schedule | School Manager | Teaching Schedule | **Removed 24/11/2026** (duplicated the weekly teaching schedule on Teacher Detail, UC-16 / SCR-15; the lookup on SCR-19 and its endpoint are gone; removal confirmed by the lead 10/12/2026). |
| UC-126 | Manage School Calendar | School Manager | School Calendar | Add, edit and delete school-wide dates (title, start, optional end, venue, note) for the whole school or one grade (added 18/11/2026). |
| UC-127 | View School Calendar | Teacher, Student, Parent, School Manager | School Calendar | View upcoming and past school dates; students and parents see whole-school dates and those of their (children's) grades; the next dates also show on the school feed and in the class calendar (added 18/11/2026). |

## FE-11 Grade Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-81 | Configure Grade Structure | School Manager | Grade Structure | Set weighted grade components per subject, grade level and semester, including how many scores each component has; locked once the semester has grades. |
| UC-82 | Copy Grade Structure | School Manager | Grade Structure | Copy semester 1 to semester 2, or one subject to one or several others at once, as independent copies. |
| UC-83 | Enter Grades | Teacher | Grade Entry | Enter grades for an assigned class and subject. |
| UC-84 | Import Grades | Teacher | Grade Entry | Import grades from a file for an assigned class and subject; the scores go into the grid unsaved until the teacher saves. |
| UC-85 | Finalize Grades | Teacher | Grade Entry | Finalize the grades of a class, subject and semester, which locks them. |
| UC-86 | Unlock Grades | School Manager | Grade Control | Unlock finalized grades of a class, subject and semester. |
| UC-87 | View Grade Change History | School Manager | Grade Control | View who changed which grade and when. |
| UC-88 | View Grades | Teacher, Student, Parent, School Manager | Academic Results | View grades, semester / year subject averages and the academic level (Tốt / Khá / Đạt / Chưa đạt, Circular 22, since 23/11/2026) within the role's scope (student / parent: finalized grade books only). |
| UC-89 | View Class Ranking | Teacher, Student, Parent, School Manager | Academic Results | **Removed 23/11/2026** (Circular 22: no overall average, students are not compared); replaced by the academic level in UC-88. |
| UC-128 | Export Grade Book | Teacher, School Manager | Academic Results | Export a grade book (class × subject × semester) to Excel, finalized or not: each score, the semester average, the book status and a note (added 18/11/2026). |
| UC-143 | Write Subject Comments | Teacher | AI-assisted Comments | From the grade entry screen (SCR-44, “Nhận xét môn học”), write one comment per student for an assigned class, subject and semester (at most 500 characters); “Gợi ý” asks the AI (or the built-in template) for a suggestion once the student has every score of the semester, the teacher edits it and saves; a suggestion is never saved by itself; read only once the grade book is finalized; the class's other teachers and the School Manager read them (business rules §11; merged 08/12/2026, added 10/12/2026). |
| UC-144 | Prepare and Send Semester Comments | Homeroom Teacher | AI-assisted Comments | On “Nhận xét học kỳ” (SCR-94), once every grade book of the semester is finalized, generate draft comments for the whole class (strengths, points to improve, advice; in the background with progress) or write them by hand, edit them, tick them (one by one or all) and send them; sending notifies the student and the linked parents; a sent comment edited later goes back to draft and must be sent again; a comment is flagged when the results changed after it was written. The School Manager reads every class's comments (business rules §11; merged 08/12/2026, added 10/12/2026). |
| UC-145 | View Semester Comments | Student, Parent | AI-assisted Comments | View the semester comments sent to one's own or the selected child's family under the academic results (SCR-47), with the homeroom teacher's name and a note when they were written with the help of the AI; only sent comments are shown; teachers of the class and the School Manager see the same sent comments on the student's results (business rules §11; merged 08/12/2026, added 10/12/2026). |

## FE-12 Attendance Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-90 | Take Attendance | Teacher | Attendance Taking | Record one of 4 statuses per student for a period one teaches; editable until 23:59 the same day; parents are notified when not present. |
| UC-91 | Edit Attendance | Homeroom Teacher, School Manager | Attendance Correction | After the day: homeroom teacher switches excused / unexcused until the semester is closed; School Manager makes other corrections; changes are logged. |
| UC-92 | View Student Attendance | Student, Parent | Attendance View & Statistics | View one's own or a child's attendance per period. |
| UC-93 | View Class Attendance | Teacher | Attendance View & Statistics | View and export the attendance of a class one teaches. |
| UC-94 | View School Attendance Statistics | School Manager | Attendance View & Statistics | View and export school-wide attendance statistics. |
| UC-141 | Email Attendance to Family | Teacher, Homeroom Teacher, School Manager | Attendance Taking | Tick "Gửi email" on students of a period's sheet; on saving, the student and their linked parents with an email get the status of that period, the teacher's note and the student's semester figures (periods recorded, late, excused, unexcused, present rate); each address's result (sent, error with its reason, no email) is shown on the sheet; no automatic retry (added 10/12/2026, business rules §12). |

## FE-13 System Administration

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-95 | Create Account | System Admin, School Manager | Account Provisioning | Create an account for any role except System Admin (School Manager: student, teacher, parent only, 23/11/2026); username generated automatically by role; random temporary password shown once. Since 22/11/2026 started from the profile page of the role (Students, Teachers, Parents, School Managers), whose role is ticked and fixed. Since 24/11/2026 the account gets only that one role (no role picker, like an import row); a combinable role is added afterwards with "Thêm vai trò" (UC-99). |
| UC-96 | Import Accounts | System Admin, School Manager | Account Provisioning | Import accounts from a file with checks and a preview. Since 22/11/2026 started from the profile page of the role, file type fixed to that role. |
| UC-97 | View Account List | System Admin | Account Provisioning | List the accounts of one type (students, teachers, parents, School Managers, System Admins – one page each since 23/11/2026), searched by name, username, email, phone or code and filtered by class and status (row corrected 10/12/2026). |
| UC-98 | Export Account List | System Admin, School Manager | Account Provisioning | Export the account list (no passwords; initial passwords are only shown once, on screen or in the import result file). Since 23/11/2026 one file per account type with the columns of its import template; School Manager: student and parent accounts (teachers: UC-115). |
| UC-99 | Update Account Information | System Admin, School Manager | Account Control | Change an account's username and the fields of the import file (22/11/2026): full name, email, phone, address, student code / date of birth / gender, teacher code / department, parent occupation. Not classes, parent links, subjects or assignments (School Manager). School Manager (23/11/2026): email and phone of student, teacher and parent accounts only. Since 24/11/2026 both also add a combinable role with its profile ("Thêm vai trò"): System Admin on SCR-60 and School Manager from the teacher / parent detail page add Teacher or Parent to a teacher / parent account – since 29/11/2026 only these two roles combine (Student, System Admin and School Manager accounts take no other role); roles are never removed (business rules §1). |
| UC-100 | Reset Password | System Admin, School Manager | Account Control | Reset a password to a random temporary one (School Manager: student, parent and teacher accounts only). Also reads the one-time password of a password reset request of an account without email. |
| UC-101 | Lock / Unlock Account | System Admin, School Manager | Account Control | Lock or unlock an account, or clear a temporary sign-in lock (same scope as UC-100). Since 29/11/2026 (Linh) an account that is both Teacher and Parent can also have **one** of these roles locked ("Khoá vai trò", optional reason) and unlocked: the locked role cannot be signed into, switched to or used, the other role works as before, nothing is deleted; never both roles (then the account is locked); a locked Teacher role leaves the school teacher group and every School Manager is notified (business rules §1; row updated 10/12/2026). | |
| UC-102 | Configure System Settings | System Admin | System Configuration & Maintenance | Change system settings. |
| UC-103 | Post Maintenance Announcement | System Admin | System Configuration & Maintenance | Schedule maintenance: notify all accounts and show a banner beforehand; during maintenance users cannot sign in and see a maintenance message. |

## FE-14 Parent Management

| ID | Use case | Actor | Sub-feature | Description |
|---|---|---|---|---|
| UC-104 | View Parent List | School Manager | Parent Records | Search and filter parents. Search: a phone number (or part of one) matches the phone only; any other text matches the parent's name, username or email, or the name or student code of a linked child ("contains", business-rules §16; Anh, 27/11/2026). |
| UC-105 | View Parent Detail | School Manager | Parent Records | View a parent and their linked children; link / unlink uses UC-13. |
| UC-106 | Update Parent Information | School Manager | Parent Records | Update a parent's profile (not login identifiers). |
