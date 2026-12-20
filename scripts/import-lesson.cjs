// Разбирает урок в формате «Как оформлять урок для Katoba» и подключает его к приложению.
// Использование: node scripts/import-lesson.cjs lessons-src/minna-N5-2.txt
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'); const file = process.argv[2];
if (!file) { console.error('Укажите файл урока'); process.exit(1); }
const warn = []; const W = m => warn.push(m);
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(l => !/^```/.test(l)).map(l => l.trimEnd());
const KEYS = ['курс', 'уровень', 'номер', 'название_японское', 'название_русское', 'описание', 'теги', 'формула', 'смысл', 'как_используется', 'частые_ошибки', 'примеры', 'японский', 'чтение', 'перевод', 'файл', 'транскрипт', 'раздел', 'вопрос', 'варианты', 'верный', 'почему верно', 'почему не подходят', 'совет'];
const keyOf = l => { const m = l.match(/^([\p{L}_ ]+):\s?(.*)$/u); return m && KEYS.includes(m[1].trim()) ? [m[1].trim(), m[2]] : null; };
const kv = ls => { const o = {}; let k = null; for (const l of ls) { if (!l.trim()) continue; const p = keyOf(l); if (p) { k = p[0]; o[k] = p[1] ? [p[1]] : []; } else if (k) o[k].push(l); } return o; };
const one = (o, k) => (o[k] || []).join(' ').trim(); const list = (o, k) => (o[k] || []).filter(x => x.startsWith('- ')).map(x => x.slice(2).trim());
const rows = (ls, n, what) => ls.filter(l => l.includes(' | ')).map(l => l.split(' | ').map(x => x.trim())).filter(r => { const first = (r[0] || '').toLocaleLowerCase('ru'); const normalized = r.map(x => x.toLocaleLowerCase('ru')); const isHeader = /^(слово|иероглиф|говорящий|японский|чтение|ромадзи|перевод|значение|пример|кандзи)$/.test(first) || normalized.every(x => /^:?-{2,}:?$/.test(x)); return !isHeader; }).map(r => { if (r.length !== n) W(`${what}: ожидалось ${n} столбца, найдено ${r.length}: ${r[0]}`); return r; });
// блоки
const blocks = []; let cur = null;
for (const l of lines) { if (/^#{1,2} /.test(l)) { cur = { head: l.replace(/^#+ /, ''), body: [] }; blocks.push(cur); } else if (cur) cur.body.push(l); }
const find = p => blocks.filter(b => b.head.startsWith(p));
const H = kv(find('УРОК')[0]?.body || []); const get = k => one(H, k);
['курс', 'уровень', 'номер', 'название_японское', 'название_русское'].forEach(k => { if (!get(k)) W(`в шапке нет поля «${k}»`); });
const course = get('курс'), level = get('уровень'), n = Number(get('номер')); const id = `${course}-${level}-${n}`;
const nn = String(n).padStart(2, '0'); const jp = get('название_японское');
const note = find('ЗАМЕТКА')[0]; const words = rows((find('СЛОВА')[0] || { body: [] }).body, 4, 'слова').map(([a, b, c, d]) => ({ jp: a === '-' ? '' : a, kana: b, romaji: c, ru: d }));
const gl = find('СПРАВОЧНИК')[0]; const glossary = gl ? rows(gl.body, 2, 'справочник') : [];
const kb = find('КАНДЗИ')[0]; const kanji = kb ? rows(kb.body, 4, 'кандзи').map(([k, r, ru, ex]) => ({ k, read: r.includes('·') ? r : r.split(/\s+/).join(' · '), ru, ex })) : [];
const grammar = []; const gb = find('ГРАММАТИКА')[0];
if (gb) { let t = null; for (const l of gb.body) { if (/^### /.test(l)) { t = { title: l.replace(/^### ТЕМА \d+:\s*/, ''), body: [] }; grammar.push(t); } else if (t) t.body.push(l); }
  grammar.forEach((t, i) => { const o = kv(t.body); t.form = one(o, 'формула'); t.meaning = one(o, 'смысл'); t.usage = list(o, 'как_используется'); t.mistakes = list(o, 'частые_ошибки');
    t.examples = (o['примеры'] || []).filter(l => l.includes(' | ')).map(l => l.split(' | ').map(x => x.trim())).filter(r => r[0] !== 'японский').map(([a, b, c]) => ({ jp: a, reading: b, ru: c }));
    if (!t.form || !t.meaning) W(`тема ${i + 1}: нет формулы или смысла`); if (t.examples.length < 2) W(`тема ${i + 1}: примеров меньше двух`); delete t.body; }); }
const dialogues = find('ДИАЛОГ').map(b => ({ title: b.head.replace(/^ДИАЛОГ:\s*/, ''), lines: rows(b.body, 4, 'диалог').map(([who, a, r, ru]) => ({ who, jp: a, reading: r, ru })) }));
const passages = find('ЧТЕНИЕ').map(b => { const o = kv(b.body); return { title: b.head.replace(/^ЧТЕНИЕ:\s*/, ''), jp: one(o, 'японский'), reading: one(o, 'чтение'), ru: one(o, 'перевод') }; });
const questions = find('ВОПРОС').map((b, i) => { const o = kv(b.body); const opts = one(o, 'варианты').split(' | ').map(x => x.replace(/^\d\)\s*/, '').trim()); const correct = Number(one(o, 'верный')) - 1;
  const why = {}; one(o, 'почему не подходят').split(' | ').forEach(x => { const m = x.match(/^(\d)\)\s*(.*)$/); if (m) why[Number(m[1]) - 1] = m[2]; });
  if (opts.length !== 4) W(`вопрос ${i + 1}: вариантов ${opts.length}, нужно 4`); if (!(correct >= 0 && correct < opts.length)) W(`вопрос ${i + 1}: неверный номер правильного ответа`);
  opts.forEach((_, k) => { if (k !== correct && !why[k]) W(`вопрос ${i + 1}: нет разбора варианта ${k + 1}`); });
  return { id: `${id}-q${i + 1}`, lesson: id, level, section: one(o, 'раздел'), prompt: one(o, 'вопрос'), options: opts, correct, why: one(o, 'почему верно'), whyNot: opts.map((_, k) => (k === correct ? '' : why[k] || '')), tip: one(o, 'совет') }; });
if (questions.length < 5) W(`вопросов ${questions.length}, нужно не меньше 5`);
const lb = find('АУДИРОВАНИЕ')[0]; const lo = lb ? kv(lb.body) : {}; const lf = one(lo, 'файл'); const lt = one(lo, 'транскрипт');
const listening = { file: /^(нет|-)?$/i.test(lf) ? '' : lf, transcript: lt === '-' ? '' : lt };
const lesson = { id, courseId: course, level, number: n, title: get('название_русское'), jp, jpRead: jp.replace(/^第(\d+)課/, 'だい$1か'), subtitle: get('описание'), tags: get('теги').split(';').map(x => x.trim()).filter(Boolean),
  teacherNote: note ? note.body.join(' ').trim() : '', words, grammar, dialogues, passages, kanji, glossary, listening };
const v = id.replace(/-/g, '_'); const dir = path.join(root, 'src/data/lessons'); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${id}.ts`), `/** Урок ${id}. Сгенерировано scripts/import-lesson.cjs из ${path.basename(file)} — править исходный .txt. */\nimport type { Lesson, Question } from '../catalog';\n\nexport const lesson_${v}: Lesson = ${JSON.stringify(lesson, null, 1)};\n\nexport const questions_${v}: Question[] = ${JSON.stringify(questions, null, 1)};\n`);
const ids = fs.readdirSync(dir).filter(f => f.endsWith('.ts') && f !== 'index.ts').map(f => f.slice(0, -3)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); const vv = s => s.replace(/-/g, '_');
fs.writeFileSync(path.join(dir, 'index.ts'), `/** Список подключённых уроков. Обновляется автоматически (scripts/import-lesson.cjs). */\nimport type { Lesson, Question } from '../catalog';\n${ids.map(s => `import { lesson_${vv(s)}, questions_${vv(s)} } from './${s}';`).join('\n')}\n\nexport const IMPORTED_LESSONS: Lesson[] = [${ids.map(s => `lesson_${vv(s)}`).join(', ')}];\nexport const IMPORTED_QUESTIONS: Question[] = [${ids.map(s => `...questions_${vv(s)}`).join(', ')}];\n`);
console.log(`Урок ${id}: слов ${words.length}, кандзи ${kanji.length}, справочник ${glossary.length}, тем грамматики ${grammar.length}, диалогов ${dialogues.length}, текстов ${passages.length}, вопросов ${questions.length}`);
console.log(warn.length ? 'ПРЕДУПРЕЖДЕНИЯ:\n- ' + warn.join('\n- ') : 'Предупреждений нет');
