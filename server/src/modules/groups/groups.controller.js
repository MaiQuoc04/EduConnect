import { pool } from '../../config/db.js';
import { messageableUsers } from '../conversations/direct.service.js';
import * as groupService from './groups.service.js';
import * as memberService from './groupMembers.service.js';
import * as teamService from './teams.service.js';

export async function list(req, res) {
  res.json(await groupService.listMyGroups(req.user, { schoolYearId: req.query.schoolYearId }));
}

export async function detail(req, res) {
  res.json(await groupService.getGroup(req.user, req.params.id));
}

// UC-31 + FE-06 UC-49 shortcut: each member also carries canMessage (the active role may open a 1-1 chat with them:
// in reach and active, never oneself) and directGroupId (their existing 1-1 chat, if any).
export async function members(req, res) {
  const result = await groupService.listMembers(req.user, req.params.id);
  const reach = await messageableUsers(
    pool,
    req.user,
    result.members.map((m) => m.userId),
  );
  res.json({
    ...result,
    members: result.members.map((m) => ({
      ...m,
      canMessage: reach.has(m.userId),
      directGroupId: reach.get(m.userId) ?? null,
    })),
  });
}

export async function candidates(req, res) {
  res.json(await memberService.listCandidates(req.user, req.params.id));
}

export async function addMembers(req, res) {
  res.status(201).json(await memberService.addMembers(req.user, req.params.id, req.body?.userIds));
}

export async function removeMember(req, res) {
  res.json(await memberService.removeMember(req.user, req.params.id, req.params.userId));
}

export async function setNickname(req, res) {
  res.json(await memberService.setNickname(req.user, req.params.id, req.params.userId, req.body?.nickname));
}

export async function teamOptions(req, res) {
  res.json(await teamService.teamOptions(req.user));
}

export async function createTeam(req, res) {
  const { source, classId, teamName, memberIds } = req.body ?? {};
  res.status(201).json(await teamService.createTeam(req.user, { source, classId, teamName, memberIds }));
}

// Leave a team; the leader leaving while others remain sends { newLeaderId } (business-rules §4, 15/11/2026).
export async function leave(req, res) {
  res.json(await teamService.leaveTeam(req.user, req.params.id, { newLeaderId: req.body?.newLeaderId }));
}

// Team leader hands the leadership over: { userId }
export async function setLeader(req, res) {
  res.json(await teamService.transferLeader(req.user, req.params.id, req.body?.userId));
}

// Any member renames a team: { groupName }
export async function rename(req, res) {
  res.json(await teamService.renameTeam(req.user, req.params.id, req.body?.groupName));
}

// SCR-22: the homeroom teacher views a student's profile read only (checked in the service).
export async function memberProfile(req, res) {
  res.json(await groupService.getMemberProfile(req.user, req.params.id, req.params.userId));
}
