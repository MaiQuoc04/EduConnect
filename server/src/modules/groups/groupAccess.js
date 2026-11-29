import { notFound } from '../../utils/AppError.js';

// FE-04 shared group access (owner: Khanh). Who may open which group, by the active role (permissions.md notes 3, 4).
// Meant to be reused by FE-05 Group Feed and FE-06 Messaging before they read or write a group's content:
//   const group = await findGroupForUser(pool, req.user, req.params.groupId);
//   if (!group.canSeeContent) throw forbidden();
// Covers the class groups (GENERAL / STUDENT / PARENT), the school-wide TEACHER_SCHOOL group and class teams
// (TEAM_CHAT, UC-35, with or without a class: a teacher team has none); 1-1 chats (DIRECT) are not handled here.

// SQL condition: the school year of the class ($classId, an SQL expression) has been reached for Students and
// Parents (Khanh 29/11/2026). A year shows only once no school year that started before it is still running: a
// class of next year (filled early, while this year still runs) stays hidden from its students and their parents
// until this year ends – then it shows to everyone at the same time (summer, in time for the first day). The rule
// follows the school calendar, not the person, so a parent of several children sees the same years for all of
// them. Teachers are not limited (they prepare next year's classes). Also used by FE-06 1-1 chats (direct.service.js).
export const yearReachedSql = (classId) => `NOT EXISTS (
    SELECT 1 FROM classes vis_c
    JOIN school_years vis_y ON vis_y.school_year_id = vis_c.school_year_id
    JOIN school_years vis_p ON vis_p.start_date < vis_y.start_date AND vis_p.end_date >= CURRENT_DATE
    WHERE vis_c.class_id = ${classId})`;

// SQL condition on the group alias `g`: true when the user ($user) acting as $role may see the group.
// Students and Parents: only groups of a school year that has been reached (yearReachedSql).
// School Manager: every class group (lists and members only) and the teacher group. Others: groups they are an
// active member of (left_at IS NULL), limited to what the active role explains (same model as classGroups.js:
// subject teachers are in GENERAL only, the homeroom teacher in all three), so a teacher who is also a parent sees
// only their teaching groups while acting as a teacher. Teams (UC-35): their members only, through the same class
// link as the active role; never the School Manager (business-rules §2: no class chats).
export function groupScopeSql(user, role) {
  return `(
    g.deleted_at IS NULL
    AND g.group_type IN ('GENERAL', 'STUDENT', 'PARENT', 'TEACHER_SCHOOL', 'TEAM_CHAT')
    AND (g.class_id IS NULL OR EXISTS (SELECT 1 FROM classes sc WHERE sc.class_id = g.class_id AND sc.deleted_at IS NULL))
    AND (
      (${role} = 'SCHOOL_MANAGER' AND g.group_type <> 'TEAM_CHAT')
      OR (
        EXISTS (SELECT 1 FROM group_members sm
                WHERE sm.group_id = g.group_id AND sm.user_id = ${user} AND sm.left_at IS NULL)
        AND (
          (${role} = 'TEACHER' AND (
             g.group_type = 'TEACHER_SCHOOL'
             OR (g.group_type = 'TEAM_CHAT' AND g.class_id IS NULL)
             OR EXISTS (SELECT 1 FROM classes sc JOIN teachers st ON st.teacher_id = sc.homeroom_teacher_id
                        WHERE sc.class_id = g.class_id AND st.user_id = ${user})
             OR (g.group_type IN ('GENERAL', 'TEAM_CHAT') AND EXISTS (
                   SELECT 1 FROM teaching_assignments sa JOIN teachers st ON st.teacher_id = sa.teacher_id
                   WHERE sa.class_id = g.class_id AND sa.deleted_at IS NULL AND sa.end_date >= CURRENT_DATE
                     AND st.user_id = ${user}))))
          OR (${role} = 'STUDENT' AND g.group_type IN ('GENERAL', 'STUDENT', 'TEAM_CHAT') AND EXISTS (
                SELECT 1 FROM class_enrollments se JOIN students ss ON ss.student_id = se.student_id
                WHERE se.class_id = g.class_id AND ss.user_id = ${user})
              AND ${yearReachedSql('g.class_id')})
          OR (${role} = 'PARENT' AND g.group_type IN ('GENERAL', 'PARENT', 'TEAM_CHAT') AND EXISTS (
                SELECT 1 FROM class_enrollments se
                JOIN student_parents sp ON sp.student_id = se.student_id
                JOIN parents sx ON sx.parent_id = sp.parent_id
                WHERE se.class_id = g.class_id AND sx.user_id = ${user})
              AND ${yearReachedSql('g.class_id')})
        )
      )
    )
  )`;
}

