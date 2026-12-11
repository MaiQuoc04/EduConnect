# Test cases 5.1 — phan cua Anh (FE-02, FE-08, utils/nameSort)

Trich tu Report 5.1_Unit Test.xlsx. Moi muc la mot dong TC. Dung file nay lam dau vao cho Claude Code.

**Cap nhat 11/12/2026 (AnhNT).** Toan bo 14 file test cua phan nay da chuyen tu `node:test` sang **Vitest**
(`docs/testing-guide.md`, muc 4 va 5 cua ke hoach o muc 10), va du lieu test da doi tu seed nho sang **seed-full**
(DB local `node scripts/dev-local-db.js --full`, cong 55433, giong DB chung — muc 7 va muc 11 cua huong dan).
Cac dong duoi day da duoc sua theo du lieu moi; Round 3 = Passed ngay 11/12/2026, lay tu lan chay thuc
`npm test` (249 test `node:test` cu + 304 test Vitest, 0 fail). Round 1 va Round 2 trong Excel giu nguyen.

| Nhom ham trong file nay | File test |
| --- | --- |
| `transferStudent()` | `server/tests/unit/modules/students/transferStudent.spec.js` |
| `promoteStudents()` UTC014..UTC024 | `server/tests/unit/modules/students/promoteStudents.spec.js` |
| `linkParent()` | `server/tests/unit/modules/students/linkParent.spec.js` |
| `dropStudent()`, `restoreStudent()`, `promoteStudents()` UTC034..UTC056 | `server/tests/unit/modules/students/enrollmentDrop.spec.js` |
| `createSchoolPost()`, `resolveAudience()` | `server/tests/unit/modules/schoolposts/schoolposts.spec.js` |
| `confirmUpload()` | `server/tests/unit/modules/uploads/uploads.spec.js` |
| `reportCategory()` | `server/tests/unit/utils/moderationViolations.spec.js` |
| `parseMessageReport()`, `resolveMessageReport()`, `readReportContext()` | `server/tests/unit/modules/moderation/moderation.service.spec.js` |
| `unhideViolation()` | `server/tests/unit/modules/moderation/violations.service.spec.js` |
| `createRule()` / `updateRule()`, `testRules()` | `server/tests/unit/modules/moderation/rules.service.spec.js` |
| `vietnameseNameOrder()` | `server/tests/unit/utils/nameSort.spec.js` |

Mot so dong co pre-condition ma seed-full **khong co san** (phu huynh chua co con, lop khong co class group, hoc sinh
nghi hoc, lop nguon chi 1 hoc sinh...). Nhung dong do ghi ro "INSIDE THE TEST": test tu dung tinh huong trong
transaction roi rollback, theo muc 11 buoc 5 cua huong dan.


---

## Sheet `students`

**Module:** modules/students  (FE-02 Student Management)


### transferStudent()  –  students.service.js

