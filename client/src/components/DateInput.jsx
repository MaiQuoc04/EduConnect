import { useRef, useState } from 'react';
import Icon from './Icon.jsx';

// Date field shown and typed as dd/mm/yyyy everywhere (16/12/2026). A native <input type="date"> shows the browser's
// own format (mm/dd/yyyy on an English browser), so the text is ours and the native picker only sits behind the
// calendar button (same pattern as UC-09 UpdateStudentPage).
// Drop-in for <input type="date">: `value` and the onChange event's `target.value` stay "YYYY-MM-DD" (or '' when
// cleared), so forms and API calls do not change. onChange fires only for a complete real date or an empty field;
// while the text is incomplete the last value is kept, and on blur the field shows that value again.

const pad = (n) => String(n).padStart(2, '0');

// "2026-10-21" -> "21/10/2026"
export function isoToDmy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

// "21/10/2026", "1/5/2026", "21-10-2026", "21.10.2026" -> "2026-10-21"; '' for an empty text; undefined when the
// text is not (yet) a real date.
export function dmyToIso(text) {
  const t = String(text ?? '').trim();
  if (!t) return '';
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (!m) return undefined;
  const [d, mo, y] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return undefined;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

// Keeps digits and separators ("-" and "." become "/") and adds the "/" after a two-digit day or month while typing.
function maskTyped(next, prev) {
  let t = next.replace(/[^\d/.-]/g, '').replace(/[.-]/g, '/').replace(/\/{2,}/g, '/');
  if (t.length > prev.length && (/^\d{2}$/.test(t) || /^\d{1,2}\/\d{2}$/.test(t))) t += '/';
  return t.slice(0, 10);
}

export default function DateInput({
  value = '',
  onChange,
  min,
  max,
  disabled,
  className = '',
  id,
  name,
  required,
  title,
  placeholder = 'dd/mm/yyyy',
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) {
  const picker = useRef(null);
  // The text being typed; null when the field is not being edited (then it simply shows `value`).
  const [draft, setDraft] = useState(null);
  const text = draft ?? isoToDmy(value);
  const iso = dmyToIso(text);
  const outOfRange = Boolean(iso) && ((min && iso < min) || (max && iso > max));
  const invalid = Boolean(ariaInvalid) || iso === undefined || outOfRange;

  const emit = (v) => onChange?.({ target: { value: v, id, name } });

  function handleChange(e) {
    const next = maskTyped(e.target.value, text);
    setDraft(next);
    const parsed = dmyToIso(next);
    if (parsed !== undefined && parsed !== (value ?? '')) emit(parsed);
  }

  function openPicker() {
    const el = picker.current;
    if (!el) return;
    el.value = iso || value || '';
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  }

  // Fields styled as a full-width form control (".input", ".cal-input") take the whole row; the others keep their
  // own compact width (toolbars).
  const block = /(^|\s)(input|cal-input)(\s|$)/.test(className);

  return (
    <span className={`date-input${block ? ' is-block' : ''}`}>
      <input
        id={id}
        name={name}
        type="text"
        className={`${className} date-input-text mono`.trim()}
        value={text}
        placeholder={placeholder}
        inputMode="numeric"
        autoComplete="off"
        size={10}
        maxLength={10}
        required={required}
        title={title}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={ariaDescribedBy}
        onChange={handleChange}
        onFocus={() => setDraft(isoToDmy(value))}
        onBlur={() => setDraft(null)}
      />
      <button
        type="button"
        className="date-input-btn"
        onClick={openPicker}
        disabled={disabled}
        tabIndex={-1}
        aria-label="Chọn ngày trên lịch"
        title="Chọn ngày trên lịch"
      >
        <Icon name="calendar_today" size="sm" />
      </button>
      {/* Native picker behind the calendar button: invisible, only opened through showPicker(). */}
      <input
        ref={picker}
        type="date"
        className="date-input-picker"
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          setDraft(null);
          if (e.target.value && e.target.value !== value) emit(e.target.value);
        }}
      />
    </span>
  );
}

// Date + time field for a "YYYY-MM-DDTHH:mm" value (in place of <input type="datetime-local">, which also shows the
// browser's date format). onChange gets '' until both parts are filled.
export function DateTimeInput({ value = '', onChange, disabled, className = 'input', id, name, 'aria-invalid': ariaInvalid }) {
  const [date = '', time = ''] = String(value ?? '').split('T');
  const [parts, setParts] = useState({ date, time: time.slice(0, 5) });
  // A value set from outside (loaded or reset) replaces the parts being typed.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value) setParts({ date, time: time.slice(0, 5) });
  }

  function update(next) {
    const p = { ...parts, ...next };
    setParts(p);
    const combined = p.date && p.time ? `${p.date}T${p.time}` : '';
    setSeen(combined);
    onChange?.({ target: { value: combined, id, name } });
  }

  return (
    <span className="date-time-input">
      <DateInput
        id={id}
        className={className}
        value={parts.date}
        disabled={disabled}
        aria-invalid={ariaInvalid}
        onChange={(e) => update({ date: e.target.value })}
      />
      <input
        type="time"
        className={className}
        value={parts.time}
        disabled={disabled}
        aria-label="Giờ"
        aria-invalid={ariaInvalid}
        onChange={(e) => update({ time: e.target.value })}
      />
    </span>
  );
}
