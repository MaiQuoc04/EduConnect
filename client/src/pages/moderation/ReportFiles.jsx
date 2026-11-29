import { useEffect, useRef, useState } from 'react';
import { downloadUrl } from '../../api/uploads.js';
import { fileIcon } from '../../components/AttachmentPicker.jsx';
import Icon from '../../components/Icon.jsx';
import { formatFileSize } from '../../utils/format.js';

// Files of a chat message on the moderation page, READ ONLY (FE-08 Anh, 29/11/2026, UC-136 / UC-137, SCR-92 / SCR-88).
// Each file is what the server returns: { attachmentId, fileName, mimeType, sizeBytes, url } with `url` signed for
// 10 minutes (moderation.service.js REPORT_FILE_TTL_SECONDS), or null when it could not be signed.
//   mode "full"  – the reported message, and a message opened from the violation history:
//                  pictures as thumbnails (a click shows it large), videos in a player (controls, never autoplay,
//                  nothing downloaded before "play"), other files with name, size and "Mở" (new tab);
//   mode "names" – the messages AROUND the reported one (6 + 6 window): name, size and "Mở" only – no thumbnail,
//                  no player.
// Nothing is refreshed automatically (re-reading the window or a violation would log a new view): an expired link
// shows "Không mở được tệp này."; opening the item again gives new links. The chat's MessageFiles is not used: it
// downloads instead of opening and asks the thread for new links.

const kindOf = (mimeType = '') => (mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('video/') ? 'video' : 'file');

export default function ReportFiles({ files, mode = 'full' }) {
  const [failed, setFailed] = useState(() => new Set()); // attachmentIds whose picture / video did not load
  const [viewing, setViewing] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (viewing && !dialog.open) dialog.showModal();
    if (!viewing && dialog.open) dialog.close();
  }, [viewing]);

  if (!files?.length) return null;
  const fail = (id) => setFailed((set) => new Set(set).add(id));
  const broken = (f) => !f.url || failed.has(f.attachmentId);
  const full = mode === 'full';
  const images = full ? files.filter((f) => kindOf(f.mimeType) === 'image' && !broken(f)) : [];
  const videos = full ? files.filter((f) => kindOf(f.mimeType) === 'video' && !broken(f)) : [];
  const rows = files.filter((f) => !images.includes(f) && !videos.includes(f));

  return (
    <div className={`rf rf-${mode}`}>
      {images.length > 0 && (
        <div className="rf-images">
          {images.map((f) => (
            <button key={f.attachmentId} type="button" className="rf-image" onClick={() => setViewing(f)} aria-label={`Xem ảnh ${f.fileName} cỡ lớn`}>
              <img src={f.url} alt={f.fileName} loading="lazy" onError={() => fail(f.attachmentId)} />
            </button>
          ))}
        </div>
      )}

      {videos.map((f) => (
        <figure key={f.attachmentId} className="rf-video">
          <video src={f.url} controls preload="none" playsInline onError={() => fail(f.attachmentId)} />
          <figcaption className="caption muted">
            {f.fileName} · {formatFileSize(f.sizeBytes)}
          </figcaption>
        </figure>
      ))}

      {rows.length > 0 && (
        <ul className="rf-files">
          {rows.map((f) => (
            <li key={f.attachmentId}>
              <Icon name={fileIcon(f.mimeType)} size="sm" />
              <span className="rf-file-text">
                <span className="rf-file-name" title={f.fileName}>
                  {f.fileName}
                </span>
                <span className="caption muted">
                  {formatFileSize(f.sizeBytes)}
                  {broken(f) && ' · Không mở được tệp này.'}
                </span>
              </span>
              {!broken(f) && (
                <a className="btn btn-secondary rf-open" href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Mở ${f.fileName}`}>
                  <Icon name="open_in_new" size="sm" />
                  Mở
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      {full && <p className="caption muted">Đường dẫn tệp có hiệu lực 10 phút; khi hết hạn, hãy mở lại mục này.</p>}

      <dialog
        ref={dialogRef}
        className="rf-viewer"
        aria-label={viewing ? `Ảnh ${viewing.fileName}` : 'Ảnh'}
        onClose={() => setViewing(null)}
        onClick={(e) => e.target === e.currentTarget && setViewing(null)}
      >
        {viewing && (
          <>
            <img src={viewing.url} alt={viewing.fileName} />
            <div className="rf-viewer-bar">
              <span className="caption rf-viewer-name">{viewing.fileName}</span>
              <a className="btn btn-secondary" href={downloadUrl(viewing.url, viewing.fileName)} target="_blank" rel="noopener noreferrer">
                <Icon name="download" size="sm" />
                Tải xuống
              </a>
              <button type="button" className="btn btn-primary" onClick={() => setViewing(null)} autoFocus>
                <Icon name="close" size="sm" />
                Đóng
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
