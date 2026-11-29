import { RELATIONSHIP_LABELS } from '../../messages.js';

// Second line under a member's name: whose parent they are and / or the subjects they teach in the class.
export function memberSubline(m) {
  const parts = (m.children ?? []).map((c) => `${RELATIONSHIP_LABELS[c.relationship] ?? 'Phụ huynh'} của ${c.fullName}`);
  if (m.subjects?.length) parts.push(m.subjects.join(', '));
  return parts.join(' · ');
}

// A student's linked parents (teachers and the School Manager only: linkedParents is absent otherwise).
// Returns null when there is nothing to show, '' never.
export function linkedParentsText(m) {
  if (!Array.isArray(m.linkedParents)) return null;
  if (!m.linkedParents.length) return 'Chưa liên kết phụ huynh';
  return (
    'Phụ huynh: ' +
    m.linkedParents.map((p) => `${p.fullName} (${RELATIONSHIP_LABELS[p.relationship] ?? 'Phụ huynh'})`).join(', ')
  );
}
