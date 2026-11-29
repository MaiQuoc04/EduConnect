import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText, ROLE_LABELS } from '../../messages.js';
import Dialog from './Dialog.jsx';
import LockNotice from './LockNotice.jsx';

// Lock / unlock ONE role of an account that is both Teacher and Parent (FE-13, 29/11/2026). The server repeats every
// check. `account` needs id, fullName, roles, lockedRoles, lockInfo.
const LOCKABLE = ['TEACHER', 'PARENT'];

export default function RoleLockButtons({ account, lockRole, unlockRole, onChanged }) {
  const toast = useToast();
  const [target, setTarget] = useState(null); // { role, lock }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!LOCKABLE.every((r) => account.roles?.includes(r))) return null;
  const locked = account.lockedRoles ?? [];
  const name = (role) => ROLE_LABELS[role].toLowerCase();

  const close = () => {
    setTarget(null);
    setReason('');
    setError('');
  };

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const { role, lock } = target;
      const updated = await (lock ? lockRole(account.id, role, reason) : unlockRole(account.id, role));
      onChanged(updated);
      toast(`Đã ${lock ? 'khoá' : 'mở khoá'} vai trò ${name(role)}.`);
      close();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {locked.map((role) => (
        <LockNotice key={role} title={`Đang khoá vai trò ${name(role)}`} info={account.lockInfo?.roles?.[role]} />
      ))}
      <div className="actions-row">
        {LOCKABLE.map((role) => {
          const isLocked = locked.includes(role);
          // Never offer to lock the last open role: that is what "Khoá tài khoản" is for.
          if (!isLocked && locked.length) return null;
          return (
            <button
              key={role}
              type="button"
              className="btn btn-secondary"
              onClick={() => setTarget({ role, lock: !isLocked })}
            >
              <Icon name={isLocked ? 'lock_open' : 'lock'} size="sm" />
              {isLocked ? 'Mở khoá' : 'Khoá'} vai trò {name(role)}
            </button>
          );
        })}
      </div>

      {target && (
        <Dialog
          title={`${target.lock ? 'Khoá' : 'Mở khoá'} vai trò ${name(target.role)}`}
          icon={target.lock ? 'lock' : 'lock_open'}
          tone={target.lock ? 'red' : undefined}
          onClose={close}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
                Huỷ
              </button>
              <button
                type="button"
                className={target.lock ? 'btn btn-danger-solid' : 'btn btn-primary'}
                onClick={confirm}
                disabled={busy}
              >
                {busy ? 'Đang xử lý…' : target.lock ? 'Khoá vai trò' : 'Mở khoá'}
              </button>
            </>
          }
        >
          <p>
            {target.lock ? (
              <>
                <strong>{account.fullName}</strong> sẽ không dùng được vai trò {name(target.role)}; vai trò còn lại dùng bình
                thường. Dữ liệu đã có được giữ nguyên.
              </>
            ) : (
              <>
                <strong>{account.fullName}</strong> dùng lại được vai trò {name(target.role)} từ lần đăng nhập tiếp theo.
              </>
            )}
          </p>
          {target.lock && target.role === 'TEACHER' && (
            <p className="caption muted" style={{ marginTop: 8 }}>
              Các quản lý nhà trường sẽ nhận thông báo để phân công lại chủ nhiệm và giảng dạy. Người này rời nhóm giáo viên
              toàn trường.
            </p>
          )}
          {target.lock && (
            <label className="field" style={{ marginTop: 16 }}>
              <span className="field-label">Lý do (không bắt buộc)</span>
              <textarea
                className="input textarea"
                rows={3}
                maxLength={255}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              <Icon name="error" size="sm" />
              {error}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
