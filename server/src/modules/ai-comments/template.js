// AI-assisted comments – the built-in comment written by code from the same facts (plan §1.4, fallback level 2).
// Used when there is no API key, when the AI is unavailable or over its limit, or when its text fails the checks
// twice. Always correct (it only states the computed facts) but plainer: the teacher sees it marked "Theo mẫu".

const fmt = (n) => Number(n).toFixed(1).replace('.', ',');
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} và ${items.at(-1)}`);
const withScores = (names, subjects) =>
  list(names.map((name) => {
    const s = subjects.find((x) => x.subject === name);
    return s ? `${name} (${fmt(s.average)})` : name;
  }));

function strengthsText(p) {
  const { facts, subjects, period, attendance } = p;
  const lvl = p.academicLevel.code;
  const top = facts.strengths.length ? facts.strengths.slice(0, 3) : facts.goodSubjects.slice(0, 3);
  const parts = [];
  if (lvl === 'GOOD') parts.push(`Học kỳ ${period.semester} em đạt mức Tốt${top.length ? `, nổi bật ở môn ${withScores(top, subjects)}` : ''}.`);
  else if (lvl === 'FAIR') parts.push(`Học kỳ ${period.semester} em đạt mức Khá${top.length ? `, học tốt môn ${withScores(top, subjects)}` : ''}.`);
  else if (lvl === 'PASS') parts.push(`Học kỳ ${period.semester} em đạt mức Đạt, cho thấy em đã có cố gắng${top.length ? `, nhất là ở môn ${withScores(top, subjects)}` : ''}.`);
  else {
    const best = [...subjects].sort((a, b) => b.average - a.average).filter((s) => s.average >= 6.5).slice(0, 2).map((s) => s.subject);
    parts.push(`Học kỳ ${period.semester} em đã có cố gắng${best.length ? ` và giữ được kết quả khá ở môn ${withScores(best, subjects)}` : ''}.`);
  }
  if (facts.improvingSubjects.length) parts.push(`Em có tiến bộ ở môn ${list(facts.improvingSubjects.slice(0, 3))}.`);
  if (attendance.perfect) parts.push('Em đi học đầy đủ, đúng giờ, có ý thức nề nếp tốt.');
  return parts.join(' ');
}

function improvementsText(p) {
  const nl = p.facts.nextLevel;
  const declining = p.facts.decliningSubjects.slice(0, 2);
  if (!nl) {
    return declining.length
      ? `Em cần chú ý hơn ở môn ${list(declining)} để giữ kết quả đồng đều.`
      : 'Em nên tiếp tục giữ kết quả đồng đều ở tất cả các môn.';
  }
  const parts = [];
  if (nl.target === 'Tốt') {
    if (nl.raiseTo6_5.length) parts.push(`nâng điểm môn ${list(nl.raiseTo6_5)} lên từ 6,5`);
    if (nl.moreSubjectsAtLeast8 > 0) {
      parts.push(`có thêm ${nl.moreSubjectsAtLeast8} môn đạt từ 8,0${nl.closestTo8.length ? `, gần nhất là môn ${list(nl.closestTo8)}` : ''}`);
    }
  } else if (nl.target === 'Khá') {
    if (nl.raiseTo5.length) parts.push(`củng cố môn ${list(nl.raiseTo5)} để đạt từ 5,0`);
    if (nl.moreSubjectsAtLeast6_5 > 0) {
      parts.push(`có thêm ${nl.moreSubjectsAtLeast6_5} môn đạt từ 6,5${nl.closestTo6_5.length ? `, gần nhất là môn ${list(nl.closestTo6_5)}` : ''}`);
    }
  } else {
    if (nl.raiseTo3_5.length) parts.push(`củng cố kiến thức môn ${list(nl.raiseTo3_5)} vì kiến thức môn này còn chưa vững`);
    if (nl.moreSubjectsAtLeast5 > 0) {
      parts.push(`cố gắng hơn để có thêm ${nl.moreSubjectsAtLeast5} môn đạt từ 5,0${nl.closestTo5.length ? `, trước hết là môn ${list(nl.closestTo5)}` : ''}`);
    }
  }
  if (nl.commentSubjectsToPass.length) parts.push(`đạt yêu cầu ở môn ${list(nl.commentSubjectsToPass)}`);
  const text = parts.length
    ? `Để đạt mức ${nl.target}, em cần ${list(parts)}.`
    : `Em cần giữ vững kết quả và cố gắng đều ở các môn để đạt mức ${nl.target}.`;
  return declining.length ? `${text} Em cũng cần chú ý hơn ở môn ${list(declining)}.` : text;
}

function adviceText(p) {
  const lvl = p.academicLevel.code;
  const { flags } = p.attendance;
  const parts = [];
  if (lvl === 'GOOD') {
    parts.push(p.facts.strengths.length
      ? 'Em nên tiếp tục phát huy thế mạnh và có thể tham gia đội tuyển học sinh giỏi.'
      : 'Em nên tiếp tục giữ vững phong độ học tập.');
  } else if (lvl === 'FAIR') parts.push('Em nên dành thêm thời gian ôn luyện các môn còn chưa cao để vươn lên mức Tốt.');
  else if (lvl === 'PASS') parts.push('Em cần chủ động tự học và hỏi thầy cô khi chưa hiểu bài.');
  else parts.push('Em cần ôn lại kiến thức nền và hoàn thành bài tập đầy đủ.');
  if (flags.includes('UNEXCUSED_ABSENCE')) parts.push('Em cần đi học đầy đủ và nghiêm túc chấp hành nội quy nhà trường.');
  else if (flags.includes('LATE_OVER_3') || flags.includes('EXCUSED_OVER_3')) parts.push('Em cần chú ý giờ giấc, sắp xếp thời gian đi học hợp lý.');
  if (lvl === 'FAIL' || flags.includes('UNEXCUSED_ABSENCE')) {
    parts.push('Nhà trường mong gia đình cùng giáo viên theo dõi và sắp xếp thời gian tự học hằng ngày cho em.');
  } else parts.push('Gia đình tiếp tục quan tâm, động viên để em học tập ngày càng tiến bộ.');
  return parts.join(' ');
}

/** Semester comment { strengths, improvements, advice } from a semesterPayload(). */
export function semesterTemplate(payload) {
  return { strengths: strengthsText(payload), improvements: improvementsText(payload), advice: adviceText(payload) };
}

/** Subject comment { comment } from a subjectPayload(). */
export function subjectTemplate(payload) {
  if (payload.assessment === 'COMMENT') {
    return {
      comment: payload.result === 'Đạt'
        ? `Em hoàn thành tốt các yêu cầu của môn ${payload.subject} trong học kỳ này. Em nên tiếp tục tham gia tích cực.`
        : `Em chưa hoàn thành một số yêu cầu của môn ${payload.subject}. Em cần cố gắng và tham gia đầy đủ các hoạt động của môn.`,
    };
  }
  const avg = fmt(payload.average);
  const progress = payload.trend === 'UP' ? ' Em có tiến bộ so với học kỳ trước.' : payload.trend === 'DOWN' ? ' Kết quả giảm so với học kỳ trước, em cần chú ý hơn.' : '';
  const byBand = {
    EXCELLENT: `Em học rất tốt môn ${payload.subject}, điểm trung bình học kỳ đạt ${avg}.${progress} Em nên tiếp tục phát huy và thử sức với các bài nâng cao.`,
    VERY_GOOD: `Em học tốt môn ${payload.subject}, điểm trung bình học kỳ đạt ${avg}.${progress} Em nên luyện thêm các dạng bài vận dụng để tiến bộ hơn.`,
    GOOD: `Em nắm được kiến thức cơ bản môn ${payload.subject}, điểm trung bình học kỳ đạt ${avg}.${progress} Em cần ôn tập đều đặn để nâng cao kết quả.`,
    AVERAGE: `Kiến thức môn ${payload.subject} của em còn chưa thật vững, điểm trung bình học kỳ đạt ${avg}.${progress} Em cần chủ động ôn bài và hỏi thầy cô khi chưa hiểu.`,
    WEAK: `Kiến thức môn ${payload.subject} của em chưa vững, điểm trung bình học kỳ là ${avg}.${progress} Em cần cố gắng hơn, ôn lại kiến thức nền và làm bài tập đầy đủ.`,
    POOR: `Em cần cố gắng nhiều hơn ở môn ${payload.subject}, điểm trung bình học kỳ là ${avg}.${progress} Em nên ôn lại kiến thức nền cùng thầy cô và gia đình.`,
  };
  return { comment: byBand[payload.band] ?? byBand.GOOD };
}
