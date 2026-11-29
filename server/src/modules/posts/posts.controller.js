import { env } from '../../config/env.js';
import {
  attachmentOrderList,
  idList,
  invalid,
  jsonBody,
  optionalEnum,
  optionalInt,
  parseId,
  requiredBoolean,
  requiredText,
  uploadedFiles,
} from '../../utils/requestParsers.js';
import * as reportsCore from '../../utils/commentReports.js';
import * as service from './posts.service.js';

// FE-05 Group Feed (owner: Khanh). Checks the request; rules and SQL live in posts.service.js.

const DEFAULT_PAGE_SIZE = 20; // as FE-08
const MAX_PAGE_SIZE = 50;
const MAX_POST_LENGTH = 5000; // business-rules §5 (11/11/2026)
const MAX_COMMENT_LENGTH = 2000; // business-rules §5, as FE-08

const paging = (query) => ({
  page: optionalInt(query, 'page', { fallback: 1 }),
  pageSize: optionalInt(query, 'pageSize', { max: MAX_PAGE_SIZE, fallback: DEFAULT_PAGE_SIZE }),
});
const groupIdOf = (req) => parseId(req.params.groupId, 'groupId');
const postIdOf = (req) => parseId(req.params.postId, 'postId');
// Files of a post: /uploads/confirm answers of target 'post' (folder posts/), in the attachments bucket.
const filesIn = (body) =>
  uploadedFiles(body, 'attachments', { folder: 'posts/', bucket: env.storage.buckets.attachments, max: service.MAX_ATTACHMENTS });

// UC-36 View Group Feed (view = feed | mine | pending | hidden)
export async function list(req, res) {
  const view = optionalEnum(req.query, 'view', service.VIEWS, 'feed');
  res.json(await service.listPosts(req.user, groupIdOf(req), { view, ...paging(req.query) }));
}

// UC-38 Create Post { content, attachments? }
export async function create(req, res) {
  const body = jsonBody(req, ['content', 'attachments']);
  const content = requiredText(body, 'content', MAX_POST_LENGTH);
  res.status(201).json(await service.createPost(req.user, groupIdOf(req), { content, attachments: filesIn(body) }));
}

// Limits of the SCR-36 / SCR-38 file picker (count, sizes from system_settings, the 15 types)
export async function attachmentLimits(_req, res) {
  res.json(await service.getAttachmentLimits());
}

// Approval switch on the group detail screen (business-rules §5, 11/11/2026)
export async function setApproval(req, res) {
  const requireApproval = requiredBoolean(jsonBody(req, ['requireApproval']), 'requireApproval');
  res.json(await service.setRequireApproval(req.user, groupIdOf(req), requireApproval));
}

// UC-37 View Post Detail
export async function detail(req, res) {
  res.json(await service.getPost(req.user, postIdOf(req)));
}

// UC-39 Edit Own Post { content, attachments? (new files), removeAttachmentIds?, attachmentOrder? }
// attachmentOrder (FE-08 Anh 29/11/2026): same shape and checks as the school feed's UC-61 (attachmentOrderList).
export async function update(req, res) {
  const body = jsonBody(req, ['content', 'attachments', 'removeAttachmentIds', 'attachmentOrder']);
  const content = requiredText(body, 'content', MAX_POST_LENGTH);
  res.json(
    await service.updatePost(req.user, postIdOf(req), {
      content,
      attachments: filesIn(body),
      removeAttachmentIds: idList(body, 'removeAttachmentIds'),
      attachmentOrder: attachmentOrderList(body, service.MAX_ATTACHMENTS),
    }),
  );
}

// UC-40 Delete Own Post
export async function remove(req, res) {
  res.json(await service.deletePost(req.user, postIdOf(req)));
}

// UC-43 React to Post: PUT likes, DELETE unlikes (both idempotent, a double click never undoes itself)
export async function like(req, res) {
  res.json(await service.setLike(req.user, postIdOf(req), true));
}

export async function unlike(req, res) {
  res.json(await service.setLike(req.user, postIdOf(req), false));
}

// UC-41 (reading the comments of SCR-37)
export async function listComments(req, res) {
  res.json(await service.listComments(req.user, postIdOf(req), paging(req.query)));
}

// UC-41 Comment on Post (a reply when parentCommentId is given, any level)
export async function createComment(req, res) {
  const body = jsonBody(req, ['content', 'parentCommentId']);
  const content = requiredText(body, 'content', MAX_COMMENT_LENGTH);
  const raw = body.parentCommentId;
  if (raw != null && !(Number.isSafeInteger(raw) && raw >= 1)) throw invalid('parentCommentId'); // a JSON number
  const parentCommentId = raw ?? null;
  res.status(201).json(await service.createComment(req.user, postIdOf(req), { content, parentCommentId }));
}

// UC-42 Delete Comment / UC-45 (moderator)
export async function removeComment(req, res) {
  res.json(await service.deleteComment(req.user, postIdOf(req), parseId(req.params.commentId, 'commentId')));
}

// Comment likes and reports (19/11/2026, as FE-08). PUT / DELETE …/comments/:commentId/like → { commentId, likeCount,
// likedByMe }; POST …/comments/:commentId/report { reason, note? } → 201 (new) or 200 (already reported: nothing changes).
const commentIdOf = (req) => parseId(req.params.commentId, 'commentId');

export async function likeComment(req, res) {
  res.json(await service.setCommentLike(req.user, postIdOf(req), commentIdOf(req), true));
}

export async function unlikeComment(req, res) {
  res.json(await service.setCommentLike(req.user, postIdOf(req), commentIdOf(req), false));
}

export async function reportComment(req, res) {
  const input = reportsCore.parseReportInput(req.body ?? {});
  const result = await service.reportComment(req.user, postIdOf(req), commentIdOf(req), input);
  res.status(result.created ? 201 : 200).json(result);
}

// GET /group-comment-reports?status=PENDING|RESOLVED|DISMISSED&page=&pageSize= (the feeds the user moderates)
export async function listCommentReports(req, res) {
  const status = optionalEnum(req.query, 'status', reportsCore.REPORT_STATUSES, 'PENDING');
  res.json(await service.listGroupCommentReports(req.user, { status, ...paging(req.query) }));
}

// PATCH /group-comment-reports/:commentId { action: 'DELETE' | 'DISMISS' }
export async function resolveCommentReport(req, res) {
  const body = jsonBody(req, ['action', 'supportNote']); // supportNote: moderation (FE-08 Anh, 25/11/2026)
  if (!reportsCore.REPORT_ACTIONS.includes(body.action)) throw invalid('action');
  res.json(await service.resolveGroupCommentReport(req.user, commentIdOf(req), body.action, { supportNote: body.supportNote }));
}

// UC-44 Pin / Unpin Post
export async function pin(req, res) {
  const isPinned = requiredBoolean(jsonBody(req, ['isPinned']), 'isPinned');
  res.json(await service.setPinned(req.user, postIdOf(req), isPinned));
}

// UC-45 Hide / Unhide Post
export async function hide(req, res) {
  const isHidden = requiredBoolean(jsonBody(req, ['isHidden']), 'isHidden');
  res.json(await service.setHidden(req.user, postIdOf(req), isHidden));
}

// UC-46 Approve / Reject Post
export async function review(req, res) {
  const { decision } = jsonBody(req, ['decision']);
  if (decision !== 'APPROVE' && decision !== 'REJECT') throw invalid('decision');
  res.json(await service.reviewPost(req.user, postIdOf(req), decision));
}
