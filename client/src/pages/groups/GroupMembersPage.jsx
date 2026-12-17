import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '../../api/client.js';
import Avatar from '../../components/Avatar.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText } from '../../messages.js';
import AddMembersPanel from './AddMembersPanel.jsx';
import { MEMBER_KIND_LABELS } from './groupLabels.js';
import { linkedParentsText, memberSubline } from './memberText.js';
import RemoveMemberDialog from './RemoveMemberDialog.jsx';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

const TEACHER_KINDS = ['HOMEROOM', 'SUBJECT_TEACHER', 'TEACHER', 'MANAGER'];
const NICKNAME_MAX = 50;
const ROLE_FILTERS = [
  { value: '', label: 'Tất cả vai trò' },
  { value: 'TEACHER', label: 'Giáo viên', match: (m) => m.kinds.some((k) => TEACHER_KINDS.includes(k)) },
  { value: 'STUDENT', label: 'Học sinh', match: (m) => m.kinds.includes('STUDENT') },
  { value: 'PARENT', label: 'Phụ huynh', match: (m) => m.kinds.includes('PARENT') },
];

// Names and codes are compared without accents or case: "tran" finds "Trần".
const plain = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();

// SCR-22 Group Member List – UC-31 View Group Members, with UC-32 Add Group Member, UC-33 Remove Group Member and
// UC-34 Set Student Nickname for those allowed (the server checks again). 17/11/2026 (business-rules §4): class groups –
// nobody removes anyone, only the School Manager adds missing people of the class; teams – the leader adds and removes. Contacts and student codes only reach
// teachers and the School Manager. FE-06 UC-49: a "Nhắn tin" button opens the 1-1 chat with members the active role
// may write to (canMessage from the server).
export default function GroupMembersPage() {
  const group = useOutletContext();
  const { user } = useAuth();
  const toast = useToast();
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [version, setVersion] = useState(0);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null); // member
  const [editing, setEditing] = useState(null); // { userId, value, saving, error }
  const [opening, setOpening] = useState(null); // userId whose 1-1 chat is being opened
  const navigate = useNavigate();

  // Live refresh (17/12/2026).
  const live = useLiveVersion([...LIVE.CLASSES, 'parents', '@group:changed']);
  useEffect(() => {
    let alive = true;
    api
      .get(`/groups/${group.groupId}/members`)
      .then(({ data }) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [group.groupId, version, live]);

  const data = state.data;
  const members = useMemo(() => data?.members ?? [], [data]);
  const shown = useMemo(() => {
    const filter = ROLE_FILTERS.find((f) => f.value === role);
    const q = plain(query.trim());
    return members.filter(
      (m) =>
        (!filter?.match || filter.match(m)) &&
        (!status || m.status === status) &&
        (!q || plain(`${m.fullName} ${m.nickname ?? ''} ${m.studentCode ?? ''}`).includes(q)),
    );
  }, [members, role, status, query]);

  // After a change: refresh this list and the counts in the group header.
  function changed() {
    setAdding(false);
    setRemoving(null);
    setEditing(null);
    setVersion((v) => v + 1);
    group.reload();
  }

  async function saveNickname(e) {
    e.preventDefault();
    if (editing.value.trim().length > NICKNAME_MAX) {
      setEditing((x) => ({ ...x, error: errorText({ code: 'MSG_NICKNAME_TOO_LONG', details: { max: NICKNAME_MAX } }) }));
      return;
    }
    setEditing((x) => ({ ...x, saving: true, error: '' }));
    try {
      const { data: saved } = await api.put(`/groups/${group.groupId}/members/${editing.userId}/nickname`, {
        nickname: editing.value,
      });
      toast(saved.nickname ? `Đã đặt biệt danh “${saved.nickname}”.` : 'Đã xoá biệt danh.');
      changed();
    } catch (err) {
      setEditing((x) => ({ ...x, saving: false, error: errorText(err) }));
    }
  }

  // FE-06 UC-49 shortcut: open (or create) the 1-1 chat with a member; "Quay lại" in the chat comes back here.
  async function messageTo(m) {
    const back = { backTo: `/groups/${group.groupId}/members`, backLabel: 'Thành viên nhóm' };
    if (m.directGroupId) return navigate(`/chat/${m.directGroupId}`, { state: back });
    setOpening(m.userId);
    try {
      const { data: chat } = await api.post('/conversations/direct', { userId: m.userId });
      navigate(`/chat/${chat.groupId}`, { state: back });
    } catch (err) {
      toast(errorText(err));
      setOpening(null);
    }
  }

  if (state.error) return <p className="form-error">{state.error}</p>;
  if (state.loading) return <p className="loading">Đang tải thành viên…</p>;

  const { counts, showContacts, canAddMembers, canRemoveMembers, canSetNickname } = data;
  const canManageMembers = canAddMembers || canRemoveMembers;
  const isClass = Boolean(group.class);
  // UC-33 (17/11/2026): the team leader removes other members; nobody in the class groups (the server checks the same).
  const canRemove = (m) => canRemoveMembers && m.userId !== user?.id;
  const canName = (m) => canSetNickname && m.kinds.includes('STUDENT');
  // canMessage comes from the server (UC-49 reach of the active role, active accounts, never oneself).
  const showActions = canManageMembers || canSetNickname || members.some((m) => m.canMessage);
  // Each kind of action keeps its own place on every row (an empty place when a row lacks it), so the buttons line up.
  const slots = {
    message: members.some((m) => m.canMessage),
    name: canSetNickname,
    remove: canRemoveMembers,
  };
  // SCR-22 stat tiles: one bordered card per figure, the label coloured by role.
  const stats = isClass
    ? [
        ['Tổng số thành viên', counts.total, ''],
        ['Học sinh', counts.students, 'blue'],
        ['Phụ huynh', counts.parents, ''],
        ['Giáo viên', counts.teachers, 'ink'],
      ]
    : [
        ['Tổng số thành viên', counts.total, ''],
        ['Giáo viên và quản lý', counts.teachers, 'ink'],
      ];
  const toolbarClass = `card card-outline group-toolbar${isClass ? '' : ' no-role'}${canAddMembers ? ' with-action' : ''}`;

  return (
    <div className="group-members">
      <dl className={`group-stats${isClass ? '' : ' two'}`}>
        {stats.map(([label, value, tone]) => (
          <div key={label} className={`group-stat${tone ? ` ${tone}` : ''}`}>
            <dt className="label-upper">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {adding && <AddMembersPanel group={group} onCancel={() => setAdding(false)} onDone={changed} />}

      <div className={toolbarClass}>
        <div className="input-wrap subject-search">
          <Icon name="search" size="sm" className="subject-search-icon" />
          <input
            className="input"
            type="search"
            placeholder={
              !isClass
                ? 'Tìm theo tên…'
                : showContacts
                  ? 'Tìm theo tên, biệt danh hoặc mã…'
                  : 'Tìm theo tên hoặc biệt danh…'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Tìm thành viên"
          />
        </div>
        {isClass && (
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Vai trò">
            {ROLE_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        )}
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Trạng thái">
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="LOCKED">Đã khoá</option>
        </select>
        {canAddMembers && (
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)} disabled={adding}>
            <Icon name="person_add" size="sm" />
            Thêm thành viên
          </button>
        )}
      </div>

      <div className="card card-outline class-table">
        <div className="table-scroll">
          <table className="table group-members-table">
            <thead>
              <tr>
                <th className="num">STT</th>
                <th>Họ và tên</th>
                {isClass && <th>Biệt danh</th>}
                <th>Vai trò</th>
                {showContacts && <th>Liên hệ</th>}
                <th>Trạng thái</th>
                {showActions && <th className="num">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((m, i) => (
                <tr key={m.userId}>
                  <td className="num muted gm-no">{String(i + 1).padStart(2, '0')}</td>
                  <td className="gm-name">
                    <span className="group-member">
                      <Avatar src={m.avatarUrl} name={m.fullName} size={32} />
                      <span>
                        {data.canViewStudentProfile && m.kinds.includes('STUDENT') ? (
                          <Link
                            to={`/groups/${group.groupId}/members/${m.userId}`}
                            className="subject-name gm-profile-link"
                            title={`Xem hồ sơ của ${m.fullName}`}
                          >
                            {m.fullName}
                          </Link>
                        ) : (
                          <span className="subject-name">{m.fullName}</span>
                        )}
                        {m.studentCode && <span className="mono caption muted"> · {m.studentCode}</span>}
                        {memberSubline(m) && <span className="caption muted group-member-sub">{memberSubline(m)}</span>}
                        {linkedParentsText(m) && (
                          <span
                            className={`caption group-member-sub${m.linkedParents.length ? ' muted' : ' is-unlinked'}`}
                          >
                            {linkedParentsText(m)}
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  {isClass && (
                    <td
                      className={`gm-nick${!m.nickname && editing?.userId !== m.userId ? ' is-empty' : ''}`}
                      data-label="Biệt danh"
                    >
                      {editing?.userId === m.userId ? (
                        <form className="group-nickname" onSubmit={saveNickname}>
                          <span className="group-nickname-row">
                          <input
                            className="input"
                            value={editing.value}
                            onChange={(e) => setEditing((x) => ({ ...x, value: e.target.value, error: '' }))}
                            onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
                            maxLength={NICKNAME_MAX + 10}
                            placeholder="Để trống để xoá"
                            aria-label={`Biệt danh của ${m.fullName}`}
                            autoFocus
                          />
                          <button type="submit" className="btn btn-tertiary" disabled={editing.saving} aria-label="Lưu biệt danh">
                            <Icon name="check" size="sm" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-tertiary"
                            onClick={() => setEditing(null)}
                            disabled={editing.saving}
                            aria-label="Huỷ"
                          >
                            <Icon name="close" size="sm" />
                          </button>
                          </span>
                          {editing.error && <span className="field-error">{editing.error}</span>}
                        </form>
                      ) : (
                        <span className={m.nickname ? '' : 'muted'}>{m.nickname ?? '—'}</span>
                      )}
                    </td>
                  )}
                  <td className="gm-role">
                    <span className="chips">
                      {/* Team leader (15/11/2026, business-rules §4) */}
                      {group.leaderId === m.userId && (
                        <span className="chip ink">
                          <Icon name="star" size="sm" />
                          Trưởng nhóm
                        </span>
                      )}
                      {m.kinds.map((k) => (
                        <span key={k} className={`chip${k === 'HOMEROOM' || k === 'MANAGER' ? ' ink' : ''}`}>
                          {MEMBER_KIND_LABELS[k]}
                        </span>
                      ))}
                    </span>
                  </td>
                  {showContacts && (
                    <td className={`caption gm-contact${m.phone || m.email ? '' : ' is-empty'}`}>
                      {m.phone || m.email ? (
                        <span className="group-member-contact">
                          {m.phone && <span className="mono">{m.phone}</span>}
                          {m.email && <span className="muted">{m.email}</span>}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  )}
                  <td className="gm-status">
                    {m.status === 'LOCKED' ? <span className="pill red">Đã khoá</span> : <span className="pill green">Hoạt động</span>}
                  </td>
                  {showActions && (
                    <td className="num gm-actions">
                      <span className="group-row-actions">
                        {slots.message &&
                          (m.canMessage ? (
                            <button
                              type="button"
                              className="gm-action gm-action-message"
                              onClick={() => messageTo(m)}
                              disabled={opening !== null}
                              title={`Nhắn tin riêng với ${m.fullName}`}
                              aria-label={`Nhắn tin riêng với ${m.fullName}`}
                            >
                              <Icon name="chat" size="sm" />
                              <span>{opening === m.userId ? 'Đang mở…' : 'Nhắn tin'}</span>
                            </button>
                          ) : (
                            <span className="gm-action-gap is-message" aria-hidden="true" />
                          ))}
                        {slots.name &&
                          (canName(m) && editing?.userId !== m.userId ? (
                            <button
                              type="button"
                              className="gm-action"
                              onClick={() => setEditing({ userId: m.userId, value: m.nickname ?? '', saving: false, error: '' })}
                              title="Đặt biệt danh"
                              aria-label={`Đặt biệt danh cho ${m.fullName}`}
                            >
                              <Icon name="badge" size="sm" />
                            </button>
                          ) : (
                            <span className="gm-action-gap" aria-hidden="true" />
                          ))}
                        {slots.remove &&
                          (canRemove(m) ? (
                            <button
                              type="button"
                              className="gm-action is-danger"
                              onClick={() => setRemoving(m)}
                              title="Xoá khỏi nhóm"
                              aria-label={`Xoá ${m.fullName} khỏi nhóm`}
                            >
                              <Icon name="person_remove" size="sm" />
                            </button>
                          ) : (
                            <span className="gm-action-gap" aria-hidden="true" />
                          ))}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shown.length === 0 && (
          <p className="subject-empty muted">{members.length ? 'Không tìm thấy thành viên phù hợp.' : 'Nhóm chưa có thành viên.'}</p>
        )}
        <p className="subject-foot caption muted">
          Hiển thị {shown.length} / {members.length} thành viên · {group.groupName}
          {canSetNickname && ' · Biệt danh hiện trong cả ba nhóm của lớp'}
        </p>
      </div>

      {removing && (
        <RemoveMemberDialog group={group} member={removing} onCancel={() => setRemoving(null)} onDone={changed} />
      )}
    </div>
  );
}
