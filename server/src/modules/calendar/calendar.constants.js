// FE-10 class calendar (Dung, It3) – constants and API error codes. The client maps each code to Vietnamese in
// client/src/messages.js.

export const ROLES = Object.freeze({
  SCHOOL_MANAGER: 'SCHOOL_MANAGER',
  TEACHER: 'TEACHER',
  STUDENT: 'STUDENT',
  PARENT: 'PARENT',
});

export const TIME_ZONE = 'Asia/Ho_Chi_Minh';

export const EVENT_LIMITS = Object.freeze({
  TITLE_MAX: 255, // class_events.title VARCHAR(255)
  DESCRIPTION_MAX: 2000, // ASSUMPTION: same limit as a chat message (business rules §6)
  VIEWERS_MAX: 100, // ASSUMPTION: people picked one by one; whole groups use the three tick boxes
  RANGE_MAX_DAYS: 62, // a list request covers at most two months (month view + the days around it)
});

// Time rules per event category (30/11/2026, Dung – proposed, waiting for Quoc; calendar.slots.js).
export const EVENT_RULES = Object.freeze({
  DAY_FROM: '07:00', // ASSUMPTION: meetings outside lessons only between 07:00 and 21:00
  DAY_TO: '21:00',
  MIN_FREE_MINUTES: 30, // a free window shorter than this is not offered on the form
  TEST_MAX_PERIODS: 2, // a test covers 1 or 2 consecutive lessons of its subject
  NEXT_FREE_DAYS: 14, // "Gần nhất: …" looks this many days ahead when the chosen day is full
  MEETING_MIN_MINUTES: 15, // ASSUMPTION: a parent / class meeting lasts at least 15 minutes
});
// Who must be in the audience of each category (30/11/2026): a test, a deadline and a class meeting are for the
// students; a parent meeting is for the parents.
export const REQUIRED_AUDIENCE = Object.freeze({
  TEST: 'forStudents',
  DEADLINE: 'forStudents',
  CLASS_MEETING: 'forStudents',
  PARENT_MEETING: 'forParents',
});
// Categories that cannot overlap each other in the same class: two tests at the same time, or two meetings (both need
// the homeroom teacher) – a duplicate or a mistake.
export const NO_OVERLAP_CATEGORIES = Object.freeze(['TEST', 'PARENT_MEETING', 'CLASS_MEETING']);
export const OVERLAP_GROUP = Object.freeze({
  TEST: ['TEST'],
  PARENT_MEETING: ['PARENT_MEETING', 'CLASS_MEETING'],
  CLASS_MEETING: ['PARENT_MEETING', 'CLASS_MEETING'],
});
export const CATEGORY = Object.freeze({
  TEST: 'TEST',
  DEADLINE: 'DEADLINE',
  PARENT_MEETING: 'PARENT_MEETING',
  CLASS_MEETING: 'CLASS_MEETING',
  OTHER: 'OTHER',
});
export const HOMEROOM_CATEGORIES = Object.freeze([CATEGORY.PARENT_MEETING, CATEGORY.CLASS_MEETING]);