#### UTC001  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. ducnkhs000426 (HS000426) STUDYING in 10A1; parent ph.hanglbg also has sondhhs000387 in 11D1. 10A2 has 3 class groups; vutngv000006 (homeroom teacher of 10A2 and parent of HS000428) is already an active member of GENERAL + PARENT of 10A2.
- **Input:** studentId = HS000426; toClassId = 10A2
- **Return:** fromEnrollment 10A1 status TRANSFERRED; toEnrollment 10A2 status STUDYING, reopened = false; ducnkhs000426 joins GENERAL + STUDENT of 10A2, ph.hanglbg joins GENERAL + PARENT; both leave the groups of 10A1; vutngv000006 stays in GENERAL + PARENT of 10A2, untouched (same member_id, joined_at, left_at). After the transfer the 10A2 groups hold 6 active rows: GENERAL = ducnkhs000426 + ph.hanglbg + vutngv000006 (3), STUDENT = ducnkhs000426 (1), PARENT = ph.hanglbg + vutngv000006 (2) — ducnkhs000426 is a student, so it does not join PARENT
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Pre-condition corrected 10/12/2026: vutngv000006 has been a member of the 10A2 groups since the fixtures changed on 29/11/2026. Expected corrected the same day: PARENT holds 2 active members, not 3. The transfer logic itself was not changed. Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC002  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. hungddhs000428 (HS000428) was moved 10A1 → 10A2: enrollment 10A1 TRANSFERRED, 10A2 STUDYING.
- **Input:** studentId = HS000428; toClassId = 10A1
- **Return:** the old 10A1 enrollment is used again: status STUDYING, reopened = true; only one STUDYING enrollment in 2026-2027
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC003  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. ph.hanglbg is linked to ducnkhs000426 and also to cuongvhhs000427 (HS000427), both STUDYING in 10A1; ph.hanglbg is a member of the 10A1 parent group.
- **Input:** studentId = HS000426; toClassId = 10A2
- **Return:** ducnkhs000426 leaves 10A1; ph.hanglbg stays in GENERAL + PARENT of 10A1 (another child still studies there) and also joins 10A2
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC004  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 has no class group.
- **Input:** studentId = HS000426; toClassId = 10A3
- **Return:** transfer saved; warnings = [WARN_CLASS_HAS_NO_GROUPS]; nobody added to a group
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC005  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** studentId = 999999; toClassId = 10A2
- **Return:** N/A
- **Exception:** 404 MSG_STUDENT_NOT_FOUND "The student does not exist."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC006  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. quynhvtbhs000429 (HS000429) dropped out of 10A1.
- **Input:** studentId = HS000429; toClassId = 10A2
- **Return:** N/A
- **Exception:** 400 MSG_NO_ACTIVE_ENROLLMENT
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC007  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A9 of 2026-2027 is soft-deleted.
- **Input:** studentId = HS000426; toClassId = 10A9
- **Return:** N/A
- **Exception:** 400 MSG_CLASS_NOT_FOUND "The class does not exist."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC008  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** studentId = HS000426; toClassId = 10A1 (the current class)
- **Return:** N/A
- **Exception:** 400 MSG_TRANSFER_SAME_CLASS
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC009  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** studentId = HS000426; toClassId = 11A1 of 2027-2028
- **Return:** N/A
- **Exception:** 400 MSG_TRANSFER_DIFFERENT_YEAR
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC010  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** studentId = HS000426 (grade 10); toClassId = 11D1 (grade 11)
- **Return:** N/A
- **Exception:** 400 MSG_TRANSFER_DIFFERENT_GRADE_LEVEL, details { currentGradeLevel: "10", targetGradeLevel: "11" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC011  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Class size settings: recommended 45, maximum 55. 10A2 already has 45 STUDYING students.
- **Input:** studentId = HS000426; toClassId = 10A2; confirmOverWarning not sent
- **Return:** N/A (nothing saved)
- **Exception:** 409 MSG_CLASS_OVER_WARNING
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC012  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Class size settings 45 / 55. 10A2 already has 45 STUDYING students.
- **Input:** studentId = HS000426; toClassId = 10A2; confirmOverWarning = true
- **Return:** transfer saved: 10A2 has 46 STUDYING students
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC013  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Class size settings 45 / 55. 10A2 already has 55 STUDYING students.
- **Input:** studentId = HS000426; toClassId = 10A2; confirmOverWarning = true
- **Return:** N/A (nothing saved)
- **Exception:** 409 MSG_CLASS_FULL even with the confirmation
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### promoteStudents()  –  students.service.js

#### UTC014  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A class 10A3 of 2026-2027 is created INSIDE THE TEST (grade and track of 10A1, no homeroom teacher) holding only oanhlths000563 (HS000563) as STUDYING, with its one parent link deleted. 10A1 cannot be the source class: seed-full gives it 37 students, so MSG_PROMOTE_INCOMPLETE of UC-140 would fire before the branch under test. The three class groups of 11A1 (2027-2028) are deleted inside the test, so that class has none.
- **Input:** fromSchoolYearId = 2026-2027; toSchoolYearId = 2027-2028; fromClassId = 10A3; groups = [{ 11A1 (2027-2028), [HS000563] }]; notPromoted = []
- **Return:** summary = { total: 1, promoted: 1, notPromoted: 0, skipped: 0 }; a new STUDYING enrollment in 11A1 of 2027-2028; the 10A3 enrollment stays STUDYING (history of the old year); warnings = [{ code: 'WARN_CLASS_HAS_NO_GROUPS', details: { missingGroupTypes: ['GENERAL', 'STUDENT'], classId, className: '11A1' } }] - only GENERAL + STUDENT are needed because the source student has no linked parent
- **Exception:** N/A
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. The parent link of HS000563 is deleted on purpose: classGroupWarnings names only the group types the members being joined need, so a parent joining with the student would add PARENT to missingGroupTypes. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC015  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. The STUDENT and PARENT groups of 10A1 (2027-2028) are deleted inside the test, so only GENERAL is left.
- **Input:** fromClassId = 10A3; groups = [{ 10A1 (2027-2028), [HS000563] }]; notPromoted = []
- **Return:** summary = { total: 1, promoted: 1, notPromoted: 0, skipped: 0 } - repeating the same grade is allowed; warnings = [{ code: 'WARN_CLASS_GROUPS_MISSING', details: { missingGroupTypes: ['STUDENT'], classId, className: '10A1' } }]; the student joins the GENERAL group that exists
- **Exception:** N/A
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC016  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. maitbhs000565 (HS000565) is one of the four students seed-full leaves unassigned, so it studies in no class of the source year.
- **Input:** fromClassId = 10A3; groups = [{ 11A1 (2027-2028), [HS000563, HS000565] }]; notPromoted = []
- **Return:** summary = { total: 2, promoted: 1, notPromoted: 0, skipped: 1 }; the result row of HS000565 has reason SKIP_NO_ACTIVE_ENROLLMENT; HS000563 is promoted; no enrollment is created for HS000565
- **Exception:** N/A
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026 (HS9013 of the small seed replaced by an unassigned seed-full student). Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC017  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. The test INSERTs a STUDYING enrollment of HS000563 in 11A1 (2027-2028).
- **Input:** fromClassId = 10A3; groups = [{ 11D1 (2027-2028), [HS000563] }]; notPromoted = []
- **Return:** summary = { total: 1, promoted: 0, notPromoted: 0, skipped: 1 }; reason SKIP_ALREADY_ENROLLED; no enrollment in 11D1; warnings = []
- **Exception:** N/A
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC018  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A class 11A3 of 2026-2027 is created INSIDE THE TEST (grade and track of 11D1) holding only trangtths000564 (HS000564) as STUDYING; seed-full's 11D1 holds 36 students, so it cannot be the source class.
- **Input:** fromClassId = 11A3 (2026-2027); groups = [{ 10A1 (2027-2028), [HS000564] }] (back to grade 10); notPromoted = []
- **Return:** SKIPPED with reason SKIP_GRADE_NOT_ALLOWED, details { fromGradeLevel: "11", toGradeLevel: "10" }; summary = { total: 1, promoted: 0, notPromoted: 0, skipped: 1 }; nothing saved
- **Exception:** N/A
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Source class changed 11/12/2026: the small seed's 11D1 held one student, seed-full's holds 36, so a one-student grade-11 class is created in the test. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC019  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014.
- **Input:** fromClassId = 10A3; groups = [{ 11A1 (2027-2028), [HS000563, 999999] }]; notPromoted = []
- **Return:** summary = { total: 2, promoted: 1, notPromoted: 0, skipped: 1 }; the result row of 999999 has reason SKIP_STUDENT_NOT_FOUND with studentCode and fullName null; HS000563 is promoted; no error for the whole request
- **Exception:** N/A
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC020  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. This row does not shift the school-year dates: the year checks run before lockOpenYear, so it depends on no system date.
- **Input:** fromSchoolYearId = 999999; toSchoolYearId = 2027-2028; fromClassId = 10A3; groups = []; notPromoted = []
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_SCHOOL_YEAR_NOT_FOUND
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC021  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 11D1 of 2027-2028 exists. This row keeps the school-year dates of the sample data: the year checks run before lockOpenYear.
- **Input:** fromSchoolYearId = 2027-2028; toSchoolYearId = 2026-2027; fromClassId = 11D1 (2027-2028); groups = []; notPromoted = []
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_INVALID_YEAR_ORDER
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC022  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. Unlike the small seed, seed-full KEEPS the school year 2028-2029 (scripts/seed-full/kept-shared.json), so the test looks it up and only inserts it when it is missing. This row keeps the school-year dates of the sample data.
- **Input:** fromSchoolYearId = 2026-2027; toSchoolYearId = 2028-2029 (skips 2027-2028); fromClassId = 10A3; groups = []; notPromoted = []
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_NOT_NEXT_SCHOOL_YEAR
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Pre-condition changed 11/12/2026: the small seed had no 2028-2029, so the old row inserted it; seed-full keeps it, so inserting it again would break the unique year name. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC023  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. 11D1 exists in both 2026-2027 and 2027-2028.
- **Input:** fromClassId = 10A3; toSchoolYearId = 2027-2028; groups = [{ 11D1 OF 2026-2027 (not a class of the destination year), [HS000563] }]; notPromoted = []
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_CLASS_NOT_FOUND, details { classIds: [11D1 of 2026-2027] }, message "The class does not exist in the destination school year."
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).

#### UTC024  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A3 of 2026-2027 as in UTC014. The test writes the class size settings (class.warn_students 45, class.max_students 55) and fills 11A1 (2027-2028) with 45 STUDYING students; that class starts empty in seed-full, so 45 is its whole roll.
- **Input:** fromClassId = 10A3; groups = [{ 11A1 (2027-2028), [HS000563] }]; notPromoted = []; confirmOverWarning NOT sent
- **Return:** N/A (nobody promoted, nothing saved)
- **Exception:** 409 MSG_CLASS_OVER_WARNING, details { warn: 45, max: 55, classes: [{ className: '11A1', current: 45, after: 46 }] }
- **Log Message:** none (promotion is not logged, business-rules §13)
- **Note:** Data moved to seed-full 11/12/2026: 11A1 of 2027-2028 starts empty, so "current: 45" still holds after the test fills it. Round 3 recorded 11/12/2026 from the automated Vitest run (tests/unit/modules/students/promoteStudents.spec.js, 11/11 passed).


### linkParent()  –  students.service.js

