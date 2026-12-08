import { checkSemesterComment, checkSubjectComment, cleanSemester } from './guard.js';
import { LlmUnavailable, writeJson } from './llm.js';
import { SEMESTER_PROMPT, SEMESTER_SCHEMA, SUBJECT_PROMPT, SUBJECT_SCHEMA } from './prompts.js';
import { semesterTemplate, subjectTemplate } from './template.js';

// AI-assisted comments – one comment from one payload (plan §1.4): AI → checks → one rewrite with the problems →
// the built-in template. Never throws for an AI problem: the result always has a usable text.
// Returns { content, source: 'AI' | 'TEMPLATE', model, usage, fallbackReason }.

async function produce({ payload, systemPrompt, schema, check, clean, template }) {
  let feedback = null;
  let reason = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const answer = await writeJson({ systemPrompt, schema, payload, feedback });
      const content = clean(answer.content);
      const problems = check(content, payload);
      if (!problems.length) return { content, source: 'AI', model: answer.model, usage: answer.usage, fallbackReason: null };
      feedback = problems.join('; ');
      reason = 'CHECK_FAILED';
    } catch (err) {
      if (!(err instanceof LlmUnavailable)) throw err;
      reason = err.reason;
      break; // no key / limit / API down: a second call would fail the same way
    }
  }
  return { content: template(payload), source: 'TEMPLATE', model: null, usage: null, fallbackReason: reason };
}

export function semesterComment(payload) {
  return produce({
    payload,
    systemPrompt: SEMESTER_PROMPT,
    schema: SEMESTER_SCHEMA,
    check: checkSemesterComment,
    clean: (c) => (c && typeof c === 'object' ? cleanSemester(c) : c),
    template: semesterTemplate,
  });
}

export function subjectComment(payload) {
  return produce({
    payload,
    systemPrompt: SUBJECT_PROMPT,
    schema: SUBJECT_SCHEMA,
    check: checkSubjectComment,
    clean: (c) => ({ comment: String(c?.comment ?? '').trim() }),
    template: subjectTemplate,
  });
}
