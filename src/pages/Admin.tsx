import { useEffect, useState } from 'react';
import type { Course, Lesson, LevelId, Question } from '../data/catalog';
import { SECTIONS } from '../data/catalog';
import { useApp, nextExam } from '../store';
import { useContentApi } from '../contentStore';
import { KEYS, envelope, kv, migrateUser, parseEnvelope } from '../storage';

import { Btn, Card, Chip, H } from '../components/ui';
import { Confirm, Field, Fields, blank } from '../admin/Form';
import JsonBox from '../admin/JsonBox';
import AdminWorkspace from '../admin/AdminWorkspace';
import AdminInsights from '../admin/AdminInsights';

/* ---------- Схемы форм ---------- */
const fd = (k: string, t: string, type: Field['type'] = 'text', extra: Partial<Field> = {}): Field => ({ k, t, type, ...extra });
const A_LV: [string, string][] = ['N5', 'N4', 'N3', 'N2', 'N1'].map(x => [x, x]);
const A_SEC: [string, string][] = Object.keys(SECTIONS).map(k => [k, `${k} — ${SECTIONS[k].ru}`]);
const A_EXAMPLE = [fd('jp', 'Японский'), fd('reading', 'Чтение (кана)'), fd('ru', 'Перевод')];
const A_WORD = [fd('jp', 'Слово (кандзи; пусто, если слово только на кане)'), fd('kana', 'Чтение (кана)'), fd('romaji', 'Ромадзи'), fd('ru', 'Перевод')];
const A_KANJI = [fd('k', 'Иероглиф'), fd('read', 'Чтения'), fd('ru', 'Значение'), fd('ex', 'В словах урока (через запятую)')];
const A_GRAMMAR = [fd('title', 'Название темы'), fd('form', 'Формула'), fd('meaning', 'Смысл', 'area'), fd('usage', 'Как используется (одна мысль в строке)', 'lines'),
  fd('mistakes', 'Частые ошибки (одна мысль в строке)', 'lines'), fd('examples', 'Примеры', 'list', { of: A_EXAMPLE })];
const A_LINE = [fd('who', 'Говорящий'), fd('jp', 'Японский'), fd('reading', 'Чтение (кана)'), fd('ru', 'Перевод')];
const A_PASSAGE = [fd('title', 'Название'), fd('jp', 'Японский текст', 'area'), fd('reading', 'Чтение (кана)', 'area'), fd('ru', 'Перевод', 'area')];
const lessonFields = (courses: Course[]): Field[] => [
  fd('courseId', 'Курс', 'select', { opts: courses.map(c => [c.id, c.title] as [string, string]) }), fd('level', 'Уровень', 'select', { opts: A_LV }), fd('number', 'Номер урока', 'number'),
  fd('title', 'Название по-русски'), fd('jp', 'Название по-японски'), fd('jpRead', 'Чтение названия (кана)'), fd('subtitle', 'Описание', 'area'), fd('tags', 'Теги (через точку с запятой)', 'tags'),
  fd('teacherNote', 'Заметка преподавателя', 'area'), fd('words', 'Слова', 'list', { of: A_WORD }), fd('kanji', 'Кандзи', 'list', { of: A_KANJI }), fd('glossary', 'Справочник (слово — перевод)', 'pairs'),
  fd('grammar', 'Грамматические темы', 'list', { of: A_GRAMMAR }), fd('dialogues', 'Диалоги', 'list', { of: [fd('title', 'Название диалога'), fd('lines', 'Реплики', 'list', { of: A_LINE })] }),
  fd('passages', 'Тексты для чтения', 'list', { of: A_PASSAGE }), fd('listening', 'Аудирование', 'obj', { of: [fd('file', 'Адрес аудиофайла (пусто, если записи нет)'), fd('transcript', 'Транскрипт', 'area')] }),
];
const questionFields = (lessons: Lesson[]): Field[] => [
  fd('lesson', 'Урок', 'select', { opts: [['', 'Без урока (общий банк)'], ...lessons.map(l => [l.id, `${l.courseId} ${l.level} · урок ${l.number}`] as [string, string])] }),
  fd('level', 'Уровень', 'select', { opts: A_LV }), fd('section', 'Раздел', 'select', { opts: A_SEC }), fd('prompt', 'Текст вопроса', 'area'), fd('options', 'Варианты ответа', 'fixed4'),
  fd('correct', 'Номер верного ответа', 'select', { opts: [['0', '1'], ['1', '2'], ['2', '3'], ['3', '4']], num: true }), fd('why', 'Почему верно', 'area'),
  fd('whyNot', 'Почему не подходят остальные варианты', 'fixed4', { wrong4: true }), fd('tip', 'Совет преподавателя', 'area'),
];
const A_COURSE = [fd('id', 'Идентификатор (после создания не меняется)', 'text', { ro: true }), fd('title', 'Название'), fd('jp', 'Название по-японски'),
  fd('group', 'Группа', 'select', { opts: [['book', 'Учебник'], ['pj', 'Курс Katoba']] }), fd('also', 'Дополнительные уровни (через точку с запятой)', 'tags'),
  fd('levels', 'Уровни курса', 'list', { of: [fd('level', 'Уровень', 'select', { opts: A_LV }), fd('lessons', 'Число уроков', 'number'), fd('label', 'Подпись (например, N4–N5)')] })];
const A_GROUP = [fd('id', 'Идентификатор группы'), fd('ru', 'Название группы'), fd('count', 'Число элементов по плану', 'number'), fd('items', 'Элементы', 'list', { of: [fd('p', 'Паттерн, слово или иероглиф'), fd('ru', 'Пояснение')] })];
const A_LEVEL = [fd('ru', 'Название уровня'), fd('minutes', 'Время экзамена, минут', 'number'), fd('pass', 'Проходной балл', 'number'), fd('sections', 'Секции экзамена', 'multi', { opts: A_SEC })];
const A_EXAM = [fd('auto', 'Определять дату автоматически', 'bool', { hint: 'первое воскресенье июля и декабря' }), fd('dates', 'Даты экзамена (ГГГГ-ММ-ДД, по одной в строке)', 'lines', { hint: 'используются, когда автоматический режим выключен' })];
const A_SKILLS: [string, string][] = [['grammar', 'Грамматика'], ['kanji', 'Кандзи'], ['vocab', 'Лексика'], ['reading', 'Чтение'], ['listening', 'Аудирование']];