#### UTC025  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. chauhqhs000423 (HS000423) STUDYING in 10A1, no parent; ph.ngantn is a parent without children.
- **Input:** studentId = HS000423; parentId = ph.ngantn; relationshipType = GUARDIAN
- **Return:** parents = [ph.ngantn, GUARDIAN]; canLinkMore = true; ph.ngantn joins GENERAL + PARENT of 10A1; warnings = []
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC026  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. ducnkhs000426 has 1 parent (ph.hanglbg).
- **Input:** studentId = HS000426; parentId = ph.ngantn; relationshipType = FATHER
- **Return:** 2 parents; canLinkMore = false (the second parent is the last allowed)
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC027  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. cuongvhhs000427 dropped out (no STUDYING enrollment).
- **Input:** studentId = HS000427; parentId = ph.ngantn; relationshipType = MOTHER
- **Return:** link saved; warnings = [WARN_STUDENT_HAS_NO_CLASS]; no group changed
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC028  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. oanhlths000563 (HS000563) studies in 10A3, which has no class group.
- **Input:** studentId = HS000563; parentId = ph.ngantn; relationshipType = MOTHER
- **Return:** link saved; warnings = [WARN_CLASS_HAS_NO_GROUPS]
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC029  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. tientdhs000421 already has 2 parents (ph.trungtk1, ph.hangtq).
- **Input:** studentId = HS000421; parentId = ph.ngantn; relationshipType = GUARDIAN
- **Return:** N/A
- **Exception:** 400 MSG_MAX_PARENTS_REACHED, details { max: 2 }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC030  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. ph.trungtk1 is already linked to tientdhs000421.
- **Input:** studentId = HS000421; parentId = ph.trungtk1; relationshipType = FATHER
- **Return:** N/A
- **Exception:** 400 MSG_LINK_ALREADY_EXISTS
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC031  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** studentId = 999999; parentId = ph.ngantn
- **Return:** N/A
- **Exception:** 404 MSG_STUDENT_NOT_FOUND
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC032  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** studentId = HS000423; parentId = 999999
- **Return:** N/A
- **Exception:** 400 MSG_PARENT_NOT_FOUND
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC033  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. vutngv000006 (teacher) has a parents row but not the PARENT role.
- **Input:** studentId = HS000423; parentId = the parents row of vutngv000006
- **Return:** N/A
- **Exception:** 400 MSG_USER_NOT_PARENT "This account is not a parent account."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### dropStudent()  –  students.service.js