// The group if the user may see it, with what they may do; otherwise 404 (the group's existence is not revealed).
//   readOnly         – the class belongs to an ended school year (business-rules §4: last year's groups are read only)
//   canSeeContent    – feed / chat; false for the School Manager in class groups (business-rules §2)
//   canAddMembers    – UC-32: School Manager in a class group, the leader in a team; open year only (17/11/2026)
//   canRemoveMembers – UC-33: the leader in a team only, open year (17/11/2026: nobody in the class groups)
//   canManageMembers – either of the two
//   canSetNickname   – UC-34: the class's homeroom teacher only, open year
//   canLeave         – leave a team (TEAM_CHAT) of an open year; the three class groups cannot be left
export async function findGroupForUser(db, user, groupId) {
  const id = Number(groupId);
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound('MSG_GROUP_NOT_FOUND', 'Group not found.');
  const { rows } = await db.query(
    `SELECT g.group_id AS "groupId", g.group_name AS "groupName", g.group_type AS "groupType",
            g.require_approval AS "requireApproval", g.created_at AS "createdAt", g.class_id AS "classId",
            COALESCE(CURRENT_DATE > sy.end_date, FALSE) AS "readOnly",
            COALESCE(ht.user_id = $2, FALSE) AS "isHomeroom", cb.full_name AS "createdByName",
            g.leader_id AS "leaderId"
     FROM groups g
     LEFT JOIN users cb ON cb.user_id = g.created_by
     LEFT JOIN classes c ON c.class_id = g.class_id
     LEFT JOIN school_years sy ON sy.school_year_id = c.school_year_id
     LEFT JOIN teachers ht ON ht.teacher_id = c.homeroom_teacher_id
     WHERE g.group_id = $1 AND ${groupScopeSql('$2', '$3')}`,
    [id, user.userId, user.activeRole],
  );
  if (!rows.length) throw notFound('MSG_GROUP_NOT_FOUND', 'Group not found.');
  const group = rows[0];
  // The three class groups (teams, TEAM_CHAT, have a class too).
  const isClassGroup = ['GENERAL', 'STUDENT', 'PARENT'].includes(group.groupType);
  const manager = user.activeRole === 'SCHOOL_MANAGER';
  // Members (Khanh's decision 17/11/2026, business-rules §4): nobody removes anyone from the three class groups
  // (membership follows the class); only the School Manager adds people of the class who are missing (e.g. a student
  // who transferred in). In a team only the leader adds people (same class, or teachers for a teacher team) and
  // removes members.
  const leader = group.groupType === 'TEAM_CHAT' && group.leaderId === user.userId;
  const canAddMembers = !group.readOnly && ((isClassGroup && manager) || leader);
  const canRemoveMembers = !group.readOnly && leader;
  return {
    ...group,
    canSeeContent: !(manager && group.classId !== null),
    canAddMembers,
    canRemoveMembers,
    canManageMembers: canAddMembers || canRemoveMembers,
    canSetNickname: isClassGroup && !group.readOnly && user.activeRole === 'TEACHER' && group.isHomeroom,
    canLeave: group.groupType === 'TEAM_CHAT' && !group.readOnly,
  };
}
