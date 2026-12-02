import { readFileSync } from 'node:fs';
const questions = JSON.parse(readFileSync(new URL('../src/data/challenges.json', import.meta.url), 'utf8'));
const ids = new Set<string>();
const types = new Set(['emoji', 'clue', 'higher', 'truefalse', 'number', 'odd']);
if (!Array.isArray(questions) || questions.length < 40) throw Error('Provide at least 40 challenges.');
for (const q of questions) {
  if (['id', 'sport', 'question', 'fact', 'difficulty'].some(key => typeof q[key] !== 'string' || !q[key].trim()) ||
    ids.has(q.id) || !types.has(q.type) || !Array.isArray(q.options) ||
    q.options.some((option: unknown) => typeof option !== 'string' || !option.trim()) ||
    !Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex >= q.options.length ||
    (q.type !== 'number' && q.options.length < 2) ||
    (['emoji', 'odd', 'higher', 'number'].includes(q.type) && !Array.isArray(q.clues)) ||
    (q.type === 'higher' && (q.options.length !== 2 || q.clues.length !== 2 || !q.clues.every(Number.isFinite))) ||
    (q.type === 'odd' && q.clues.length !== q.options.length) ||
    (q.type === 'number' && (q.clues.length !== 3 || !q.clues.every(Number.isFinite) || q.clues[2] <= 0 ||
      !(Number(q.options[q.answerIndex]) >= q.clues[0] && Number(q.options[q.answerIndex]) <= q.clues[1])))) {
    throw Error(`Invalid challenge: ${q.id}`);
  }
  ids.add(q.id);
}
console.log(`Validated ${ids.size} hero challenges.`);
