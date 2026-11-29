import Icon from '../../components/Icon.jsx';
import { formatDateTime } from './format.js';

// "Khoá lúc … bởi …. Lý do: …" for a locked account or role (29/11/2026). `info` = { at, by, reason } from the server;
// it may be missing for a lock that was not written to the activity log.
export default function LockNotice({ title, info }) {
  return (
    <div className="notice amber">
      <Icon name="lock" />
      <div>
        <p className="notice-title">{title}</p>
        {info && (
          <>
            <p>
              Khoá lúc {formatDateTime(info.at)}
              {info.by && ` bởi ${info.by}`}.
            </p>
            <p>Lý do: {info.reason || 'Không ghi lý do.'}</p>
          </>
        )}
      </div>
    </div>
  );
}