#### UTC034  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER).
- **Input:** studentId = HS000421; reason = 'Chuyển trường'; actor = sm.binhnv, ip = '::1'
- **Return:** enrollment status DROPPED, left_at set, enrollmentId = the 10A1 row, className = 10A1, schoolYearId = 2026-2027; the enrollment row is KEPT (grades and attendance point at it)
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP – user_id = sm.binhnv, target_type = ENROLLMENT, detail = { studentId, classId: 10A1, schoolYearId, reason: 'Chuyển trường' }
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('closes the STUDYING enrollment of the year as DROPPED and logs the reason'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC035  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). The test creates 2 TEAM_CHAT groups of 10A1: 'Nhóm Toán' (tientdhs000421 is the leader, then hoatahs000422 and quanghahs000424 join) and 'Nhóm riêng' (tientdhs000421 alone).
- **Input:** studentId = HS000421
- **Return:** leftGroups contains 'Nhóm Toán' with memberType = STUDENT; tientdhs000421 has left_at in GENERAL, STUDENT and both TEAM_CHAT groups; the leader of 'Nhóm Toán' is handed to hoatahs000422 (joined first, still a member); exactly 1 SYSTEM message with system_event = MEMBER_REMOVED in 'Nhóm Toán' from tientdhs000421; 'Nhóm riêng' is left empty, so its deleted_at is set
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('takes the student out of every group of the class, teams included'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC036  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). ph.trungtk1 and ph.hangtq (the parents of HS000421) are members of GENERAL + PARENT of 10A1.
- **Input:** studentId = HS000421
- **Return:** enrollment DROPPED; both ph.trungtk1 and ph.hangtq have left_at in GENERAL and in PARENT of 10A1
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('takes the linked parents out of GENERAL and PARENT'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC037  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). ph.nampd is the parent of BOTH HS000561 and HS000562, both STUDYING in 10A1; ph.nampd is in GENERAL + PARENT.
- **Input:** Two calls: dropStudent(HS000561), then dropStudent(HS000562)
- **Return:** after the first call ph.nampd is STILL in GENERAL and PARENT (another child still studies in the class); after the second call ph.nampd leaves both groups
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP (2 rows)
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('keeps a parent whose other child still studies in the class'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC038  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). vutngv000006 is both a subject teacher of 10A1 (teaching assignment still in force) and the parent of HS000423.
- **Input:** studentId = HS000423
- **Return:** vutngv000006 is STILL in GENERAL (as a teacher) but has left PARENT
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('keeps a parent who also teaches the class in GENERAL only'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC039  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER).
- **Input:** Three calls: studentId = HS000433 (only a TRANSFERRED row); studentId = HS000434 (already DROPPED in 10A1); studentId = 999999
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_NO_ACTIVE_ENROLLMENT for HS000433 and for HS000434; 404 MSG_STUDENT_NOT_FOUND for 999999
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses a student who studies in no class of the year'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC040  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). The test sets the dates ITSELF: UPDATE school_years SET start_date = CURRENT_DATE - 300, end_date = CURRENT_DATE - 1 for 2026-2027; it does not rely on the dates in the seed.
- **Input:** studentId = HS000421; schoolYearId = 2026-2027 (the year has ended)
- **Return:** the 10A1 row becomes DROPPED – recording a leaving is still allowed after the school year has ended (the exception to "an ended year is read only")
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('still works once the school year has ended (exception to read only)'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### restoreStudent()  –  students.service.js

#### UTC041  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). HS000421 has at least 2 group_members rows; ph.trungtk1 is in the groups of 10A1. The test calls dropStudent(HS000421) first.
- **Input:** studentId = HS000421; enrollmentId = the enrollment returned by dropStudent; actor = sm.binhnv
- **Return:** enrollment STUDYING, left_at = null; the group_members rows of tientdhs000421 and of ph.trungtk1 have the SAME member_id as before the drop (the old rows are reopened, no new row is INSERTed); tientdhs000421 active in GENERAL + STUDENT; every joinedGroups entry has restored = true
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP_UNDO – user_id = sm.binhnv, detail = { studentId, classId: 10A1, schoolYearId }
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('reopens the enrollment and the old group rows (no new row)'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC042  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER).
- **Input:** studentId = HS000421; enrollmentId = the 10A1 enrollment that is still STUDYING (not dropped)
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_ENROLLMENT_NOT_DROPPED
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses an enrollment that is not DROPPED'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC043  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). The test calls dropStudent(HS000421) first.
- **Input:** studentId = HS000422; enrollmentId = the enrollment OF HS000421
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_INVALID_PARAM
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses an enrollment of another student'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC044  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). The test calls dropStudent(HS000421), then INSERTs a STUDYING enrollment of HS000421 in 10B1 (2026-2027).
- **Input:** studentId = HS000421; enrollmentId = the DROPPED 10A1 enrollment
- **Return:** N/A (nothing saved)
- **Exception:** 409 MSG_ALREADY_STUDYING, details = { className: '10B1' } – BR-05, a student studies in only one class per school year
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses while the student studies in another class of the same year (BR-05)'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### promoteStudents()  –  a decision for every student & grade 12  (UC-11, UC-140)

#### UTC045  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). 2027-2028 has 11D1 (3 groups), 10A1 (GENERAL only) and 11A1 (no group).
- **Input:** from 2026-2027 to 2027-2028; fromClassId = 10A1; groups = [{ 11D1, 10 students }]; notPromoted = [{ HS000421 }] → ONE student is left without a decision
- **Return:** N/A – no enrollment is created in 2027-2028; HS000421 is still STUDYING in 10A1 and still active in GENERAL
- **Exception:** 400 MSG_PROMOTE_INCOMPLETE, details = { studentIds: [the student left out] }
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses a request that leaves a student without a decision, and writes nothing'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC046  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). 2027-2028 has 11D1 and 10A1.
- **Input:** fromClassId = 10A1; groups = [{ 11D1 (2027-2028), 10 students }, { 10A1 (2027-2028), [1 student kept in the same grade] }]; notPromoted = [{ HS000421, reason 'Thôi học' }]
- **Return:** summary = { total: 12, promoted: 11, notPromoted: 1, skipped: 0 }; HS000421 has status DROPPED, fromClassName = 10A1 and enrollmentId = the 10A1 row; that row is DROPPED, there is NO row in 11D1, and HS000421 has left GENERAL; the repeater is STUDYING in 10A1 of 2027-2028; the other 10 are STUDYING in 11D1; the old 10A1 rows stay STUDYING (history of the old year)
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP – detail.reason = 'Thôi học'
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('promotes, keeps in the same grade and records the leaving in one call'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC047  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). The test INSERTs a STUDYING enrollment of HS000422 in 11D1 (2027-2028) beforehand.
- **Input:** fromClassId = 10A1; groups = [{ 11D1, the 11 other students }]; HS000422 is NOT sent and notPromoted is empty
- **Return:** summary.promoted = 11; there is NO result row for HS000422 – an enrollment that already exists in the destination year counts as a decision, so the student need not be sent
- **Exception:** N/A
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('needs no decision for a student already enrolled in the destination year'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC048  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER).
- **Input:** fromClassId = 10A1; groups = []; notPromoted = all 12 students
- **Return:** summary = { total: 12, promoted: 0, notPromoted: 12, skipped: 0 }; the STUDYING roster of 10A1 is empty
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP (12 rows)
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('accepts no group when every student is recorded as not promoted'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC049  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER). A student of 11D1 (2026-2027), read from its roll by SQL, is STUDYING in grade 11; a student of 10B1 (2026-2027), also read by SQL, studies in another class, not in the source one. The test INSERTs an enrollment of HS000422 in 11A1 (2027-2028).
- **Input:** fromClassId = 10A1; groups = [{ 11D1 (2027-2028), [the 11 others + HS000422 + HS000434] }, { 10A1 (2027-2028), [the 11D1 student] }]; notPromoted = [{ the 10B1 student }]
- **Return:** reason of HS000422 = SKIP_ALREADY_ENROLLED; HS000434 = SKIP_NO_ACTIVE_ENROLLMENT; the 11D1 student = SKIP_GRADE_NOT_ALLOWED (grade 11 does not go down to grade 10); the 10B1 student = SKIP_NO_ACTIVE_ENROLLMENT; summary = { total: 15, promoted: 11, notPromoted: 0, skipped: 4 }
- **Exception:** N/A
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('keeps the SKIP_* reasons of UC-11'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC050  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER).
- **Input:** fromSchoolYearId = 2026-2027; toSchoolYearId = 2027-2028; fromClassId = 11D1 OF 2027-2028 (not a class of the source year); groups = []; notPromoted = [{ studentId: 1 }]
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_CLASS_NOT_FOUND
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses a source class of another school year'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC051  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The test builds the data ITSELF: school year 2025-2026 (05/09/2025 – 31/05/2026, already ended before today — a real year in the test data, not a faked clock), class 12X1 in both 2025-2026 and 2026-2027, and 5 students HS9501..HS9505 STUDYING in 12X1 of 2025-2026.
- **Input:** from 2025-2026 to 2026-2027; fromClassId = 12X1 (2025-2026, grade 12); groups = []; notPromoted = []
- **Return:** N/A – no enrollment in 2026-2027; all 5 students are still STUDYING in the old 12X1
- **Exception:** 400 MSG_PROMOTE_NOTHING
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses a grade 12 promotion with nobody chosen, and writes nothing'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC052  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. As UTC051: 12X1 (grade 12) of 2025-2026 holds the 5 students HS9501..HS9505.
- **Input:** fromClassId = 12X1 (2025-2026); groups = [{ 12X1 (2026-2027), 2 students }]; notPromoted = []
- **Return:** summary = { total: 2, promoted: 2, notPromoted: 0, skipped: 0, graduating: 3 }; the 2 students are STUDYING in the new 12X1; the other 3 get NO row in 2026-2027 (they have graduated); all 5 old rows stay STUDYING with left_at = null
- **Exception:** N/A
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('keeps two students in grade 12 and leaves the others unchanged'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC053  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. As UTC051.
- **Input:** fromClassId = 12X1 (2025-2026); groups = [{ 12X1 (2026-2027), [the student who stays] }]; notPromoted = [{ the student who leaves, reason 'Thôi học' }]
- **Return:** summary = { total: 2, promoted: 1, notPromoted: 1, skipped: 0, graduating: 3 }; the student who stays has status PROMOTED; the one who leaves has status DROPPED, the old 12X1 row is DROPPED and there is NO row in the new 12X1
- **Exception:** N/A
- **Log Message:** ENROLLMENT_DROP
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('records one student as not promoted and keeps another in grade 12'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC054  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. 10A1 (2026-2027) is cut down INSIDE THE TEST to exactly 12 STUDYING students (seed-full holds 37): tientdhs000421 (HS000421, parents ph.trungtk1 + ph.hangtq), hoatahs000422 (HS000422), HS000423..HS000430 and the twins HS000561 + HS000562 (children of ph.nampd); every other enrollment of the class becomes DROPPED, HS000434 stays DROPPED and HS000433 is set to TRANSFERRED. vutngv000006 (the only Teacher + Parent of seed-full) gets a TIN assignment in 10A1, becomes the parent of HS000423 and joins 10A1's GENERAL + PARENT groups. 10A1 has the 3 groups GENERAL / STUDENT / PARENT. Actor: sm.binhnv (SCHOOL_MANAGER).
- **Input:** Two calls with fromClassId = 10A1 (grade 10): (a) groups = [{ 11D1, the roster minus 1 student }]; (b) groups = [] and notPromoted = []
- **Return:** N/A (nothing saved)
- **Exception:** (a) 400 MSG_PROMOTE_INCOMPLETE, details = { studentIds: [the student left out] }; (b) 400 MSG_INVALID_PARAM, details = { field: 'groups' } – grades 10 and 11 keep the old rule, MSG_PROMOTE_NOTHING is for grade 12 only
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('still needs a decision for every student of grades 10 and 11'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC055  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. After the grade 12 call of UTC053: 1 student stays in 12X1 (2026-2027), 1 is DROPPED and 3 have graduated from 12X1 of 2025-2026.
- **Input:** listStudents({ schoolYearId = 2026-2027, placement = UNASSIGNED / GRADUATED / not sent }); getStudentDetail of each student
- **Return:** the 3 graduates are NOT in UNASSIGNED; the DROPPED student IS in UNASSIGNED; among these five students GRADUATED returns exactly the 3 (seed-full holds 140 MORE graduates: the grade-12 classes of 2025-2026 that were never promoted into 2026-2027, where the small seed had none), each with graduated = true, className = 12X1 and schoolYearName = 2025-2026; in the unfiltered list the 3 graduates come AFTER every student who has a class, while the student without a class still comes first; in enrollmentHistory only the grade 12 row of a graduate has graduated = true, the rows of the student who stays and of the DROPPED one do not
- **Exception:** N/A
- **Log Message:** none
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('lists graduated students apart once their year has ended — cuts across listStudents / getStudentDetail of the same module (UC-07, UC-08)'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC056  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. As UTC051.
- **Input:** dropStudent(a graduated student, schoolYearId = 2025-2026); then promote 1 student who stays in grade 12 and call dropStudent on that student
- **Return:** the row of the graduated student stays STUDYING with left_at = null; the number of ENROLLMENT_DROP log rows is unchanged; a student kept in grade 12 does NOT count as graduated, so dropStudent works normally for them and the new 12X1 row becomes DROPPED
- **Exception:** 400 MSG_STUDENT_GRADUATED for the graduated student
- **Log Message:** ENROLLMENT_DROP (only for the student kept in grade 12)
- **Note:** Automated test: server/tests/unit/modules/students/enrollmentDrop.spec.js, test('refuses to record a graduated student as leaving, and writes nothing'). Re-run: node scripts/dev-local-db.js --full + npx vitest run tests/unit/modules/students/enrollmentDrop.spec.js Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


---

## Sheet `schoolposts`

**Module:** modules/schoolposts  (FE-08 School Feed)


### createSchoolPost()  –  schoolposts.service.js

#### UTC001  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. sm.binhnv is School Manager.
- **Input:** postType = ANNOUNCEMENT; title; content; gradeLevelIds = [10]; sendNotification not sent
- **Return:** post saved, not pinned, with the grade target 10; sendNotification = true; one SCHOOL_POST notification is created
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC002  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** postType = NEWS; no grade, no class; sendNotification not sent
- **Return:** post saved for the whole school; sendNotification = false; no notification
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC003  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** postType = NEWS; sendNotification = true
- **Return:** post saved; one SCHOOL_POST notification is created
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC004  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** postType = ANNOUNCEMENT; classIds = [10A1]; sendNotification = false
- **Return:** post saved with the class target 10A1; no notification
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC005  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. vuhtgv000015 is homeroom teacher of 10A1; tientdhs000421 studies in 10A1; ph.trungtk1 is tientdhs000421's parent.
- **Input:** postType = ANNOUNCEMENT; classIds = [10A1]; targetRoles = [PARENT]
- **Return:** targetRoles = [PARENT]; recipients include ph.trungtk1 and vuhtgv000015 (homeroom teacher always), not tientdhs000421
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC006  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** postType = ANNOUNCEMENT; gradeLevelIds = []; classIds = []
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_AUDIENCE_REQUIRED, details { fields: ["gradeLevelIds", "classIds"] }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC007  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** postType = ANNOUNCEMENT; gradeLevelIds = [999999]
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_GRADE_NOT_FOUND
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC008  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** postType = ANNOUNCEMENT; classIds = [11A1 of 2027-2028]
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_CLASS_NOT_FOUND "A chosen class does not exist in the current school year."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC009  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. STORAGE_DRIVER = local; the file was never uploaded.
- **Input:** postType = NEWS; attachments = [{ storageKey "school-posts/2026/11/missing.pdf", bucket "attachments", fileName "a.pdf" }]
- **Return:** N/A (nothing saved)
- **Exception:** 400 MSG_UPLOAD_FAILED "An attached file was not found. Please upload it again."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### resolveAudience()  –  schoolposts.service.js

#### UTC010  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** user = sm.binhnv; activeRole = SCHOOL_MANAGER
- **Return:** { everyone: true }
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC011  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. tientdhs000421 STUDYING in 10A1.
- **Input:** user = tientdhs000421; activeRole = STUDENT
- **Return:** everyone false; classIds = [10A1]; gradeLevelIds = [10]; homeroomClassIds = []
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC012  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. ph.huyenlt has chauhqhs000423 in 10A1 and, built INSIDE THE TEST, thundhs000386 in 11D1 — seed-full has no parent whose children are in two classes of two grades (its only two parents with children in two classes have both in grade 12).
- **Input:** user = ph.huyenlt; activeRole = PARENT
- **Return:** classIds = [10A1, 11D1]; gradeLevelIds = [10, 11]
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC013  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. giangtqgv000004 is homeroom teacher of 11D1 (2026-2027) and in that year teaches exactly two classes, 10D1 and 11D1. No seed-full teacher is both homeroom teacher of a class and subject teacher of exactly one other class, as the small seed's vuhtgv000015 was; this is the only homeroom teacher whose two classes are in two different grades, so the case keeps its shape. The test sets its teaching assignments to run today.
- **Input:** user = giangtqgv000004; activeRole = TEACHER
- **Return:** classIds contain 10D1 and 11D1; gradeLevelIds = [10, 11]; homeroomClassIds = [11D1]; homeroomGradeLevelIds = [11]
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC014  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. ph.ngantn has no child: its student_parents links are deleted INSIDE THE TEST, because seed-full has no parent without a child.
- **Input:** user = ph.ngantn; activeRole = PARENT
- **Return:** everyone false; classIds = []; gradeLevelIds = []
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC015  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. phatdths000425 dropped out of 10A1: every enrollment of it is set to DROPPED INSIDE THE TEST (every row, not only this year's), because seed-full's only non-STUDYING student is LOCKED, a different trait.
- **Input:** user = phatdths000425; activeRole = STUDENT
- **Return:** classIds = []; gradeLevelIds = []
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC016  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test.
- **Input:** user = sa.huynq; activeRole = SYSTEM_ADMIN
- **Return:** N/A
- **Exception:** 403 FORBIDDEN (System Admin sees no school content)
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


---

## Sheet `uploads`

**Module:** modules/uploads  (FE-08 School Feed)


### confirmUpload()  –  uploads.service.js

#### UTC001  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = local (no Supabase).
- **Input:** user = sm.binhnv; storageKey = "tmp/3/a.pdf"; fileName = "a.pdf"
- **Return:** N/A
- **Exception:** 503 MSG_UPLOAD_FAILED "Direct upload needs STORAGE_DRIVER=supabase on the server."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC002  (Normal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB. The stored object is a real PDF of 1000 bytes.
- **Input:** storageKey = "tmp/3/abc.pdf"; fileName = "Lịch họp.pdf"; the valid uploadTicket
- **Return:** { storageKey: "school-posts/2026/11/abc.pdf", bucket: "attachments", fileName: "Lịch họp.pdf", mimeType: "application/pdf", sizeBytes: 1000 }; the object is moved out of tmp/
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC003  (Boundary, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB. The object was already moved by an earlier confirm.
- **Input:** the same request sent again
- **Return:** the same answer as the first time; nothing is moved again
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC004  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** activeRole = SYSTEM_ADMIN
- **Return:** N/A
- **Exception:** 403 FORBIDDEN
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC005  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** fileName = ""
- **Return:** N/A
- **Exception:** 400 MSG_REQUIRED "Please give the file name."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC006  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** storageKey not sent
- **Return:** N/A
- **Exception:** 400 MSG_REQUIRED "storageKey is required."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC007  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** storageKey = "tmp/9/abc.pdf" (folder of another user)
- **Return:** N/A
- **Exception:** 403 FORBIDDEN
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC008  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** storageKey = "tmp/3/../9/abc.pdf"
- **Return:** N/A
- **Exception:** 403 FORBIDDEN
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC009  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** uploadTicket = "abc" (not a valid or expired ticket)
- **Return:** N/A
- **Exception:** 400 MSG_UPLOAD_FAILED "The upload has expired. Please upload the file again."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC010  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB.
- **Input:** storageKey = "tmp/3/other.pdf" with the ticket of "tmp/3/abc.pdf"
- **Return:** N/A
- **Exception:** 403 FORBIDDEN
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC011  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB. Nothing was uploaded.
- **Input:** the valid request
- **Return:** N/A
- **Exception:** 404 NOT_FOUND "The uploaded file was not found. Please upload it again."
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC012  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB. The stored object has 2000 bytes.
- **Input:** the valid request
- **Return:** N/A
- **Exception:** 400 MSG_UPLOAD_FAILED, reason SIZE
- **Log Message:** warning "[uploads] refused …"; the temporary object is deleted
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC013  (Abnormal, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB. The stored object is not a PDF (content "hello").
- **Input:** the valid request
- **Return:** N/A
- **Exception:** 400 MSG_UPLOAD_FAILED, reason TYPE
- **Log Message:** warning "[uploads] refused …"; the temporary object is deleted
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC014  (Boundary, Round 3: Passed)

- **Pre-conditions:** STORAGE_DRIVER = supabase, storage calls stubbed; user 3 holds an upload ticket for "tmp/3/abc.pdf" (school-post, application/pdf, 1000 bytes). Upload limit 10 MB. The stored object has 10 MB + 1 byte.
- **Input:** the ticket announces the same size
- **Return:** N/A
- **Exception:** 400 MSG_FILE_TOO_LARGE, maxMb 10
- **Log Message:** the temporary object is deleted
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


---

## Sheet `moderation`

**Module:** modules/moderation + utils/moderationViolations  (FE-08 School Feed – Community Standards)


### reportCategory()  –  utils/moderationViolations.js

#### UTC001  (Normal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** reasons = [{ reason "HARASSMENT", count 3 }, { reason "SPAM", count 1 }]
- **Return:** "HARASSMENT"
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC002  (Boundary, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** reasons = [{ reason "SPAM", count 2 }, { reason "HARASSMENT", count 2 }]
- **Return:** "HARASSMENT" – a tie goes to the first reason in VIOLATION_REASON_ORDER, not to the first one sent
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC003  (Boundary, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** reasons = [{ reason "NEEDS_SUPPORT", count 5 }, { reason "SPAM", count 1 }]
- **Return:** "SPAM" – NEEDS_SUPPORT is never a violation, even when more people chose it
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC004  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** reasons = [{ reason "NEEDS_SUPPORT", count 4 }]
- **Return:** null – nothing to record as a violation
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC005  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** reasons = []
- **Return:** null
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC006  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** reasons = [{ reason "UNKNOWN_REASON", count 9 }, { reason "SPAM", count "1" }]
- **Return:** "SPAM" – a reason outside the list is ignored, and a count sent as text is counted
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### parseMessageReport()  –  moderation.service.js

#### UTC007  (Normal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId 12; reason "HARASSMENT" }
- **Return:** { messageId: 12, reason: "HARASSMENT", note: null }
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC008  (Normal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId "12"; reason "OTHER"; note "  Bạn ấy nói xấu em  " }
- **Return:** { messageId: 12 (a number), reason: "OTHER", note: "Bạn ấy nói xấu em" (trimmed, NFC) }
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC009  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId 12; reason "OTHER" } (no note)
- **Return:** N/A
- **Exception:** 400 MSG_REQUIRED "Please describe the reason.", details { field: "note" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC010  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId 12; reason "SPAM"; status "PENDING" }
- **Return:** N/A
- **Exception:** 400 MSG_INVALID_PARAM, details { field: "status" } – any field outside messageId / reason / note is refused
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC011  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId 0; reason "SPAM" }
- **Return:** N/A
- **Exception:** 400 MSG_INVALID_PARAM, details { field: "messageId" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC012  (Boundary, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId 12; reason "SPAM"; note = a text of 500 characters }
- **Return:** note kept whole (500 characters)
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC013  (Boundary, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** body = { messageId 12; reason "SPAM"; note = a text of 501 characters }
- **Return:** N/A
- **Exception:** 400 MSG_INVALID_PARAM, details { field: "note" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### resolveMessageReport()  –  moderation.service.js

#### UTC014  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A message of tientdhs000421 in the student group of 10A1 has two pending reports: HARASSMENT by vuhtgv000015 and SPAM by lydths000430.
- **Input:** user = sm.binhnv (SCHOOL_MANAGER); messageId = that message; action = "HIDE"
- **Return:** { action: "HIDE", status: "RESOLVED", resolvedCount: 2, hidden: true, alreadyRemoved: false }; messages.deleted_for_everyone_at is set with deleted_for_everyone_by NULL; both reports RESOLVED; one moderation_violations row, source REPORT, category HARASSMENT
- **Exception:** N/A
- **Log Message:** MESSAGE_REPORT_RESOLVE { messageId, action: "HIDE", hasSupportNote: false }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC015  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The same message has one pending SPAM report.
- **Input:** user = sm.binhnv; action = "KEEP"
- **Return:** { action: "KEEP", status: "DISMISSED", resolvedCount: 1, hidden: false }; the message is unchanged; no moderation_violations row is written; nobody is told
- **Exception:** N/A
- **Log Message:** MESSAGE_REPORT_RESOLVE { action: "KEEP" }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC016  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The only pending report of the message is NEEDS_SUPPORT.
- **Input:** user = sm.binhnv; action = "HIDE"; supportNote = "Đã gặp và trao đổi với học sinh"
- **Return:** N/A (nothing saved, the message stays visible)
- **Exception:** 400 MSG_REPORT_SUPPORT_ONLY, details { field: "action" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC017  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The message has two pending reports: NEEDS_SUPPORT by tientdhs000421 and SPAM by vuhtgv000015.
- **Input:** user = sm.binhnv; action = "KEEP"; supportNote not sent
- **Return:** N/A
- **Exception:** 400 MSG_SUPPORT_NOTE_REQUIRED, details { field: "supportNote" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC018  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. tientdhs000421 recalled the message AFTER it was reported (deleted_for_everyone_by = tientdhs000421); one pending HARASSMENT report.
- **Input:** user = sm.binhnv; action = "HIDE"
- **Return:** { status: "RESOLVED", hidden: false, alreadyRemoved: true }; the message itself is NOT touched (it stays recalled); a moderation_violations row source REPORT is still written, so the evidence is kept; no "message:deleted" event
- **Exception:** N/A
- **Log Message:** MESSAGE_REPORT_RESOLVE { action: "HIDE", alreadyRemoved: true }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC019  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Every report of the message is already RESOLVED.
- **Input:** user = sm.binhnv; action = "HIDE"
- **Return:** N/A (nothing changes)
- **Exception:** 409 MSG_REPORT_ALREADY_HANDLED
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC020  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The message exists but nobody has reported it.
- **Input:** user = sm.binhnv; action = "KEEP"
- **Return:** N/A
- **Exception:** 404 MSG_REPORT_NOT_FOUND
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### unhideViolation()  –  violations.service.js

#### UTC021  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A comment of hoatahs000422 on a school post was hidden by the automatic check; its violation is source AUTO, status ACTIVE.
- **Input:** user = sm.binhnv; violationId = that violation; reason = "Máy nhận nhầm, câu này không vi phạm"
- **Return:** { status: "UNHIDDEN", contentShown: true }; comments.hidden_at = NULL; the violation keeps its category and rule_ids and gets unhidden_by, unhidden_at and unhide_reason; it stops counting as a violation
- **Exception:** N/A
- **Log Message:** MODERATION_UNHIDE { violationId, reason }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC022  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A message of hoatahs000422 was hidden by the automatic check (deleted_for_everyone_by IS NULL); violation AUTO / ACTIVE.
- **Input:** user = sm.binhnv; reason = "Máy nhận nhầm"
- **Return:** { status: "UNHIDDEN", contentShown: true }; messages.deleted_for_everyone_at = NULL; the active members of the chat get "message:restored" { groupId, messageId }
- **Exception:** N/A
- **Log Message:** MODERATION_UNHIDE { violationId, reason }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC023  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The message was hidden by the automatic check and then recalled by hoatahs000422 himself (deleted_for_everyone_by = hoatahs000422); violation AUTO / ACTIVE.
- **Input:** user = sm.binhnv; reason = "Xem lại thì không vi phạm"
- **Return:** { status: "UNHIDDEN", contentShown: false }; the message stays hidden – a message its sender recalled is never brought back; no "message:restored" and the author is not told
- **Exception:** N/A
- **Log Message:** MODERATION_UNHIDE { violationId, reason }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC024  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The violation was decided on a report (source REPORT).
- **Input:** user = sm.binhnv; reason = "Gỡ ẩn giúp em"
- **Return:** N/A (nothing changes)
- **Exception:** 409 MSG_VIOLATION_NOT_UNHIDABLE – only content the automatic check hid can be unhidden
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC025  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A violation of source AUTO, status ACTIVE.
- **Input:** user = sm.binhnv; reason = "   " (only spaces)
- **Return:** N/A
- **Exception:** 400 MSG_UNHIDE_REASON_REQUIRED, details { field: "reason" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### createRule() / updateRule()  –  rules.service.js

#### UTC026  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. No live rule has the pattern "đồ ngốc". Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** createRule: user = sm.binhnv; body = { pattern "  Đồ   NGỐC  "; matchType "PHRASE"; category "INAPPROPRIATE_LANGUAGE" }
- **Return:** the rule saved with pattern "đồ ngốc" (lower case, trimmed, inner spaces collapsed to one); isActive true and accentInsensitive false by default; the answer waits for the refreshed rules, so the rule is in force at once
- **Exception:** N/A
- **Log Message:** MODERATION_RULE_CHANGE { ruleId, change { op: "CREATE" } }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC027  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A live rule with the pattern "đồ ngốc" already exists. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** createRule: body = { pattern "Đồ ngốc"; matchType "PHRASE"; category "INAPPROPRIATE_LANGUAGE" }
- **Return:** N/A (nothing saved)
- **Exception:** 409 MSG_RULE_DUPLICATE
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC028  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** createRule: body = { pattern "Nam Kỳ"; matchType "WORD"; category "DISCRIMINATION" }
- **Return:** N/A
- **Exception:** 400 MSG_RULE_REGION_NAME, details { field: "pattern" } – a region name alone is history lessons and street names
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC029  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** createRule: body = { pattern "ck"; matchType "WORD"; category "HARASSMENT"; accentInsensitive true }
- **Return:** N/A
- **Exception:** 400 MSG_RULE_TOO_SHORT, details { field: "accentInsensitive" } – accent-free matching needs at least 3 letters
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC030  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** createRule: body = { pattern "   "; matchType "WORD"; category "VIOLENCE" }
- **Return:** N/A
- **Exception:** 400 MSG_REQUIRED "Please enter a word or phrase.", details { field: "pattern" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC031  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The rule "đồ ngốc" is live with isActive true. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** updateRule: user = sm.binhnv; ruleId = that rule; body = { isActive false }
- **Return:** the rule with isActive false; it stops hiding content at once (the rules are refreshed before the answer)
- **Exception:** N/A
- **Log Message:** MODERATION_RULE_CHANGE { ruleId, change { op: "UPDATE", isActive: { from: true, to: false } } }
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC032  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The rule "đồ ngốc" has category INAPPROPRIATE_LANGUAGE and isActive true. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** updateRule: body = { category "INAPPROPRIATE_LANGUAGE"; isActive true } (the values it already has)
- **Return:** the rule unchanged; no UPDATE is sent to the database
- **Exception:** N/A
- **Log Message:** none – nothing changed, so nothing is logged and the rules are not refreshed
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### testRules()  –  rules.service.js

#### UTC033  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. A live rule: PHRASE "đồ ngốc", category INAPPROPRIATE_LANGUAGE, isActive true. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** user = sm.binhnv; body = { text "Bạn là đồ ngốc" }
- **Return:** { matched: true, category: "INAPPROPRIATE_LANGUAGE", rules: [{ ruleId, pattern "đồ ngốc", matchType "PHRASE", category }] }; nothing is written to the database
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC034  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The same rule exists. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** body = { text "Hôm nay lớp mình học rất vui" }
- **Return:** { matched: false, category: null, rules: [] }
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC035  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** body = { text "   " }
- **Return:** N/A
- **Exception:** 400 MSG_REQUIRED "Please type a sentence.", details { field: "text" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC036  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Seed-full holds the 95 live moderation rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vai"); the patterns and sentences of this case match none of them.
- **Input:** body = { text = a text of 2001 characters }
- **Return:** N/A
- **Exception:** 400 MSG_INVALID_PARAM, details { field: "text" }
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### readReportContext()  –  moderation.service.js

#### UTC037  (Normal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The test adds 20 messages to the student group of 10A1, which ALREADY holds messages in seed-full (the small seed's chat was empty); the 20 take the highest message_ids and readReportContext picks its window by message_id only, so the window still falls entirely inside them. The 10th is a message of tientdhs000421 with one pending report. The setting moderation.context_window is removed INSIDE THE TEST to make the pre-condition "not set (default 6)" true: kept-shared.json holds it with the value 6.
- **Input:** user = sm.binhnv; messageId = the 10th message; reason = "Kiểm tra ngữ cảnh trước khi quyết định"
- **Return:** { window: 6, messages: 13 } – 6 messages before, the reported one, 6 after, from that chat only, read only
- **Exception:** N/A
- **Log Message:** CHAT_CONTEXT_VIEW { reportMessageId, groupId, reason }, written BEFORE the messages are returned (a failed log fails the read)
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC038  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The same message has a pending report.
- **Input:** user = sm.binhnv; reason not sent
- **Return:** N/A (nothing read)
- **Exception:** 400 MSG_VIEW_REASON_REQUIRED, details { field: "reason" }
- **Log Message:** none – the reason is checked before the log is written
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC039  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. Every report of the message has already been decided.
- **Input:** user = sm.binhnv; reason = "Xem lại"
- **Return:** N/A
- **Exception:** 403 MSG_REPORT_CLOSED – the chat can no longer be read once the reports are handled
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC040  (Abnormal, Round 3: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js --full, port 55433, full sample data), rolled back after the test. The message has a pending report.
- **Input:** user = vuhtgv000015; activeRole = TEACHER; reason = "Xem thử"
- **Return:** N/A
- **Exception:** 403 FORBIDDEN – the School Manager only, checked in the service as well as on the route
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


---

## Sheet `utils`

**Module:** utils  (Shared by several features)


### checkPasswordRules()  –  password.js  –  Quốc

#### UTC001  (Boundary, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Abcd@123" (8 characters); { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** []
- **Exception:** N/A
- **Log Message:** N/A

#### UTC002  (Boundary, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Abc@123" (7 characters); { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["LENGTH"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC003  (Boundary, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Abcd@123" x 4 (32 characters); { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** []
- **Exception:** N/A
- **Log Message:** N/A

#### UTC004  (Boundary, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Abcd@123" x 4 + "x" (33 characters); { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["LENGTH"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC005  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "abcd@123"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["UPPERCASE"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC006  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "ABCD@123"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["LOWERCASE"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC007  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Abcd@efg"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["DIGIT"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC008  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Abcd1234"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["SPECIAL"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC009  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Baopg@123"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["NO_IDENTIFIER"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC010  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Xy@0905000033"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["NO_IDENTIFIER"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC011  (Normal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "Baopg@123"; { username, phone } = { } (none)
- **Return:** []
- **Exception:** N/A
- **Log Message:** N/A

#### UTC012  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** password = "abc"; { username, phone } = { username: "baopg", phone: "0905000033" }
- **Return:** ["LENGTH", "UPPERCASE", "DIGIT", "SPECIAL"]
- **Exception:** N/A
- **Log Message:** N/A


### containsPattern()  –  search.js  –  Quốc

#### UTC013  (Normal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "Nguyễn"; max = not sent (100)
- **Return:** "%nguyen%"
- **Exception:** N/A
- **Log Message:** N/A

#### UTC014  (Normal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "  Văn  "; max = not sent (100)
- **Return:** "%van%"
- **Exception:** N/A
- **Log Message:** N/A

#### UTC015  (Normal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "ĐỨC"; max = not sent (100)
- **Return:** "%duc%"
- **Exception:** N/A
- **Log Message:** N/A

#### UTC016  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "50%"; max = not sent (100)
- **Return:** "%50\%%"
- **Exception:** N/A
- **Log Message:** N/A

#### UTC017  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "a_b"; max = not sent (100)
- **Return:** "%a\_b%"
- **Exception:** N/A
- **Log Message:** N/A

#### UTC018  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = ""; max = not sent (100)
- **Return:** null
- **Exception:** N/A
- **Log Message:** N/A

#### UTC019  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "   "; max = not sent (100)
- **Return:** null
- **Exception:** N/A
- **Log Message:** N/A

#### UTC020  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = null; max = not sent (100)
- **Return:** null
- **Exception:** N/A
- **Log Message:** N/A

#### UTC021  (Abnormal, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = 123 (a number); max = not sent (100)
- **Return:** null
- **Exception:** N/A
- **Log Message:** N/A

#### UTC022  (Boundary, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = a text of 150 letters "a"; max = not sent (100)
- **Return:** "%" + 100 letters "a" + "%"
- **Exception:** N/A
- **Log Message:** N/A

#### UTC023  (Boundary, Round 1: Pending)

- **Pre-conditions:** N/A
- **Input:** value = "Nguyễn"; max = 5
- **Return:** "%nguye%"
- **Exception:** N/A
- **Log Message:** N/A


### vietnameseNameOrder()  –  nameSort.js  –  Anh

#### UTC024  (Normal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** column = "u.full_name"
- **Return:** two ORDER BY terms: the given name (last word), then the normalised full name, both COLLATE "vi-VN-x-icu"
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC025  (Normal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** column = "full_name" (no alias)
- **Return:** the same two terms built on full_name
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC026  (Normal, Round 3: Passed)

- **Pre-conditions:** PostgreSQL built with ICU (local test DB).
- **Input:** ORDER BY the result; names = "Trần Bảo", "Nguyễn Văn An"
- **Return:** "Nguyễn Văn An", "Trần Bảo" (sorted by the given name)
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC027  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB.
- **Input:** names = "Trần An", "Lê An"
- **Return:** "Lê An", "Trần An" (same given name: the whole name decides)
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC028  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB.
- **Input:** names = "Lê Ân", "Lê An", "Lê Ăn"
- **Return:** "Lê An", "Lê Ăn", "Lê Ân" (a < ă < â)
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC029  (Boundary, Round 3: Passed)

- **Pre-conditions:** Local test DB.
- **Input:** names = "  Nguyễn   Văn  Bình  ", "Nguyễn Văn An"
- **Return:** "Nguyễn Văn An" first; extra spaces do not change the order
- **Exception:** N/A
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC030  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** column = "u.full_name; DROP TABLE users"
- **Return:** N/A
- **Exception:** Error "vietnameseNameOrder: invalid column reference …"
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC031  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** column = ""
- **Return:** N/A
- **Exception:** Error "vietnameseNameOrder: invalid column reference"
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).

#### UTC032  (Abnormal, Round 3: Passed)

- **Pre-conditions:** N/A
- **Input:** column = "public.users.full_name" (two dots)
- **Return:** N/A
- **Exception:** Error "vietnameseNameOrder: invalid column reference"
- **Log Message:** N/A
- **Note:** Data moved to seed-full 11/12/2026. Round 3 recorded 11/12/2026 from the automated Vitest run (npm test: 249 node:test + 304 Vitest passed, 0 failed).


### planUsernames()  –  username.js  –  Linh

#### UTC033  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ fullName "Nguyễn Thế Anh", roles ["STUDENT"], student { studentCode "HS0123" } }]
- **Return:** ["anhnths0123"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC034  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ fullName "Nguyễn Thế Anh", roles ["TEACHER"], teacher { teacherCode "GV0042" } }]
- **Return:** ["anhntgv0042"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC035  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["SCHOOL_MANAGER"] }, { "Trần Văn Bình", ["PARENT"] }, { "Lê Hoa", ["SYSTEM_ADMIN"] }]
- **Return:** ["sm.anhnt", "ph.binhtv", "sa.hoal"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC036  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["TEACHER", "PARENT", "SCHOOL_MANAGER"], teacher { teacherCode "GV0042" } }]
- **Return:** ["anhntgv0042"] (Teacher format first)
- **Exception:** N/A
- **Log Message:** N/A

#### UTC037  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool. No ph.anhnt* in users.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["PARENT"] }, { "Ngô Thị Anh", ["PARENT"] }] (same stem in one list)
- **Return:** ["ph.anhnt", "ph.anhnt1"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC038  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool. users already has ph.anhnt and ph.anhnt1.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["PARENT"] }]
- **Return:** ["ph.anhnt2"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC039  (Normal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool. users already has anhnths0123.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["STUDENT"], student { studentCode "HS0123" } }]
- **Return:** ["anhnths01231"]
- **Exception:** N/A
- **Log Message:** N/A

#### UTC040  (Boundary, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool. users has ph.anhntx, phxanhnt, ph.anhnt.1.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["PARENT"] }]
- **Return:** ["ph.anhnt"] (only stem + digits count as taken)
- **Exception:** N/A
- **Log Message:** N/A

#### UTC041  (Boundary, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ "Đặng Đức Đạt", ["PARENT"] }]
- **Return:** ["ph.datdd"] (accents and đ removed)
- **Exception:** N/A
- **Log Message:** N/A

#### UTC042  (Boundary, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ "!!!", ["PARENT"] }, { "2024", ["SCHOOL_MANAGER"] }]
- **Return:** ["ph.user", "sm.u2024"] (never empty, never all digits)
- **Exception:** N/A
- **Log Message:** N/A

#### UTC043  (Boundary, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = []
- **Return:** [] (no query sent)
- **Exception:** N/A
- **Log Message:** N/A

#### UTC044  (Abnormal, Round 1: Passed)

- **Pre-conditions:** Local test DB (dev-local-db.js), rolled back after the test. db = pool.
- **Input:** accounts = [{ "Nguyễn Thế Anh", ["TEACHER"], teacher { teacherCode "" } }, { "Nguyễn Thế Anh", ["SCHOOL_MANAGER"] }]
- **Return:** ["anhnt", "sm.anhnt"] (no code: name only)
- **Exception:** N/A
- **Log Message:** N/A