/* ---------- Защита входа ---------- */
const OPEN_KEY = 'katoba:admin:open'; let openMem = false;
const isOpen = () => { try { return sessionStorage.getItem(OPEN_KEY) === '1'; } catch { return openMem; } };
const setOpen = (v: boolean) => { openMem = v; try { if (v) sessionStorage.setItem(OPEN_KEY, '1'); else sessionStorage.removeItem(OPEN_KEY); } catch { /* только память */ } };
type Guard = { mode: 'pin'; hash: string } | { mode: 'local' } | null;
const isDev = () => ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname) || location.protocol === 'file:';
/** PIN из настроек сайта главнее локального; режим без PIN доступен только при разработке (localhost или локальный файл). */
const readGuard = (): Guard => {
  if (ADMIN_PIN_HASH) return { mode: 'pin', hash: ADMIN_PIN_HASH };
  try { const g = JSON.parse(kv.get(KEYS.admin) ?? 'null'); if (g?.mode === 'pin') return g; if (g?.mode === 'local' && isDev()) return g; return null; } catch { return null; }
};
const TRIES = 'katoba:v2:admin:tries';
const lockLeft = (): number => { try { return Math.max(0, Math.ceil((JSON.parse(kv.get(TRIES) ?? '{}').until - Date.now()) / 1000) || 0); } catch { return 0; } };
const noteFail = () => { let n = 0; try { n = JSON.parse(kv.get(TRIES) ?? '{}').n ?? 0; } catch { /* пусто */ } n += 1; kv.set(TRIES, JSON.stringify(n >= 5 ? { n: 0, until: Date.now() + 60000 } : { n, until: 0 })); };
async function hashPin(pin: string): Promise<string> {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`katoba:${pin}`)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch { if (ADMIN_PIN_HASH) throw new Error('Этот браузер не поддерживает проверку PIN-кода в небезопасном режиме. Откройте сайт по адресу https.'); let h = 5381; for (const ch of `katoba:${pin}`) h = ((h << 5) + h + ch.charCodeAt(0)) | 0; return `x${(h >>> 0).toString(16)}`; }
}

function AdminGate({ onOk }: { onOk: () => void }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const field = 'mt-1 block w-full rounded-lg border px-3 py-2';
  const request = async (action: string, extra: Record<string, unknown> = {}) => {
    const token = localStorage.getItem('katoba:auth:token') || '';
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action, ...extra }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Не удалось выполнить запрос.');
    return data;
  };
  useEffect(() => { let alive = true; request('admin-pin-status').then(data => { if (alive) { setConfigured(data.configured === true); setIsOwner(data.isOwner === true); } }).catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'Не удалось проверить пароль.'); }); return () => { alive = false; }; }, []);
  const submit = async () => {
    if (pin.length < 8 || pin.length > 128) return setErr('Общий пароль должен содержать от 8 до 128 символов.');
    setBusy(true); setErr('');
    try {
      if (!configured && isOwner) await request('admin-pin-set', { pin });
      else await request('admin-pin-verify', { pin });
      setOpen(true); onOk();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка проверки пароля.'); }
    finally { setBusy(false); }
  };
  return <Card className="katoba-admin-gate mx-auto max-w-md"><H sub="Общий пароль для пользователей, которым разрешён вход.">Вход для администратора</H>
    {configured === null ? <p className="text-sm text-slate-500">Проверяем настройку общего пароля…</p> :
      !configured && !isOwner ? <p className="text-sm">Общий пароль ещё не установлен владельцем Katoba. Обратитесь к владельцу; PIN на вашем устройстве создавать не нужно.</p> :
      <div className="space-y-3"><p className="text-sm">{!configured ? 'Первый вход владельца: установите единый пароль (не менее 8 символов). Он будет использоваться всеми пользователями с разрешением на админ-панель.' : 'Введите единый пароль админ-панели.'}</p>
        <label className="block text-sm">{!configured ? 'Новый общий пароль' : 'Общий пароль'}<input type="password" autoComplete="current-password" value={pin} onChange={e => { setPin(e.target.value); setErr(''); }} onKeyDown={e => e.key === 'Enter' && void submit()} className={field} /></label>
        {err && <p className="text-sm text-rose-600">{err}</p>}<Btn className="w-full" disabled={busy} onClick={() => void submit()}>{busy ? 'Проверяем…' : !configured ? 'Установить пароль и войти' : 'Войти'}</Btn></div>}
    {err && configured === null && <p className="mt-2 text-sm text-rose-600">{err}</p>}
  </Card>;
}

