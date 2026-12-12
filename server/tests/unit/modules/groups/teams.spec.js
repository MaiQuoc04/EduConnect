// Report 5.1, sheet "groups" (FE-04, KhanhND): createTeam() – teams.service.js, UTC001..UTC021, and leaveTeam() –
// teams.service.js, UTC022..UTC031.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data, class 10A1 of 2026-2027 and the teacher group "Giáo viên toàn trường":
//   tientdhs000421 Trần Đăng Tiến, student of 10A1      lydths000430   Đinh Thu Ly, student of 10A1
//   vuhtgv000015   Huỳnh Thành Vũ, homeroom of 10A1     tudkgv000010   Dương Kim Tú, teaches Tiếng Anh in 10A1
//   dungpngv000005 Phan Ngọc Dung, teaches Ngữ văn in 10A1 (the three teachers are in the teacher group)
//   ph.trungtk1, ph.hangtq parents of tientdhs000421    ph.ngantn      parent of lydths000430
//   anbghs000418   Bùi Gia An, student of 11D1 only     sm.binhnv      School Manager, member of the teacher group
// ph.hangtq is LOCKED inside the test where a locked parent is needed. 2027-2028 is the next school year (not started):
// its class 11A1 (seed-full, no student yet) is used for the "next year" case, with students added in the transaction.
import { describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { createTeam, leaveTeam } = await import('@src/modules/groups/teams.service.js');
const { pool } = await import('@src/config/db.js');

const A = 'tientdhs000421';
const B = 'lydths000430';
const HOMEROOM = 'vuhtgv000015';
const ENGLISH = 'tudkgv000010';
const LITERATURE = 'dungpngv000005';
const PARENT_A = 'ph.trungtk1';
const PARENT_A2 = 'ph.hangtq';
const PARENT_B = 'ph.ngantn';
const OTHER_CLASS = 'anbghs000418';
const TEACHER_GROUP = 'Giáo viên toàn trường';
const ROLE = { [A]: 'STUDENT', [B]: 'STUDENT', [OTHER_CLASS]: 'STUDENT', [PARENT_A]: 'PARENT', 'sm.binhnv': 'SCHOOL_MANAGER' };

const num = (sql, params) => value(sql, params).then(Number);
const actor = (username) => actorOf(username, ROLE[username] ?? 'TEACHER');
const classId = (name, year = '2026-2027') =>
  num(
    `SELECT c.class_id FROM classes c JOIN school_years sy USING (school_year_id)
     WHERE c.class_name = $1 AND sy.year_name = $2 AND c.deleted_at IS NULL`,
    [name, year],
  );
const generalGroupOf = async (name, year = '2026-2027') =>
  num(`SELECT group_id FROM groups WHERE class_id = $1 AND group_type = 'GENERAL'`, [await classId(name, year)]);
const teacherGroup = () => num('SELECT group_id FROM groups WHERE group_name = $1 AND class_id IS NULL', [TEACHER_GROUP]);
const usersOf = (names) => Promise.all(names.map(userId)).then((list) => list.map(Number));
const lock = (username) => pool.query(`UPDATE users SET status = 'LOCKED' WHERE username = $1`, [username]);
const leave = async (groupId, username) =>
  pool.query('UPDATE group_members SET left_at = NOW() WHERE group_id = $1 AND user_id = $2', [groupId, await userId(username)]);
const endYear = () => pool.query(`UPDATE school_years SET end_date = CURRENT_DATE - 1 WHERE year_name = '2026-2027'`);

// createTeam by `who` in 10A1 (or `over.classId` / the teacher group) named "Nhóm Toán".
async function team(who, members, over = {}) {
  return createTeam(await actor(who), {
    classId: await classId('10A1'),
    teamName: 'Nhóm Toán',
    memberIds: await usersOf(members),
    ...over,
  });
}
// The saved team: type, leader, class, approval, active members and the TEAM_CREATED line.
async function expectTeam(r, n, leader, { inClass = true } = {}) {
  expect(r.memberCount).toBe(n);
  const { rows } = await pool.query(
    'SELECT group_type AS "type", leader_id AS "leader", class_id AS "classId", require_approval AS "approval" FROM groups WHERE group_id = $1',
    [r.groupId],
  );
  expect(rows[0]).toEqual({
    type: 'TEAM_CHAT',
    leader: Number(await userId(leader)),
    classId: inClass ? await classId('10A1') : null,
    approval: false,
  });
  expect(await num('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND left_at IS NULL', [r.groupId])).toBe(n);
  expect(await num(`SELECT COUNT(*) FROM messages WHERE group_id = $1 AND system_event = 'TEAM_CREATED'`, [r.groupId])).toBe(1);
}
// n active members of the general group of 10A1 other than tientdhs000421 (students, teachers, parents).
async function classmates(n) {
  const { rows } = await pool.query(
    `SELECT m.user_id FROM group_members m JOIN users u ON u.user_id = m.user_id
     WHERE m.group_id = $1 AND m.left_at IS NULL AND u.status = 'ACTIVE' AND u.username <> $2
       AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r USING (role_id)
                       WHERE ur.user_id = u.user_id AND r.role_code = 'SCHOOL_MANAGER')
     ORDER BY m.user_id LIMIT $3`,
    [await generalGroupOf('10A1'), A, n],
  );
  expect(rows).toHaveLength(n);
  return rows.map((r) => Number(r.user_id));
}

const NAME_LENGTH = { status: 400, code: 'MSG_TEAM_NAME_LENGTH', message: 'A team name has 2–100 characters.' };
const NOT_ELIGIBLE = { status: 400, code: 'MSG_TEAM_MEMBER_NOT_ELIGIBLE', message: 'Some people cannot join this team.' };
const SCHOOL = { source: 'TEACHER_SCHOOL', classId: undefined };
const LEADER_INVALID = { status: 400, code: 'MSG_TEAM_LEADER_INVALID', message: 'Please choose another member of the team.' };
const MUST_TRANSFER = { status: 409, code: 'MSG_TEAM_LEADER_MUST_TRANSFER', message: 'Choose the new team leader before leaving.' };

describe.skipIf(skipReason)('teams.service.js (local test database)', () => {
  rollbackEachTest();

  describe('createTeam() – teams.service.js', () => {
    test('UTC001 tientdhs000421 (Student), memberIds [lydths000430, vuhtgv000015] (2 others, minimum) -> team of 3', async () => {
      const r = await team(A, [B, HOMEROOM]);
      expect(r.groupName).toBe('Nhóm Toán');
      await expectTeam(r, 3, A);
    });

    test('UTC002 ph.trungtk1 (Parent), memberIds [ph.ngantn, vuhtgv000015] -> team of 3', async () => {
      await expectTeam(await team(PARENT_A, [PARENT_B, HOMEROOM]), 3, PARENT_A);
    });

    test('UTC003 vuhtgv000015 (Teacher), source TEACHER_SCHOOL, memberIds [dungpngv000005, tudkgv000010] -> team with no class', async () => {
      await expectTeam(await team(HOMEROOM, [LITERATURE, ENGLISH], SCHOOL), 3, HOMEROOM, { inClass: false });
    });

    test('UTC004 teamName "AB" (2 characters, minimum) -> team "AB"', async () => {
      const r = await team(A, [B, HOMEROOM], { teamName: 'AB' });
      expect(r.groupName).toBe('AB');
      await expectTeam(r, 3, A);
    });

    test('UTC005 teamName of 100 characters (maximum) -> team with that name', async () => {
      const r = await team(A, [B, HOMEROOM], { teamName: 'x'.repeat(100) });
      expect(r.groupName).toBe('x'.repeat(100));
      await expectTeam(r, 3, A);
    });

    test('UTC006 teamName "A" (1 character) -> 400 MSG_TEAM_NAME_LENGTH', async () => {
      await expect(team(A, [B, HOMEROOM], { teamName: 'A' })).rejects.toMatchObject(NAME_LENGTH);
    });

    test('UTC007 teamName of 101 characters -> 400 MSG_TEAM_NAME_LENGTH', async () => {
      await expect(team(A, [B, HOMEROOM], { teamName: 'x'.repeat(101) })).rejects.toMatchObject(NAME_LENGTH);
    });

    test('UTC008 54 other members of the general group of 10A1 -> memberCount 55 (maximum)', async () => {
      const r = await team(A, [], { memberIds: await classmates(54) });
      await expectTeam(r, 55, A);
    });

    test('UTC009 55 other members of the general group of 10A1 -> 400 MSG_TEAM_TOO_MANY', async () => {
      await expect(team(A, [], { memberIds: await classmates(55) })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TEAM_TOO_MANY',
        message: 'A team has at most 55 members.',
      });
    });

    test('UTC010 memberIds [lydths000430] (1 other) -> 400 MSG_TEAM_TOO_FEW', async () => {
      await expect(team(A, [B])).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TEAM_TOO_FEW',
        message: 'Please choose at least 2 other people.',
      });
    });

    test('UTC011 teamName "" -> 400 MSG_TEAM_NAME_REQUIRED', async () => {
      await expect(team(A, [B, HOMEROOM], { teamName: '' })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TEAM_NAME_REQUIRED',
        message: 'Please enter a team name.',
      });
    });

    test('UTC012 memberIds [lydths000430, lydths000430] -> 400 MSG_GROUP_MEMBER_DUPLICATE', async () => {
      await expect(team(A, [B, B])).rejects.toMatchObject({
        status: 400,
        code: 'MSG_GROUP_MEMBER_DUPLICATE',
        message: 'A person is listed twice.',
      });
    });

    test('UTC013 memberIds with the creator tientdhs000421 -> 400 MSG_TEAM_MEMBER_NOT_ELIGIBLE', async () => {
      await expect(team(A, [A, B, HOMEROOM])).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TEAM_MEMBER_NOT_ELIGIBLE',
        message: 'You are added to your team automatically.',
      });
    });

    test('UTC014 ph.trungtk1 adds ph.hangtq (LOCKED) -> 400 MSG_TEAM_MEMBER_NOT_ELIGIBLE', async () => {
      await lock(PARENT_A2);
      await expect(team(PARENT_A, [PARENT_B, PARENT_A2])).rejects.toMatchObject(NOT_ELIGIBLE);
    });

    test('UTC015 memberIds [lydths000430, anbghs000418 (11D1)] -> 400 MSG_TEAM_MEMBER_NOT_ELIGIBLE', async () => {
      await expect(team(A, [B, OTHER_CLASS])).rejects.toMatchObject(NOT_ELIGIBLE);
    });

    test('UTC016 tientdhs000421 creates a team in 11D1 -> 403 MSG_TEAM_CLASS_NOT_ALLOWED', async () => {
      await expect(team(A, [OTHER_CLASS, LITERATURE], { classId: await classId('11D1') })).rejects.toMatchObject({
        status: 403,
        code: 'MSG_TEAM_CLASS_NOT_ALLOWED',
        message: 'You can only create a team in one of your classes.',
      });
    });

    test('UTC017 school year 2026-2027 ended yesterday -> 409 MSG_SCHOOL_YEAR_ENDED', async () => {
      await endYear();
      await expect(team(A, [B, HOMEROOM])).rejects.toMatchObject({
        status: 409,
        code: 'MSG_SCHOOL_YEAR_ENDED',
        message: 'An ended school year cannot be changed.',
      });
    });

    test('UTC018 sm.binhnv (School Manager) creates a team in 10A1 -> 403 FORBIDDEN', async () => {
      await expect(team('sm.binhnv', [HOMEROOM, LITERATURE])).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
        message: 'You do not have permission to do this.',
      });
    });

    test('UTC019 tientdhs000421 (Student), source TEACHER_SCHOOL -> 403 MSG_TEAM_SCHOOL_NOT_ALLOWED', async () => {
      await expect(team(A, [B, HOMEROOM], SCHOOL)).rejects.toMatchObject({
        status: 403,
        code: 'MSG_TEAM_SCHOOL_NOT_ALLOWED',
        message: 'Only a teacher of the teacher group can do this.',
      });
    });

    test('UTC020 vuhtgv000015, source TEACHER_SCHOOL, memberIds [dungpngv000005, sm.binhnv] -> 400 MSG_TEAM_MEMBER_NOT_ELIGIBLE', async () => {
      await expect(team(HOMEROOM, [LITERATURE, 'sm.binhnv'], SCHOOL)).rejects.toMatchObject(NOT_ELIGIBLE);
    });

    test('UTC021 class 11A1 of 2027-2028 (not started) -> 409 MSG_TEAM_NOT_CURRENT_YEAR', async () => {
      const next = await classId('11A1', '2027-2028');
      const group = await generalGroupOf('11A1', '2027-2028');
      for (const s of [A, B]) {
        await pool.query(
          'INSERT INTO class_enrollments (student_id, class_id) SELECT student_id, $2 FROM students WHERE user_id = $1',
          [await userId(s), next],
        );
        await pool.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)', [group, await userId(s)]);
      }
      await expect(team(A, [B, HOMEROOM], { classId: next })).rejects.toMatchObject({
        status: 409,
        code: 'MSG_TEAM_NOT_CURRENT_YEAR',
        message: 'Teams can only be created in a class of the current school year.',
      });
    });
  });

  describe('leaveTeam() – teams.service.js', () => {
    // Team T of 10A1 created by tientdhs000421 (leader) with lydths000430 and vuhtgv000015.
    const teamT = async () => (await team(A, [B, HOMEROOM])).groupId;
    const leaderOf = (g) => num('SELECT leader_id FROM groups WHERE group_id = $1', [g]);
    const leftAt = async (g, username) =>
      value('SELECT left_at FROM group_members WHERE group_id = $1 AND user_id = $2', [g, await userId(username)]);
    const systemLines = async (g) =>
      (
        await pool.query(`SELECT system_event FROM messages WHERE group_id = $1 AND message_type = 'SYSTEM' ORDER BY message_id`, [g])
      ).rows.map((r) => r.system_event);
    const leaveAs = async (who, g, newLeader) =>
      leaveTeam(await actor(who), g, newLeader === undefined ? undefined : { newLeaderId: newLeader });

    test('UTC022 lydths000430 (member) leaves T -> teamClosed false, leader unchanged, line MEMBER_LEFT', async () => {
      const g = await teamT();
      expect(await leaveAs(B, g)).toEqual({ groupId: g, teamClosed: false });
      expect(await leftAt(g, B)).not.toBe(null);
      expect(await leaderOf(g)).toBe(Number(await userId(A)));
      expect(await systemLines(g)).toEqual(['TEAM_CREATED', 'MEMBER_LEFT']);
    });

    test('UTC023 tientdhs000421 (leader) leaves, newLeaderId = lydths000430 -> leader lydths000430, lines LEADER_CHANGED, MEMBER_LEFT', async () => {
      const g = await teamT();
      expect(await leaveAs(A, g, Number(await userId(B)))).toEqual({ groupId: g, teamClosed: false });
      expect(await leaderOf(g)).toBe(Number(await userId(B)));
      expect(await leftAt(g, A)).not.toBe(null);
      expect(await systemLines(g)).toEqual(['TEAM_CREATED', 'LEADER_CHANGED', 'MEMBER_LEFT']);
    });

    test('UTC024 newLeaderId = lydths000430 (LOCKED) -> leader lydths000430 (a locked member may be chosen)', async () => {
      const g = await teamT();
      await lock(B);
      expect((await leaveAs(A, g, Number(await userId(B)))).teamClosed).toBe(false);
      expect(await leaderOf(g)).toBe(Number(await userId(B)));
    });

    test('UTC025 leader is the last member -> teamClosed true, team soft-deleted, no new line', async () => {
      const g = await teamT();
      await leave(g, B);
      await leave(g, HOMEROOM);
      expect(await leaveAs(A, g)).toEqual({ groupId: g, teamClosed: true });
      expect(await leftAt(g, A)).not.toBe(null);
      expect(await value('SELECT deleted_at FROM groups WHERE group_id = $1', [g])).not.toBe(null);
      expect(await systemLines(g)).toEqual(['TEAM_CREATED']);
    });

    test('UTC026 leader leaves without newLeaderId -> 409 MSG_TEAM_LEADER_MUST_TRANSFER', async () => {
      const g = await teamT();
      await expect(leaveAs(A, g)).rejects.toMatchObject(MUST_TRANSFER);
      expect(await leftAt(g, A)).toBe(null);
    });

    test('UTC027 newLeaderId = tientdhs000421 (self) -> 400 MSG_TEAM_LEADER_INVALID', async () => {
      const g = await teamT();
      await expect(leaveAs(A, g, Number(await userId(A)))).rejects.toMatchObject(LEADER_INVALID);
    });

    test('UTC028 newLeaderId = tudkgv000010 (not in the team) -> 400 MSG_TEAM_LEADER_INVALID', async () => {
      const g = await teamT();
      await expect(leaveAs(A, g, Number(await userId(ENGLISH)))).rejects.toMatchObject(LEADER_INVALID);
    });

    test('UTC029 tientdhs000421 leaves the general group of 10A1 -> 403 MSG_GROUP_CANNOT_LEAVE', async () => {
      await expect(leaveAs(A, await generalGroupOf('10A1'))).rejects.toMatchObject({
        status: 403,
        code: 'MSG_GROUP_CANNOT_LEAVE',
        message: 'Class groups cannot be changed this way; only teams can.',
      });
    });

    test('UTC030 anbghs000418 (not in the team) leaves T -> 404 MSG_GROUP_NOT_FOUND', async () => {
      const g = await teamT();
      await expect(leaveAs(OTHER_CLASS, g)).rejects.toMatchObject({ status: 404, code: 'MSG_GROUP_NOT_FOUND', message: 'Group not found.' });
    });

    test('UTC031 school year 2026-2027 ended yesterday, lydths000430 leaves T -> 409 MSG_GROUP_READ_ONLY', async () => {
      const g = await teamT();
      await endYear();
      await expect(leaveAs(B, g)).rejects.toMatchObject({
        status: 409,
        code: 'MSG_GROUP_READ_ONLY',
        message: 'The school year has ended; the group is read only.',
      });
    });
  });
});
