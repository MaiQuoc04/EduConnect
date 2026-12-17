import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import Avatar from '../../components/Avatar.jsx';
import Icon from '../../components/Icon.jsx';
import { errorText, GENDER_LABELS } from '../../messages.js';
import { formatDate } from '../../utils/format.js';
import Item from '../account/ProfileItem.jsx';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

// SCR-22 (29/11/2026): the homeroom teacher opens a student's "Hồ sơ của tôi" from the class group members, read only
// – personal and school / class information, as the student sees it (UC-04). The server checks the homeroom teacher.
export default function MemberProfilePage() {
  const group = useOutletContext();
  const { userId } = useParams();
  const [state, setState] = useState({ loading: true, data: null, error: '' });

  // Live refresh (17/12/2026): quiet (the profile stays while it reloads).
  const live = useLiveVersion([...LIVE.STUDENTS, 'teachers', 'classes', 'groups']);
  const liveSeen = useRef(live);
  useEffect(() => {
    let alive = true;
    const quiet = liveSeen.current !== live;
    liveSeen.current = live;
    if (!quiet) setState({ loading: true, data: null, error: '' });
    api
      .get(`/groups/${group.groupId}/members/${userId}/profile`)
      .then(({ data }) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [group.groupId, userId, live]);

  const back = (
    <Link to={`/groups/${group.groupId}/members`} className="btn btn-secondary">
      <Icon name="arrow_back" size="sm" />
      Quay lại danh sách
    </Link>
  );

  if (state.loading) return <p className="loading">Đang tải hồ sơ…</p>;
  if (state.error) {
    return (
      <div className="stack">
        <p className="form-error">{state.error}</p>
        <div>{back}</div>
      </div>
    );
  }

  const { user, schoolYear, student } = state.data;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h2 className="headline-lg">Hồ sơ học sinh</h2>
          <p className="muted">Chỉ xem. Thông tin do nhà trường quản lý.</p>
        </div>
        {back}
      </div>

      <div className="profile-grid">
        <div className="stack">
          <section className="card identity">
            <div className="identity-head">
              <Avatar src={user.avatarUrl} name={user.fullName} size={88} square />
              <div>
                <p className="identity-name">{user.fullName}</p>
                <p className="caption muted" style={{ margin: '2px 0 8px' }}>
                  @{user.username}
                </p>
                <div className="chips">
                  <span className="chip ink">Học sinh</span>
                </div>
              </div>
            </div>
            <div className="facts">
              <div className="fact">
                <span>Trạng thái tài khoản</span>
                <span className={`pill ${user.status === 'ACTIVE' ? 'green' : 'red'}`}>
                  {user.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khoá'}
                </span>
              </div>
              {student && (
                <div className="fact">
                  <span>Mã học sinh</span>
                  <span className="chip mono">{student.studentCode}</span>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <h2 className="card-title title-sm">
              <Icon name="badge" />
              Thông tin cá nhân
            </h2>
            <dl className="dl">
              <Item label="Họ và tên">{user.fullName}</Item>
              <Item label="Tên đăng nhập">
                <span className="mono">{user.username}</span>
              </Item>
              <Item label="Ngày sinh">{student && formatDate(student.dob)}</Item>
              <Item label="Giới tính">{student && (GENDER_LABELS[student.gender] ?? student.gender)}</Item>
              <Item label="Email">{user.email}</Item>
              <Item label="Số điện thoại">{user.phone && <span className="mono">{user.phone}</span>}</Item>
              <Item label="Địa chỉ" wide>
                {user.address}
              </Item>
            </dl>
          </section>

          {student && (
            <section className="card">
              <h2 className="card-title title-sm">
                <Icon name="school" />
                Thông tin trường lớp
              </h2>
              <dl className="dl">
                <Item label="Năm học">{schoolYear}</Item>
                <Item label="Lớp hiện tại">
                  {student.class && (
                    <>
                      <span style={{ color: 'var(--ink-700)' }}>{student.class.name}</span>{' '}
                      <span className="muted">({student.class.track})</span>
                    </>
                  )}
                </Item>
                <Item label="Giáo viên chủ nhiệm">{student.class?.homeroomTeacher}</Item>
                {student.class?.nickname && <Item label="Biệt danh trong lớp">{student.class.nickname}</Item>}
              </dl>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