/* ---------- Редактор уроков ---------- */
function AdminLessons() {
  const { c, set } = useContentApi(); const { go } = useApp();
  const [q, setQ] = useState(''); const [fc, setFc] = useState(''); const [fl, setFl] = useState(''); const [sel, setSel] = useState<string | null>(null); const [warn, setWarn] = useState('');
  const list = c.lessons.filter(l => (!fc || l.courseId === fc) && (!fl || l.level === fl) && `${l.title} ${l.jp} ${l.id}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.courseId.localeCompare(b.courseId) || a.level.localeCompare(b.level) || a.number - b.number);
  const cur = c.lessons.find(l => l.id === sel); const fields = lessonFields(c.courses);
  const upd = (next: Lesson) => {
    const id = `${next.courseId}-${next.level}-${next.number ?? 0}`; const old = sel;
    if (id !== old && c.lessons.some(x => x.id === id)) { setWarn('Урок с таким курсом, уровнем и номером уже есть. Измените номер: пока он занят, идентификатор урока не меняется.'); set(cc => ({ ...cc, lessons: cc.lessons.map(x => (x.id === old ? { ...next, id: old as string } : x)) })); return; }
    setWarn(''); set(cc => ({ ...cc, lessons: cc.lessons.map(x => (x.id === old ? { ...next, id } : x)), questions: id === old ? cc.questions : cc.questions.map(x => (x.lesson === old ? { ...x, lesson: id } : x)) })); setSel(id);
  };
  const add = () => {
    const course = fc || c.courses[0]?.id || 'minna'; const level = (fl || 'N5') as LevelId;
    const number = Math.max(0, ...c.lessons.filter(l => l.courseId === course && l.level === level).map(l => l.number)) + 1;
    const l: Lesson = { ...blank(fields), id: `${course}-${level}-${number}`, courseId: course, level, number }; set(cc => ({ ...cc, lessons: [...cc.lessons, l] })); setSel(l.id); setWarn('');
  };
  return <div className="grid gap-4 md:grid-cols-[17rem_1fr]"><div className="space-y-2">
    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Поиск по названию" className="block w-full rounded-lg border px-3 py-2 text-sm" />
    <select value={fc} onChange={e => setFc(e.target.value)} className="block w-full"><option value="">Все курсы</option>{c.courses.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
    <select value={fl} onChange={e => setFl(e.target.value)} className="block w-full"><option value="">Все уровни</option>{A_LV.map(([a]) => <option key={a}>{a}</option>)}</select>
    <Btn className="w-full" onClick={add}>Новый урок</Btn><p className="text-xs text-slate-500">Найдено: {list.length}</p>
    <div className="max-h-96 space-y-1 overflow-y-auto">{list.map(l => <button key={l.id} onClick={() => { setSel(l.id); setWarn(''); }} className={`block w-full rounded-lg border px-3 py-2 text-left text-sm ${l.id === sel ? 'border-rose-500 bg-rose-50' : 'bg-white hover:bg-slate-50'}`}><span className="text-xs text-slate-500">{l.courseId} · {l.level} · {l.number}</span><br />{l.title || 'Без названия'}</button>)}</div></div>
    <div>{cur ? <Card><div className="mb-3 flex flex-wrap items-center gap-2"><b className="mr-auto">{cur.id}</b><Btn kind="ghost" onClick={() => go(`learn.lesson.${cur.courseId}.${cur.level}.${cur.number}`)}>Открыть на сайте</Btn>
        <Confirm label="Удалить урок" onYes={() => { set(cc => ({ ...cc, lessons: cc.lessons.filter(x => x.id !== sel) })); setSel(null); }} /></div>
      <p className="mb-3 text-xs text-slate-500">Слов: {cur.words.length} · иероглифов: {cur.kanji.length} · тем грамматики: {cur.grammar.length} · диалогов: {cur.dialogues.length} · текстов: {cur.passages.length}. Изменения сразу видны на сайте.</p>
      {warn && <p className="mb-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">{warn}</p>}<Fields fields={fields} value={cur} onChange={upd} /></Card>
      : <Card><p className="text-sm text-slate-500">Выберите урок слева или создайте новый.</p></Card>}</div></div>;
}

/* ---------- Редактор курсов ---------- */
function AdminCourses() {
  const { c, set } = useContentApi(); const { go } = useApp(); const [q, setQ] = useState(''); const [sel, setSel] = useState<string | null>(null);
  const list = c.courses.filter(x => `${x.title} ${x.jp} ${x.id}`.toLowerCase().includes(q.trim().toLowerCase())); const cur = c.courses.find(x => x.id === sel);
  const add = () => { const x: Course = { ...blank(A_COURSE), id: `course-${Date.now().toString(36)}`, group: 'book', levels: [{ level: 'N5', lessons: null }] }; set(cc => ({ ...cc, courses: [...cc.courses, x] })); setSel(x.id); };
  const del = () => { const id = sel; set(cc => { const gone = cc.lessons.filter(l => l.courseId === id).map(l => l.id); return { ...cc, courses: cc.courses.filter(x => x.id !== id), lessons: cc.lessons.filter(l => l.courseId !== id), questions: cc.questions.filter(x => !x.lesson || !gone.includes(x.lesson)) }; }); setSel(null); };
  return <div className="grid gap-4 md:grid-cols-[17rem_1fr]"><div className="space-y-2">
    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Поиск по названию" className="block w-full rounded-lg border px-3 py-2 text-sm" /><Btn className="w-full" onClick={add}>Новый курс</Btn>
    <div className="max-h-96 space-y-1 overflow-y-auto">{list.map(x => <button key={x.id} onClick={() => setSel(x.id)} className={`block w-full rounded-lg border px-3 py-2 text-left text-sm ${x.id === sel ? 'border-rose-500 bg-rose-50' : 'bg-white hover:bg-slate-50'}`}>{x.title || 'Без названия'}<br /><span className="text-xs text-slate-500">{x.levels.map(l => l.label ?? l.level).join(', ')}</span></button>)}</div></div>
    <div>{cur ? <Card><div className="mb-3 flex flex-wrap items-center gap-2"><b className="mr-auto">{cur.id}</b><Btn kind="ghost" onClick={() => go(`learn.course.${cur.id}`)}>Открыть на сайте</Btn>
        <Confirm label="Удалить курс" sure="Да, удалить курс и его уроки" onYes={del} /></div>
      <Fields fields={A_COURSE} value={cur} onChange={(v: Course) => set(cc => ({ ...cc, courses: cc.courses.map(x => (x.id === sel ? { ...v, id: x.id } : x)) }))} /></Card>
      : <Card><p className="text-sm text-slate-500">Выберите курс слева или создайте новый. При удалении курса удаляются и его уроки.</p></Card>}</div></div>;
}

/* ---------- Редактор вопросов банка ---------- */
function AdminQuestions() {
  const { c, set } = useContentApi(); const { go, patch } = useApp();
  const [q, setQ] = useState(''); const [fl, setFl] = useState(''); const [fs, setFs] = useState(''); const [fk, setFk] = useState(''); const [sel, setSel] = useState<string | null>(null);
  const list = c.questions.filter(x => (!fl || x.level === fl) && (!fs || x.section === fs) && (!fk || (fk === '__none' ? !x.lesson : x.lesson === fk)) && `${x.prompt} ${x.id}`.toLowerCase().includes(q.trim().toLowerCase()));
  const cur = c.questions.find(x => x.id === sel); const fields = questionFields(c.lessons);
  const add = () => { const x: Question = { ...blank(fields), id: `custom-${Date.now().toString(36)}`, lesson: fk && fk !== '__none' ? fk : '', level: (fl || 'N5') as LevelId, section: fs || '文法・読解', correct: 0 }; set(cc => ({ ...cc, questions: [...cc.questions, x] })); setSel(x.id); };
  return <div className="grid gap-4 md:grid-cols-[17rem_1fr]"><div className="space-y-2">
    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Поиск по тексту вопроса" className="block w-full rounded-lg border px-3 py-2 text-sm" />
    <select value={fl} onChange={e => setFl(e.target.value)} className="block w-full"><option value="">Все уровни</option>{A_LV.map(([a]) => <option key={a}>{a}</option>)}</select>
    <select value={fs} onChange={e => setFs(e.target.value)} className="block w-full"><option value="">Все разделы</option>{A_SEC.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>
    <select value={fk} onChange={e => setFk(e.target.value)} className="block w-full"><option value="">Все уроки</option><option value="__none">Без урока</option>{c.lessons.map(l => <option key={l.id} value={l.id}>{l.courseId} {l.level} · урок {l.number}</option>)}</select>
    <Btn className="w-full" onClick={add}>Новый вопрос</Btn><p className="text-xs text-slate-500">Найдено: {list.length} из {c.questions.length}</p>
    <div className="max-h-96 space-y-1 overflow-y-auto">{list.map(x => <button key={x.id} onClick={() => setSel(x.id)} className={`block w-full rounded-lg border px-3 py-2 text-left text-sm ${x.id === sel ? 'border-rose-500 bg-rose-50' : 'bg-white hover:bg-slate-50'}`}><span className="text-xs text-slate-500">{x.level} · {x.section}</span><br />{(x.prompt || 'Без текста').slice(0, 60)}</button>)}</div></div>
    <div>{cur ? <Card><div className="mb-3 flex flex-wrap items-center gap-2"><b className="mr-auto text-xs">{cur.id}</b><Btn kind="ghost" onClick={() => { patch({ level: cur.level }); go('practice.run.study'); }}>Проверить в практике</Btn>
        <Confirm label="Удалить вопрос" onYes={() => { set(cc => ({ ...cc, questions: cc.questions.filter(x => x.id !== sel) })); setSel(null); }} /></div>
      {cur.options.some(o => !o.trim()) && <p className="mb-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">Заполните все четыре варианта ответа.</p>}
      <Fields fields={fields} value={cur} onChange={(v: Question) => set(cc => ({ ...cc, questions: cc.questions.map(x => (x.id === sel ? { ...v, id: x.id } : x)) }))} /></Card>
      : <Card><p className="text-sm text-slate-500">Выберите вопрос слева или создайте новый.</p></Card>}</div></div>;
}

/* ---------- Подготовка к JLPT, уровни и экзамен ---------- */
function AdminPrep() {
  const { c, set } = useContentApi(); const { s, go, patch } = useApp(); const [skill, setSkill] = useState('grammar'); const [level, setLevel] = useState<LevelId>(s.level);
  const groups = c.prep[skill]?.[level] ?? [];
  const save = (g: any[]) => set(cc => ({ ...cc, prep: { ...cc.prep, [skill]: { ...(cc.prep[skill] ?? {}), [level]: g } } }));
  return <Card><H sub="Базовый минимум: что нужно знать для выбранного уровня">Подготовка к JLPT</H>
    <div className="mb-2 flex flex-wrap gap-2">{A_SKILLS.map(([id, ru]) => <Chip key={id} on={id === skill} onClick={() => setSkill(id)}>{ru}</Chip>)}</div>
    <div className="mb-4 flex flex-wrap gap-2">{A_LV.map(([id]) => <Chip key={id} on={id === level} onClick={() => setLevel(id as LevelId)}>{id}</Chip>)}</div>
    <Fields fields={[fd('groups', 'Группы', 'list', { of: A_GROUP })]} value={{ groups }} onChange={v => save(v.groups)} />
    <Btn kind="ghost" className="mt-4" onClick={() => { patch({ level }); go(`prep.${skill}`); }}>Открыть на сайте</Btn></Card>;
}
function AdminLevels() {
  const { c, set } = useContentApi();
  return <div className="space-y-3"><p className="text-sm text-slate-500">Название, время, проходной балл и секции каждого уровня используются в практике, на главной и в меню.</p>
    {c.levels.map(l => <details key={l.id} className="rounded-xl border bg-white"><summary className="cursor-pointer px-4 py-3 font-semibold">JLPT {l.id} · {l.ru}</summary>
      <div className="border-t p-4"><Fields fields={A_LEVEL} value={l} onChange={v => set(cc => ({ ...cc, levels: cc.levels.map(x => (x.id === l.id ? { ...v, id: l.id } : x)) }))} /></div></details>)}</div>;
}
function AdminExam() {
  const { c, set } = useContentApi(); const next = nextExam(new Date(), c.exam); const bad = c.exam.dates.filter(d => d.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(d.trim()));
  return <Card><H sub="Обратный отсчёт на главной показывает дни до ближайшей даты">Расписание экзамена JLPT</H>
    <Fields fields={A_EXAM} value={c.exam} onChange={v => set(cc => ({ ...cc, exam: { auto: !!v.auto, dates: v.dates } }))} />
    {bad.length > 0 && <p className="mt-3 text-sm text-rose-600">Неверный формат даты: {bad.join(', ')}. Нужно ГГГГ-ММ-ДД.</p>}
    <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">Ближайший экзамен: <b>{next.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}</b>{!c.exam.auto && c.exam.dates.length === 0 ? ' (список дат пуст, поэтому действует автоматическое правило)' : ''}</p></Card>;
}

function AdminSharedPinSettings() {
  const [isOwner, setIsOwner] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = async (action: string, extra: Record<string, unknown> = {}) => {
    const token = localStorage.getItem('katoba:auth:token') || '';
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action, ...extra }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Ошибка сервера.');
    return data;
  };
  useEffect(() => { let alive = true; request('admin-pin-status').then(data => { if (alive) { setIsOwner(data.isOwner === true); setConfigured(data.configured === true); } }).catch(e => { if (alive) setMessage(e instanceof Error ? e.message : 'Не удалось загрузить статус.'); }); return () => { alive = false; }; }, []);
  const save = async () => {
    if (pin.length < 8 || pin.length > 128) return setMessage('Пароль должен содержать от 8 до 128 символов.');
    setBusy(true); setMessage('');
    try { await request('admin-pin-set', { pin }); setPin(''); setConfigured(true); setMessage('Общий пароль сохранён. Теперь он действует для всех пользователей с доступом.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось сохранить пароль.'); }
    finally { setBusy(false); }
  };
  return <Card><b>Единый пароль админ-панели</b>
    {isOwner ? <><p className="mt-1 mb-3 text-sm text-slate-500">{configured ? 'Общий пароль настроен. Владелец может изменить его; новый пароль сразу применяется для всех разрешённых аккаунтов.' : 'Общий пароль пока не настроен. Установите его для всех аккаунтов, которым разрешён вход.'}</p>
      <label className="block text-sm">{configured ? 'Новый общий пароль' : 'Общий пароль (от 8 символов)'}<input type="password" autoComplete="new-password" value={pin} onChange={e => { setPin(e.target.value); setMessage(''); }} className="mt-1 block w-full rounded-lg border px-3 py-2" /></label>
      <div className="mt-3"><Btn disabled={busy} onClick={() => void save()}>{busy ? 'Сохраняем…' : configured ? 'Изменить общий пароль' : 'Установить общий пароль'}</Btn></div></> :
      <p className="mt-1 text-sm text-slate-500">Пароль централизованно управляется владельцем Katoba. Для всех пользователей с разрешением на админ-панель действует один пароль.</p>}
    {message && <p className="mt-2 text-sm text-rose-600">{message}</p>}
  </Card>;
}

/* ---------- Данные и защита ---------- */
function AdminData({ onLock }: { onLock: () => void }) {
  const { c, replace, reset } = useContentApi(); const { s, exportProfile, importProfile } = useApp();
  const [msg, setMsg] = useState(''); const [pin, setPin] = useState(''); const [perr, setPerr] = useState(''); const [g, setG] = useState<Guard>(readGuard);
  const savePin = async () => { if (pin.length < 4 || pin.length > 12) return setPerr('PIN-код должен содержать от 4 до 12 символов.'); const next: Guard = { mode: 'pin', hash: await hashPin(pin) }; kv.set(KEYS.admin, JSON.stringify(next)); setG(next); setPin(''); setPerr('Новый PIN-код сохранён.'); };
  return <div className="space-y-4"><H sub="Резервные копии и защита панели">Данные и защита</H>
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Правки хранятся только в этом браузере и видны только вам: у обычных пользователей сайт остаётся прежним. Чтобы изменения увидели все, выгрузите содержимое в JSON и добавьте его в исходные данные сайта (`src/data`) либо подключите сервер.</p>
    <JsonBox title="Содержимое сайта (курсы, уроки, вопросы, подготовка, уровни, экзамен)" file="katoba-content.json" hint="Загрузка заменит всё текущее содержимое сайта."
      getText={() => JSON.stringify(envelope('content', c), null, 1)} onImport={t => { const d = parseEnvelope(t, 'content'); replace(d); return 'Содержимое сайта загружено.'; }} />
    <JsonBox title="Полная копия (содержимое сайта и профиль пользователя)" file="katoba-backup.json" hint="Загрузка заменит содержимое сайта и ваш профиль на этом устройстве."
      getText={() => JSON.stringify(envelope('backup', { profile: migrateUser(JSON.parse(exportProfile()).data), content: c }), null, 1)}
      onImport={t => { const d = parseEnvelope(t, 'backup'); if (!d || !d.content || !d.profile) throw new Error('В копии нет содержимого или профиля.'); replace(d.content); importProfile(JSON.stringify(envelope('profile', migrateUser(d.profile))), 'replace'); return 'Полная копия загружена.'; }} />
    <Card><b>Сброс к исходным данным</b><p className="mb-3 mt-1 text-sm text-slate-500">Все правки содержимого будут удалены, вернутся уроки, курсы и вопросы из исходной версии. Профиль пользователя не затрагивается.</p>
      <Confirm label="Сбросить содержимое к исходному" sure="Да, сбросить" onYes={() => { reset(); setMsg('Содержимое сброшено к исходным данным.'); }} />{msg && <p className="mt-2 text-sm text-emerald-700">{msg}</p>}</Card>
    <AdminSharedPinSettings />
      <div className="mt-3"><Btn kind="ghost" onClick={onLock}>Заблокировать панель</Btn></div></Card></div>;
}

/* ---------- Обзор админ-панели ---------- */
function AdminDashboard({ c, setTab, setWorkspaceTab }: { c: ReturnType<typeof useContentApi>['c']; setTab: (tab: string) => void; setWorkspaceTab: (tab: 'files'|'users'|'changes'|'notes'|'audit'|'notifications') => void }) {
  const next = nextExam(new Date(), c.exam);
  const days = Math.max(0, Math.ceil((next.getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000));
  const prepGroups = Object.values(c.prep).reduce<number>((total, skill: any) => total + Object.values(skill).reduce((n: number, level: any) => n + (Array.isArray(level) ? level.length : 0), 0), 0);
  const actions: [string, string, string][] = [['courses', '＋', 'Добавить курс'], ['lessons', '▶', 'Создать урок'], ['questions', '?', 'Добавить вопрос'], ['exam', '◷', 'Настроить JLPT']];
  return <div className="katoba-admin-dashboard space-y-4">
    <section className="katoba-admin-hero"><div className="katoba-admin-hero-copy"><span className="katoba-admin-eyebrow">おかえりなさい · ДОБРО ПОЖАЛОВАТЬ</span><h2>Панель управления Katoba</h2><p>Управляйте учебными курсами, содержимым и подготовкой к JLPT в одном месте.</p></div><div className="katoba-admin-hero-status"><span className="katoba-admin-status-dot"/>Контент загружен · {new Date().toLocaleDateString('ru-RU')}</div></section>
    <div className="katoba-admin-stats grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="katoba-admin-stat"><span>Учебные курсы</span><strong>{c.courses.length}</strong><small>программ обучения</small><i className="katoba-admin-stat-mark">▤</i></div>
      <div className="katoba-admin-stat"><span>Уроки</span><strong>{c.lessons.length}</strong><small>учебных материалов</small><i className="katoba-admin-stat-mark">▷</i></div>
      <div className="katoba-admin-stat"><span>Банк вопросов</span><strong>{c.questions.length}</strong><small>заданий для практики</small><i className="katoba-admin-stat-mark">?</i></div>
      <div className="katoba-admin-stat"><span>Материалы JLPT</span><strong>{prepGroups}</strong><small>групп подготовки</small><i className="katoba-admin-stat-mark">✦</i></div>
    </div>
    <div className="katoba-admin-dashboard-grid">
      <section className="katoba-admin-panel"><header><span className="katoba-admin-panel-icon">▥</span><h3>Быстрые действия</h3></header><div className="katoba-admin-quick-actions">{actions.map(([tab, icon, label]) => <button key={tab} onClick={() => setTab(tab)} className="katoba-admin-quick-action"><span>{icon}</span><b>{label}</b></button>)}</div></section>
      <section className="katoba-admin-panel"><header><span className="katoba-admin-panel-icon">◷</span><h3>Ближайший экзамен JLPT</h3></header><div className="katoba-admin-exam"><strong>{next.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}</strong><span>Осталось дней: <b>{days}</b></span><button onClick={() => setTab('exam')}>Управлять датами →</button></div></section>
    </div>
    <section className="katoba-admin-panel"><header><span className="katoba-admin-panel-icon">⚙</span><h3>Управление сайтом</h3><span className="katoba-admin-panel-hint">Пользователи, файлы, публикации и журнал</span></header><div className="katoba-admin-quick-actions">{([['files','▤','Файлы проекта'],['users','♙','Пользователи и роли'],['changes','↻','Черновики и публикации'],['notifications','◉','Оповещения сайта'],['audit','≡','Журнал действий'],['notes','✎','Заметки администратора']] as ['files'|'users'|'changes'|'notes'|'audit'|'notifications',string,string][]).map(([workspaceTab,icon,label])=><button key={workspaceTab} onClick={()=>{setWorkspaceTab(workspaceTab);setTab('workspace');}} className="katoba-admin-quick-action"><span>{icon}</span><b>{label}</b></button>)}</div></section>
    <section className="katoba-admin-panel"><header><span className="katoba-admin-panel-icon">五</span><h3>Уровни JLPT</h3><span className="katoba-admin-panel-hint">Переход к настройкам уровней</span></header><div className="katoba-admin-levels">{A_LV.map(([level]) => <button key={level} onClick={() => setTab('levels')}><span>{level}</span><small>{c.levels.find(l => l.id === level)?.ru ?? 'Уровень'}</small></button>)}</div></section>
    <section className="katoba-admin-panel"><header><span className="katoba-admin-panel-icon">⚙</span><h3>Состояние содержимого</h3></header><div className="katoba-admin-system-rows"><div><span>Курсы</span><b>{c.courses.length} записей</b></div><div><span>Уроки</span><b>{c.lessons.length} записей</b></div><div><span>Вопросы</span><b>{c.questions.length} записей</b></div><div><span>Даты экзамена</span><b>{c.exam.auto ? 'Автоматический режим' : 'Ручное расписание'}</b></div></div><p className="katoba-admin-note">Статистика отражает данные контента Katoba. Метрики посещаемости и пользователей не отображаются, пока для них не подключён отдельный источник аналитики.</p></section>
  </div>;
}

/* ---------- Проверка качества учебного контента ---------- */
function AdminAudit({ setTab }: { setTab: (tab: string) => void }) {
  const { c } = useContentApi();
  const courseIds = new Set(c.courses.map(course => course.id));
  const lessonIds = new Set(c.lessons.map(lesson => lesson.id));
  const checks: { key: string; title: string; detail: string; count: number; tab: string; tone: 'error'|'warning' }[] = [
    { key:'course-title', title:'Курсы без названия', detail:'Укажите русское название курса.', count:c.courses.filter(course => !course.title?.trim()).length, tab:'courses', tone:'error' },
    { key:'course-id-empty', title:'Курсы без идентификатора', detail:'Задайте непустой уникальный ID курса.', count:c.courses.filter(course => !course.id?.trim()).length, tab:'courses', tone:'error' },
    { key:'course-levels', title:'Курсы с некорректными уровнями', detail:'Уровень должен быть N5–N1, а число уроков — положительным целым либо null.', count:c.courses.filter(course => !Array.isArray(course.levels) || course.levels.length === 0 || course.levels.some(item => !A_LV.some(([level]) => level === item.level) || (item.lessons !== null && (!Number.isInteger(item.lessons) || item.lessons < 1)))).length, tab:'courses', tone:'error' },
    { key:'course-level-duplicates', title:'Повторяющиеся уровни в курсе', detail:'Один уровень JLPT должен встречаться в курсе только один раз.', count:c.courses.reduce((total, course) => total + (Array.isArray(course.levels) ? course.levels.length - new Set(course.levels.map(item => item.level)).size : 0), 0), tab:'courses', tone:'warning' },
    { key:'course-id', title:'Повторяющиеся ID курсов', detail:'Идентификаторы должны быть уникальными.', count:c.courses.length - courseIds.size, tab:'courses', tone:'error' },
    { key:'lesson-course', title:'Уроки с неизвестным курсом', detail:'Свяжите урок с существующим курсом.', count:c.lessons.filter(lesson => !courseIds.has(lesson.courseId)).length, tab:'lessons', tone:'error' },
    { key:'lesson-title', title:'Уроки без названия', detail:'Добавьте название урока для отображения в каталоге.', count:c.lessons.filter(lesson => !lesson.title?.trim()).length, tab:'lessons', tone:'warning' },
    { key:'lesson-number-invalid', title:'Некорректный номер урока', detail:'Номер урока должен быть положительным целым числом.', count:c.lessons.filter(lesson => !Number.isInteger(lesson.number) || lesson.number < 1).length, tab:'lessons', tone:'error' },
    { key:'lesson-number', title:'Повтор номера урока', detail:'В одном курсе и уровне номера уроков не должны повторяться.', count:(() => { const seen=new Set<string>(); let duplicates=0; c.lessons.forEach(lesson=>{const key=lesson.courseId+'|'+lesson.level+'|'+lesson.number;if(seen.has(key))duplicates++;else seen.add(key);});return duplicates; })(), tab:'lessons', tone:'warning' },
    { key:'lesson-id', title:'Повторяющиеся ID уроков', detail:'Каждый урок должен иметь уникальный идентификатор.', count:c.lessons.length - lessonIds.size, tab:'lessons', tone:'error' },
    { key:'lesson-level', title:'Уроки с неизвестным уровнем', detail:'Уровень урока должен быть одним из N5–N1.', count:c.lessons.filter(lesson => !A_LV.some(([level]) => level === lesson.level)).length, tab:'lessons', tone:'error' },
    { key:'lesson-words', title:'Уроки без словаря', detail:'Добавьте лексику урока или проверьте, что материал ещё не подготовлен.', count:c.lessons.filter(lesson => !Array.isArray(lesson.words) || lesson.words.length === 0).length, tab:'lessons', tone:'warning' },
    { key:'question-id', title:'Повторяющиеся ID вопросов', detail:'Каждый вопрос банка должен иметь уникальный идентификатор.', count:c.questions.length - new Set(c.questions.map(question => question.id)).size, tab:'questions', tone:'error' },
    { key:'question-level', title:'Вопросы с неизвестным уровнем', detail:'Уровень задания должен быть одним из N5–N1.', count:c.questions.filter(question => !A_LV.some(([level]) => level === question.level)).length, tab:'questions', tone:'error' },
    { key:'exam-date', title:'Некорректные даты экзамена', detail:'Проверьте формат ГГГГ-ММ-ДД и существование календарной даты.', count:(c.exam.dates ?? []).filter(date => { if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return true; const [year, month, day] = date.split('-').map(Number); const parsed = new Date(year, month - 1, day); return parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day; }).length, tab:'exam', tone:'warning' },
    { key:'exam-date-duplicates', title:'Повторяющиеся даты экзамена', detail:'Удалите повторные записи одной и той же даты из расписания.', count:(c.exam.dates ?? []).length - new Set((c.exam.dates ?? []).map(date => date.trim())).size, tab:'exam', tone:'warning' },
    { key:'question-prompt', title:'Вопросы без текста', detail:'Заполните формулировку задания.', count:c.questions.filter(question => !question.prompt?.trim()).length, tab:'questions', tone:'error' },
    { key:'question-why', title:'Вопросы без объяснения ответа', detail:'Добавьте пояснение, почему выбранный ответ верен.', count:c.questions.filter(question => !question.why?.trim()).length, tab:'questions', tone:'warning' },
    { key:'question-duplicate-options', title:'Повторяющиеся варианты ответа', detail:'Проверьте, что варианты ответа отличаются друг от друга.', count:c.questions.filter(question => Array.isArray(question.options) && new Set(question.options.map(option => String(option ?? '').trim().toLocaleLowerCase())).size !== question.options.length).length, tab:'questions', tone:'warning' },
    { key:'question-options', title:'Вопросы с неполными вариантами', detail:'У каждого задания должны быть четыре непустых ответа.', count:c.questions.filter(question => !Array.isArray(question.options) || question.options.length !== 4 || question.options.some(option => !String(option ?? '').trim())).length, tab:'questions', tone:'error' },
    { key:'question-correct', title:'Некорректный номер ответа', detail:'Выберите правильный ответ из четырёх вариантов.', count:c.questions.filter(question => !Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3).length, tab:'questions', tone:'error' },
    { key:'question-lesson', title:'Вопросы с удалённым уроком', detail:'Перепривяжите задание или оставьте его в общем банке.', count:c.questions.filter(question => !!question.lesson && !lessonIds.has(question.lesson)).length, tab:'questions', tone:'warning' },
  ];
  const total = checks.reduce((sum, check) => sum + check.count, 0);
  const errors = checks.filter(check => check.count > 0 && check.tone === 'error').reduce((sum, check) => sum + check.count, 0);
  const warnings = total - errors;
  return <div className="space-y-4">
    <section className="katoba-admin-panel">
      <header><span className="katoba-admin-panel-icon">✓</span><h3>Сводка проверки</h3></header>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-stone-50 p-4"><span className="text-xs text-stone-500">Всего замечаний</span><strong className="mt-1 block text-3xl font-extrabold">{total}</strong></div>
        <div className="rounded-xl bg-rose-50 p-4"><span className="text-xs text-rose-700">Ошибки</span><strong className="mt-1 block text-3xl font-extrabold text-rose-700">{errors}</strong></div>
        <div className="rounded-xl bg-amber-50 p-4"><span className="text-xs text-amber-700">Предупреждения</span><strong className="mt-1 block text-3xl font-extrabold text-amber-700">{warnings}</strong></div>
      </div>
      <p className="mt-3 text-xs text-stone-500">Проверка выполняется по текущему содержимому панели. Она ничего не меняет и не удаляет автоматически.</p>
    </section>
    <section className="katoba-admin-panel">
      <header><span className="katoba-admin-panel-icon">▤</span><h3>Результаты по разделам</h3></header>
      {total === 0 ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Отлично! Проверенные курсы, уроки и вопросы не содержат замечаний.</div> :
        <div className="space-y-2">{checks.filter(check => check.count > 0).map(check => <div key={check.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-100 bg-white p-3">
          <span className={check.tone === 'error' ? 'grid h-8 w-8 place-items-center rounded-lg bg-rose-50 text-rose-700' : 'grid h-8 w-8 place-items-center rounded-lg bg-amber-50 text-amber-700'}>{check.tone === 'error' ? '!' : '△'}</span>
          <div className="min-w-0 flex-1"><b className="block text-sm">{check.title}</b><span className="text-xs text-stone-500">{check.detail}</span></div>
          <strong className="text-lg">{check.count}</strong>
          <button type="button" onClick={() => setTab(check.tab)} className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-semibold hover:bg-stone-50">Исправить →</button>
        </div>)}</div>}
    </section>
  </div>;
}

/* ---------- Публикация содержимого в Cloudflare KV ---------- */
function AdminCloudContent() {
  const { c, replace } = useContentApi();
  const [status, setStatus] = useState('Черновики пока остаются локальными. Публикация обновит общие материалы Katoba.');
  const [busy, setBusy] = useState(false);
  const request = async (action: 'admin-content-load' | 'admin-content-publish', content?: unknown) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...(content === undefined ? {} : { content }) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const publish = async () => {
    setBusy(true); setStatus('Публикуем материалы в KV…');
    try { const result = await request('admin-content-publish', c); setStatus(`Опубликовано в Cloudflare KV. Размер: ${result.bytes} байт · ${new Date(result.savedAt).toLocaleString('ru-RU')}.`); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось опубликовать.'); }
    finally { setBusy(false); }
  };
  const load = async () => {
    setBusy(true); setStatus('Загружаем общую опубликованную версию…');
    try { const result = await request('admin-content-load'); if (!result.content) { setStatus('В KV ещё нет опубликованной версии.'); return; } replace(result.content); setStatus('Общая версия из KV загружена в редактор.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось загрузить.'); }
    finally { setBusy(false); }
  };
  return <section className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
    <div className="min-w-0 flex-1"><b className="block text-sm">Общая публикация контента</b><p className="text-xs">{status}</p></div>
    <Btn kind="ghost" onClick={() => void load()} disabled={busy}>Загрузить из облака</Btn><Btn onClick={() => void publish()} disabled={busy}>{busy ? 'Подождите…' : 'Опубликовать в KV'}</Btn>
  </section>;
}

/* ---------- Экран админ-панели ---------- */
const A_TABS: [string, string][] = [['home', 'Главная'], ['workspace', 'Управление сайтом'], ['courses', 'Курсы'], ['lessons', 'Уроки'], ['questions', 'Вопросы'], ['prep', 'Подготовка к JLPT'], ['levels', 'Уровни JLPT'], ['exam', 'Экзамен'], ['audit', 'Проверка контента'], ['analytics', 'Аналитика'], ['diagnostics', 'Диагностика'], ['data', 'Резервные копии и защита']];
export default function Admin() {
  const { go } = useApp(); const { c } = useContentApi(); const [ok, setOk] = useState(isOpen); const [tab, setTab] = useState('home'); const [workspaceTab, setWorkspaceTab] = useState<'files'|'users'|'changes'|'notes'|'audit'|'notifications'>('files');
  const [serverRole, setServerRole] = useState<'loading'|'admin'|'editor'|'denied'>('loading');
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const toggleTheme = () => { const next = !dark; setDark(next); document.documentElement.dataset.theme = next ? 'dark' : 'light'; };
  useEffect(() => {
    let alive = true; let token = '';
    try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setServerRole('denied'); return () => { alive = false; }; }
    fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'admin-panel-access-check' }) })
      .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok || data?.allowed !== true) throw new Error('admin'); if (alive) setServerRole('admin'); })
      .catch(() => { if (alive) setServerRole('denied'); });
    return () => { alive = false; };
  }, []);
  if (serverRole === 'loading') return <Card className="mx-auto max-w-md"><H sub="Проверяем права доступа на сервере.">Проверка администратора…</H><p className="text-sm text-slate-500">Пожалуйста, подождите.</p></Card>;
  if (serverRole === 'denied') return <Card className="mx-auto max-w-md"><H sub="Для входа необходим аккаунт с ролью администратора Katoba.">Доступ к админ-панели закрыт</H><p className="mb-3 text-sm text-slate-500">Войдите под разрешённой учётной записью. PIN-код браузера не предоставляет административные права.</p><Btn onClick={() => go('auth')}>Войти в аккаунт</Btn><Btn kind="ghost" className="ml-2" onClick={() => go('home')}>На главную</Btn></Card>;
  if (!ok) return <AdminGate onOk={() => setOk(true)} />;
  return <div className="katoba-admin-shell katoba-admin-layout">
    <header className="katoba-admin-topbar"><button className="katoba-admin-brand" onClick={() => setTab('home')}><span className="katoba-admin-brand-mark">花</span><span><b>Katoba</b><small>Админ-панель</small></span></button><div className="katoba-admin-topbar-spacer"/><span className="katoba-admin-live"><i/>Содержимое доступно</span><button className="katoba-admin-theme-toggle" onClick={toggleTheme} aria-label="Переключить тему">{dark ? '☀' : '☾'}</button><button className="katoba-admin-topbar-action" onClick={() => go('home')}>Открыть сайт ↗</button></header>
    <div className="katoba-admin-frame"><aside className="katoba-admin-sidebar"><div className="katoba-admin-sidebar-caption">УПРАВЛЕНИЕ</div><button type="button" className="katoba-admin-nav-item katoba-admin-edit-page-action" onClick={() => window.dispatchEvent(new CustomEvent('katoba:open-page-editor'))}><span>✎</span>Редактировать страницу</button>{A_TABS.map(([id, ru]) => <button key={id} onClick={() => setTab(id)} className={id === tab ? 'katoba-admin-nav-item active' : 'katoba-admin-nav-item'}><span>{({'home':'⌂','courses':'▤','lessons':'▷','questions':'?','prep':'✦','levels':'五','exam':'◷','workspace':'▧','audit':'✓','analytics':'▥','diagnostics':'⌁','data':'⚙'} as Record<string,string>)[id]}</span>{ru}</button>)}<div className="katoba-admin-sidebar-bottom"><button onClick={() => {setOpen(false);setOk(false);}}>⟵ Заблокировать панель</button></div></aside>
      <main className="katoba-admin-main"><div className="katoba-admin-page-heading"><div><span className="katoba-admin-eyebrow">KATOBA / ADMIN</span><h1>{A_TABS.find(([id]) => id === tab)?.[1] ?? 'Главная'}</h1></div><span className="katoba-admin-page-date">{new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}</span></div>
        {['courses','lessons','questions','prep','levels','exam'].includes(tab) && <AdminCloudContent />}
        {tab === 'home' && <AdminDashboard c={c} setTab={setTab} setWorkspaceTab={setWorkspaceTab}/>}
        {tab === 'lessons' && <AdminLessons />}{tab === 'courses' && <AdminCourses />}{tab === 'questions' && <AdminQuestions />}{tab === 'prep' && <AdminPrep />}{tab === 'levels' && <AdminLevels />}{tab === 'exam' && <AdminExam />}
        {tab === 'workspace' && <AdminWorkspace pageKey="admin" initialTab={workspaceTab} />}{tab === 'audit' && <AdminAudit setTab={setTab} />}{(tab === 'analytics' || tab === 'diagnostics') && <AdminInsights mode={tab} />}{tab === 'data' && <AdminData onLock={() => { setOpen(false); setOk(false); }} />}
      </main>
    </div>
  </div>;
}