export const ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'MSG_INVALID_INPUT',
  INVALID_DATE: 'MSG_INVALID_DATE',
  RANGE: 'MSG_EVENT_RANGE', // details: { max } – list from / to
  NOT_FOUND: 'MSG_EVENT_NOT_FOUND', // missing, deleted or outside the user's audience (same answer)
  NOT_OWNER: 'MSG_EVENT_NOT_OWNER', // 403 – only the creator updates / deletes
  STARTED: 'MSG_EVENT_STARTED', // 409 – the event already started: read only
  CLASS_NOT_ALLOWED: 'MSG_EVENT_CLASS_NOT_ALLOWED', // 403 – not homeroom teacher nor teaching the class
  GENERAL_HOMEROOM_ONLY: 'MSG_EVENT_GENERAL_HOMEROOM_ONLY', // 403 – event without subject
  SUBJECT_NOT_TAUGHT: 'MSG_EVENT_SUBJECT_NOT_TAUGHT', // 403 – no assignment for that subject on the event's date
  CATEGORY: 'MSG_EVENT_CATEGORY', // unknown category
  TITLE: 'MSG_EVENT_TITLE', // details: { reason: REQUIRED | TOO_LONG, max }
  DESCRIPTION: 'MSG_EVENT_DESCRIPTION', // details: { max }
  TIME: 'MSG_EVENT_TIME', // details: { reason: PAST | END_BEFORE_START | END_OTHER_DAY | OUTSIDE_YEAR, min?, max? }
  VIEWERS: 'MSG_EVENT_VIEWERS', // details: { reason: TOO_MANY | NOT_IN_CLASS, max?, userIds? }
  CATEGORY_HOMEROOM_ONLY: 'MSG_EVENT_CATEGORY_HOMEROOM_ONLY', // 403 – parent / class meeting: homeroom teacher only
  TEST_PERIOD: 'MSG_EVENT_TEST_PERIOD', // details: { reason: NO_SUBJECT | NO_LESSON | NOT_LESSON | TOO_MANY, subjectName?, max? }
  AUDIENCE: 'MSG_EVENT_AUDIENCE', // details: { required: forStudents | forParents, category }
  DUPLICATE: 'MSG_EVENT_DUPLICATE', // 409 – details: { category, subjectName, start, end, title }
  DEADLINE_SUBJECT: 'MSG_EVENT_DEADLINE_SUBJECT', // a deadline belongs to a subject
  BUSY: 'MSG_EVENT_BUSY', // details: { reason: END_REQUIRED | TOO_SHORT | OUTSIDE_HOURS | CLASS_LESSON | TEACHER_LESSON, min?, from?, to?, lesson? }
  CHANGED: 'MSG_EVENT_CHANGED', // 409 – someone saved the event after this form was opened (stamp differs)
  SCHOOL_YEAR_ENDED: 'MSG_SCHOOL_YEAR_ENDED',
  NOT_READY: 'MSG_CALENDAR_NOT_READY', // tables missing on this database
});

// Notification texts (Vietnamese is shown to users as stored, like FE-13 maintenance notifications).
export const NOTIFICATION = Object.freeze({
  TYPE: 'CLASS_EVENT',
  TARGET: 'CLASS_EVENT',
});

// School calendar (13/11/2026, Dung) – school-wide dates set by the School Manager (table school_events, proposed
// patch_v0.3_school_events.sql). Shown on the school feed ("Lịch sắp tới của trường"), on /school-events and in the
// class calendar of the grade concerned.
export const SCHOOL_EVENT_LIMITS = Object.freeze({
  TITLE_MAX: 200, // ASSUMPTION (column is 255)
  LOCATION_MAX: 255,
  DESCRIPTION_MAX: 2000, // ASSUMPTION: same as class events
  UPCOMING_MAX: 50, // ?limit= of the upcoming / past lists
  RANGE_MAX_DAYS: 62,
});

export const SCHOOL_EVENT_CODES = Object.freeze({
  NOT_FOUND: 'MSG_SCHOOL_EVENT_NOT_FOUND',
  TITLE: 'MSG_SCHOOL_EVENT_TITLE', // details: { reason: REQUIRED | TOO_LONG, max }
  LOCATION: 'MSG_SCHOOL_EVENT_LOCATION', // details: { max }
  DESCRIPTION: 'MSG_SCHOOL_EVENT_DESCRIPTION', // details: { max }
  TIME: 'MSG_SCHOOL_EVENT_TIME', // details: { reason: PAST | END_BEFORE_START | NO_YEAR | OUTSIDE_YEAR, min?, max? }
  GRADE: 'MSG_SCHOOL_EVENT_GRADE', // unknown grade level
  CHANGED: 'MSG_SCHOOL_EVENT_CHANGED', // 409 – stale stamp
  DUPLICATE: 'MSG_SCHOOL_EVENT_DUPLICATE', // 409 – same name, same day, same audience
  NOT_READY: 'MSG_SCHOOL_EVENTS_NOT_READY', // 503 – table school_events missing (patch not run)
});
