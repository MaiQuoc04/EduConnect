import { useEffect, useState } from 'react';
import { listSubjectComments, saveSubjectComments, suggestSubjectComment } from '../../api/aiComments.js';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { errorText } from '../../messages.js';
import Dialog from '../admin/Dialog.jsx';
import './aiComments.css';

// SCR-44 Grade Entry › "Nhận xét môn học" – UC-143 (AI-assisted comments, level 1): one comment per student for this
// subject and semester. "Gợi ý" asks the server for a suggestion (AI, or the built-in template without AI), shown
// apart until the teacher takes it; nothing is saved before "Lưu nhận xét".

const SOURCE_LABEL = { AI: 'Gợi ý từ AI', TEMPLATE: 'Theo mẫu', MANUAL: 'Tự viết' };

export default function SubjectCommentsDialog({ classId, subjectId, semesterId, title, onClose }) {
  const toast = useToast();
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [edits, setEdits] = useState({}); // enrollmentId -> { content, fromSuggestion }
  const [suggestions, setSuggestions] = useState({}); // enrollmentId -> { text, source } | 'loading'
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    listSubjectComments(classId, subjectId, semesterId)
      .then((data) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [classId, subjectId, semesterId]);

  const data = state.data;
  const changed = Object.keys(edits);
  const max = data?.maxLength ?? 500;
  const tooLong = changed.some((id) => [...edits[id].content].length > max);

  function edit(item, content, fromSuggestion = false) {
    setEdits((e) => {
      const next = { ...e };
      if (content.trim() === (item.content ?? '')) delete next[item.enrollmentId];
      else next[item.enrollmentId] = { content, fromSuggestion: fromSuggestion || e[item.enrollmentId]?.fromSuggestion || false };
      return next;
    });
  }

  async function suggest(item) {
    setSuggestions((s) => ({ ...s, [item.enrollmentId]: 'loading' }));
    try {
      const r = await suggestSubjectComment(classId, subjectId, semesterId, item.enrollmentId);
      setSuggestions((s) => ({ ...s, [item.enrollmentId]: { text: r.suggestion, source: r.source } }));
    } catch (err) {
      setSuggestions((s) => ({ ...s, [item.enrollmentId]: undefined }));
      toast(errorText(err), { type: 'error' });
    }
  }

  function take(item) {
    edit(item, suggestions[item.enrollmentId].text, true);
    setSuggestions((s) => ({ ...s, [item.enrollmentId]: undefined }));
  }

  async function save() {
    setSaving(true);
    try {
      const comments = changed.map((id) => ({ enrollmentId: Number(id), content: edits[id].content, fromSuggestion: edits[id].fromSuggestion }));
      const r = await saveSubjectComments(classId, subjectId, semesterId, comments);
      toast(r.changed ? `Đã lưu nhận xét của ${r.changed} học sinh.` : 'Không có nhận xét nào thay đổi.');
      setEdits({});
      setState({ loading: false, data: await listSubjectComments(classId, subjectId, semesterId), error: '' });
    } catch (err) {
      toast(errorText(err), { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  function close() {
    if (changed.length && !window.confirm('Có nhận xét chưa lưu. Bỏ các thay đổi này?')) return;
    onClose();
  }

  return (
    <Dialog
      title={`Nhận xét môn học · ${title}`}
      icon="rate_review"
      onClose={close}
      footer={
        data?.canEdit ? (
          <>
            <span className="caption muted" style={{ marginRight: 'auto' }}>
              {changed.length ? `${changed.length} nhận xét chưa lưu.` : ''}
            </span>
            <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}>
              Đóng
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={!changed.length || tooLong || saving}>
              {saving ? 'Đang lưu…' : 'Lưu nhận xét'}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Đóng
          </button>
        )
      }
    >
      <div className="subject-comments">
        {state.error && <p className="form-error">{state.error}</p>}
        {state.loading && <p className="muted">Đang tải…</p>}
        {data && (
          <>
            <p className="caption muted">
              {data.locked
                ? 'Sổ điểm đã chốt nên nhận xét chỉ xem được.'
                : 'Bấm “Gợi ý” để có một đoạn nhận xét soạn sẵn từ điểm của học sinh, đọc lại rồi chọn “Dùng gợi ý” và sửa nếu cần. Gợi ý chỉ có khi học sinh đã đủ điểm của học kỳ.'}
            </p>
            {data.items.filter((i) => i.status === 'STUDYING').map((item) => {
              const value = edits[item.enrollmentId]?.content ?? item.content ?? '';
              const sug = suggestions[item.enrollmentId];
              const length = [...value].length;
              return (
                <div key={item.enrollmentId} className="sc-row">
                  <div className="sc-head">
                    <strong>{item.fullName}</strong>
                    <span className="mono caption muted">{item.studentCode}</span>
                    {item.content && item.source && !edits[item.enrollmentId] && <span className="gtag ink">{SOURCE_LABEL[item.source]}</span>}
                    {data.canEdit && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm sc-suggest"
                        onClick={() => suggest(item)}
                        disabled={!item.canSuggest || sug === 'loading'}
                        title={item.canSuggest ? 'Soạn sẵn một đoạn nhận xét từ điểm của học sinh' : 'Cần đủ điểm của học kỳ để gợi ý'}
                      >
                        <Icon name="auto_awesome" size="sm" /> {sug === 'loading' ? 'Đang soạn…' : 'Gợi ý'}
                      </button>
                    )}
                  </div>
                  {sug === 'loading' && <div className="sc-skeleton" aria-hidden="true"><span /><span /></div>}
                  {sug && sug !== 'loading' && (
                    <div className="sc-suggestion">
                      <p>{sug.text}</p>
                      <div className="sc-suggestion-actions">
                        <span className="caption muted">{sug.source === 'AI' ? 'Gợi ý từ AI – hãy đọc lại trước khi dùng' : 'Gợi ý theo mẫu'}</span>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSuggestions((s) => ({ ...s, [item.enrollmentId]: undefined }))}>
                          Bỏ qua
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => take(item)}>
                          Dùng gợi ý
                        </button>
                      </div>
                    </div>
                  )}
                  <textarea
                    className="input"
                    rows={2}
                    value={value}
                    readOnly={!data.canEdit}
                    placeholder={data.canEdit ? 'Nhận xét của giáo viên bộ môn' : 'Chưa có nhận xét'}
                    onChange={(e) => edit(item, e.target.value)}
                    aria-label={`Nhận xét của ${item.fullName}`}
                  />
                  {data.canEdit && (
                    <span className={`caption ${length > max ? 'form-error' : 'muted'} sc-count`}>
                      {length}/{max}
                    </span>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </Dialog>
  );
}
