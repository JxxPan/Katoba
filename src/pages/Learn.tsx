import { useEffect, useState } from 'react';
import type { Course as CourseT } from '../data/catalog';
import { FLAGSHIP, SKILLS, LevelId, ReviewItem } from '../data/catalog';
import { useContent } from '../contentStore';
import { iso, streakOf, useApp } from '../store';
import { Btn, Card, Chip, Drop, EmptyState, H } from '../components/ui';
import QuestionCard from '../components/QuestionCard';
import Jp from '../components/Jp';

const total = (c: CourseT) => c.levels.reduce((a, l) => a + (l.lessons ?? 0), 0);
const readyCountForCourse = (lessons: { courseId: string }[], courseId: string) => lessons.filter(l => l.courseId === courseId).length;

export function Learn() {
  const { courses: COURSES, levels: LEVELS, lessons: LESSONS } = useContent();
  const { go } = useApp(); const [lv, setLv] = useState<LevelId | null>(null);
  const show = (c: CourseT) => !lv || c.levels.some(l => l.level === lv);
  const readyCount = (c: CourseT) => LESSONS.filter(l => l.courseId === c.id).length;
  const card = (c: CourseT, big = false) => <button key={c.id} onClick={() => go(`learn.course.${c.id}`)} className="rounded-2xl border bg-white p-4 text-left shadow-sm hover:border-rose-400">
    <div className="font-semibold">{c.title}</div><div className="text-xs text-slate-500">{c.jp}</div>
    {big && FLAGSHIP[c.id] && <p className="mt-2 text-sm text-slate-600">{FLAGSHIP[c.id]}</p>}
    <div className="mt-2 flex flex-wrap gap-1">{c.levels.map(l => { const available = LESSONS.filter(x => x.courseId === c.id && x.level === l.level).length; return <span key={l.level} className="rounded bg-slate-100 px-2 py-0.5 text-xs">{l.label ?? l.level} · {available}/{l.lessons ?? '—'} доступно</span>; })}</div>
    <div className="mt-2 text-xs text-rose-600">Материалы: {readyCount(c)} из {total(c) || '—'} уроков · открыть курс →</div></button>;
  const grid = (g: 'book' | 'pj') => { const l = COURSES.filter(c => c.group === g && show(c)); return l.length ? <div className="grid gap-3 md:grid-cols-3">{l.map(c => card(c))}</div> : <EmptyState title="Для этого уровня курсов нет" action={<Btn onClick={() => setLv(null)}>Показать все</Btn>} />; };
  const tile = (id: string, a: string, b: string, to: string) => <button key={id} onClick={() => go(to)} className="rounded-2xl border bg-white p-4 text-left shadow-sm hover:border-rose-400"><div className="font-semibold">{a}</div><div className="text-xs text-slate-500">{b}</div></button>;
  return <div className="space-y-8">
    <Card><H sub="Все учебники и маршруты подготовки к JLPT в одном месте">Онлайн-курсы японского</H>
      <p className="text-sm text-slate-600">Учитесь по знакомому учебнику (Minna no Nihongo, Sou Matome, Shin Kanzen Master) или идите по маршруту от N5 до N1.</p>
      <p className="mt-3 text-xs text-slate-500">Или выберите уровень JLPT:</p>
      <div className="mt-1 flex flex-wrap gap-2"><Chip on={lv === null} onClick={() => setLv(null)}>Все</Chip>{LEVELS.map(l => <Chip key={l.id} on={lv === l.id} onClick={() => setLv(l.id)}>JLPT {l.id}</Chip>)}</div></Card>
    <section><H sub="Выберите навык">Подготовка к JLPT</H><div className="grid grid-cols-2 gap-3 md:grid-cols-3">{SKILLS.map(k => tile(k.id, k.ru, k.jp, k.id === 'vocabgames' ? 'stub.vocabgames' : `prep.${k.id}`))}</div></section>
    <section><H sub="Выделенные учебные направления">Флагманские курсы</H><div className="grid gap-3 md:grid-cols-3">{COURSES.filter(c => FLAGSHIP[c.id] && show(c)).map(c => card(c, true))}</div></section>
    <section><H sub="Каталог по учебникам и сериям">Курсы и учебники</H>{grid('book')}</section>
    <section><H sub="Пошаговые дневные треки: одна цель в день">Курсы Katoba</H>{grid('pj')}</section>
  </div>;
}

export function Course({ id }: { id: string }) {
  const { courses: COURSES, lessons: LESSONS, questions: QUESTIONS } = useContent();
  const { s, go, patch } = useApp(); const c = COURSES.find(x => x.id === id);
  const [lv, setLv] = useState<LevelId | null>(c?.levels[0].level ?? null);
  if (!c) return <EmptyState title="Курс не найден" action={<Btn onClick={() => go('learn')}>К каталогу</Btn>} />;
  const first = (l: LevelId) => (c.id === 'minna' && l === 'N4' ? 26 : 1);
  const availableFor = (l: LevelId) => LESSONS.filter(x => x.courseId === c.id && x.level === l).sort((a, b) => a.number - b.number);
  const firstAvailable = (l: LevelId) => availableFor(l)[0];
  const open = (l: LevelId, n: number) => go(`learn.lesson.${c.id}.${l}.${n}`);
  const cur = c.levels.find(l => l.level === lv); const available = readyCountForCourse(LESSONS, c.id);
  const planned = total(c); const passed = LESSONS.filter(l => l.courseId === c.id && s.done.includes(l.id)).length;
  const questionCount = QUESTIONS.filter(q => c.levels.some(l => l.level === q.level)).length;
  const stat = (v: string | number, l: string) => <div className="rounded-xl bg-white/70 p-2"><div className="text-lg font-bold">{v}</div><div className="text-[11px] text-slate-500">{l}</div></div>;
  return <div className="space-y-4"><Btn kind="ghost" onClick={() => go('learn')}>← Все курсы</Btn>
    <Card className="bg-gradient-to-br from-rose-50 to-white"><p className="text-xs font-semibold text-rose-600">КУРС</p><h1 className="text-2xl font-bold">{c.title}</h1><p className="text-sm text-slate-500">{c.jp}</p>
      {FLAGSHIP[c.id] && <p className="mt-2 text-sm">{FLAGSHIP[c.id]}</p>}
      <div className="mt-3 grid grid-cols-4 gap-2 text-center">{stat(planned || '—', 'по плану')}{stat(available, 'доступно')}{stat(passed, 'пройдено')}{stat(streakOf(s.days), 'дн. подряд')}</div>
      {c.levels[0].lessons ? <div className="mt-4">{firstAvailable(c.levels[0].level) ? <Btn onClick={() => open(c.levels[0].level, firstAvailable(c.levels[0].level)!.number)}>Начать доступный урок →</Btn> : <Btn disabled>Материалы готовятся</Btn>}</div> : null}</Card>
    <Card><H sub="Выберите уровень и начните с нужного урока">Где начать</H>
      <div className="grid gap-3 md:grid-cols-2">{c.levels.map(l => <div key={l.level} className={`rounded-xl border p-4 ${lv === l.level ? 'border-rose-400 bg-rose-50' : ''}`}>
        <div className="font-bold">{c.id === 'minna' ? (l.level === 'N5' ? 'Том I · ' : 'Том II · ') : ''}JLPT {l.level}</div>
        <div className="text-xs text-slate-500">{l.lessons ? `По плану: ${first(l.level)}–${first(l.level) + l.lessons - 1}` : 'Число уроков уточняется'} · доступно: {availableFor(l.level).length}</div>
        <div className="mt-3 flex flex-wrap gap-2">{firstAvailable(l.level) ? <Btn onClick={() => { setLv(l.level); open(l.level, firstAvailable(l.level)!.number); }}>Начать доступный урок →</Btn> : <Btn disabled>Материалы готовятся</Btn>}
          {QUESTIONS.some(q => q.level === l.level) ? <Btn kind="ghost" onClick={() => { patch({ level: l.level }); go('practice'); }}>Практика JLPT {l.level}</Btn> : <Btn kind="ghost" disabled>Тесты готовятся</Btn>}<Btn kind="ghost" onClick={() => setLv(l.level)}>Оглавление</Btn></div></div>)}</div></Card>
    <Card><H sub={`Доступно ${availableFor(lv ?? c.levels[0].level).length} из ${cur?.lessons ?? '—'} уроков по плану`}>Оглавление</H>
      <div className="mb-4 flex flex-wrap gap-2">{c.levels.map(l => <Chip key={l.level} on={lv === l.level} onClick={() => setLv(l.level)}>{l.level} · {l.lessons ?? '—'} ур.</Chip>)}</div>
      {cur?.lessons ? <div className="grid gap-2 sm:grid-cols-2">{Array.from({ length: cur.lessons }, (_, i) => i + first(cur.level)).map(num => {
        const les = LESSONS.find(l => l.courseId === c.id && l.level === lv && l.number === num);
        return <button key={num} type="button" disabled={!les} onClick={() => les && open(cur.level, num)} className={`rounded-xl border p-3 text-left ${les ? 'bg-emerald-50 hover:border-rose-400' : 'cursor-not-allowed bg-slate-50 text-slate-400'}`}>
          <div className="text-xs text-slate-500">{String(num).padStart(2, '0')}</div><div className="font-medium">{les ? les.jp.replace(/^第\d+課\s*/, '') : `Урок ${num}`}</div><div className="text-xs text-slate-500">{les ? les.title : 'Материал готовится'}</div>{les && s.done.includes(les.id) && <div className="text-xs font-semibold text-emerald-700">Пройден</div>}</button>; })}</div>
        : <EmptyState title="Число уроков уточняется" text="Число уроков для этого уровня будет добавлено позже." />}
    </Card></div>;
}

const SECS: [string, string][] = [['note', 'Заметка'], ['vocab', 'Слова'], ['kanji', 'Кандзи'], ['grammar', 'Грамматика'], ['dialogue', 'Диалоги'], ['reading', 'Чтение'], ['listening', 'Аудирование'], ['practice', 'Практика']];
const Sec = ({ id, t, sub, children }: { id: string; t: string; sub?: string; children: any }) => <section id={`sec-${id}`} className="scroll-mt-32 space-y-3"><H sub={sub}>{t}</H>{children}</section>;

export function LessonView({ course, level, n }: { course: string; level: string; n: number }) {
  const { courses: COURSES, lessons: LESSONS, questions: QUESTIONS } = useContent();
  const { s, go, touch, patch, toggleDone } = useApp(); const c = COURSES.find(x => x.id === course);
  const lesson = LESSONS.find(l => l.courseId === course && l.level === level && l.number === n);
  const [done, setDone] = useState<{ added: number; total: number } | null>(null); const [act, setAct] = useState('note'); const [pick, setPick] = useState<Record<number, number>>({}); const [sub, setSub] = useState<Record<number, boolean>>({});
  const view = `learn.lesson.${course}.${level}.${n}`;
  const title = `${c?.title ?? course} · ${level} · Урок ${n}`; const due = iso(new Date()); const key = `${course}-${level}-${n}`;
  const addReview = (items: ReviewItem[]) => { const have = new Set(s.review.map(r => r.id)); patch({ review: [...s.review, ...items.filter(i => !have.has(i.id))] }); touch(); };
  const back = <Btn kind="ghost" onClick={() => go(`learn.course.${course}`)}>← К урокам курса</Btn>;
  useEffect(() => {
    if (!lesson) return;
    const els = SECS.map(([id]) => document.getElementById(`sec-${id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(es => { const v = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setAct(v.target.id.slice(4)); }, { rootMargin: '-130px 0px -65% 0px' });
    els.forEach(e => io.observe(e)); return () => io.disconnect();
  }, [lesson]);
  if (!lesson) return <div className="space-y-4">{back}
    <Card><div className="flex items-start justify-between"><H sub="Каркас: контент урока ещё не добавлен">{title}</H></div>
      <div className="space-y-3"><div className="rounded-xl border border-dashed bg-slate-50 p-4 text-sm text-slate-500"><b className="text-slate-700">Слова, кандзи, грамматика, диалоги, чтение, аудирование, практика</b><br />Все блоки урока появятся на этой странице одним списком.</div>
        <EmptyState title="Урок наполняется по одному за запрос" /></div>
      <div className="mt-5 flex flex-wrap gap-2"><Btn disabled>Изучить урок</Btn><Btn kind="ghost" onClick={() => go('practice.run.quick')}>Мини-тест {level}</Btn></div></Card></div>;
  const cWords = lesson.words.map((w, i): ReviewItem => ({ id: `w-${key}-${i}`, kind: 'word', title: `${w.jp || w.kana} (${w.kana}) — ${w.ru}`, front: w.jp || w.kana, back: `${w.kana} · ${w.romaji} — ${w.ru}`, due, step: 0, intervalDays: 0, easeFactor: 2.5, lapses: 0, introducedAt: new Date().toISOString(), lastReviewed: '' }));
  const cKanji = lesson.kanji.map((k, i): ReviewItem => ({ id: `k-${key}-${i}`, kind: 'kanji', title: `${k.k} (${k.read}) — ${k.ru}`, front: k.k, back: `${k.read} — ${k.ru}`, due, step: 0 }));
  const cGram = lesson.grammar.map((g, i): ReviewItem => ({ id: `g-${key}-${i}`, kind: 'grammar', title: g.title, front: g.title, back: `${g.form} — ${g.meaning}`, due, step: 0 }));
  const study = () => { const have = new Set(s.review.map(r => r.id)); const all = [...cWords, ...cKanji, ...cGram]; const fresh = all.filter(x => !have.has(x.id)); patch({ review: [...s.review, ...fresh] }); touch(); setDone({ added: fresh.length, total: all.length }); };
  const jump = (id: string) => { setAct(id); document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const lq = QUESTIONS.filter(q => q.lesson === lesson.id);
  const sent = lq.filter((_, i) => sub[i]).length; const ok = lq.filter((q, i) => sub[i] && pick[i] === q.correct).length;
  const comps = lesson.words.filter(w => /^[\u4e00-\u9fff]{2,}$/.test(w.jp));
  const rd = (jp: string, kana: string) => <>{jp}{s.furigana && jp !== kana && <div className="text-xs text-slate-500">{kana}</div>}</>;
  return <div className="space-y-6">{back}
    <Card><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-rose-600">{title} из 50</p><h2 className="text-2xl font-bold leading-loose"><Jp jp={lesson.jp} reading={lesson.jpRead} /></h2><p className="text-lg">{lesson.title}</p><p className="text-sm text-slate-500">{lesson.subtitle}</p></div></div>
      <div className="mt-3 flex flex-wrap gap-1">{lesson.tags.map(t => <span key={t} className="rounded bg-rose-50 px-2 py-0.5 text-xs text-rose-700">{t}</span>)}{s.done.includes(lesson.id) && <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Пройден</span>}</div></Card>
    <div className="sticky z-10 -mx-4 overflow-x-auto border-b bg-white px-4 py-2" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 3.9rem)' }}><div className="flex gap-2 whitespace-nowrap">{SECS.map(([id, ru]) => <Chip key={id} on={act === id} onClick={() => jump(id)}>{ru}</Chip>)}</div></div>
    <Sec id="note" t="Заметка преподавателя" sub="Нюансы и частые ошибки"><div className="rounded-xl bg-amber-50 p-4 text-sm">{lesson.teacherNote}</div></Sec>
    <Sec id="vocab" t="Слова" sub={`Слов: ${lesson.words.length}`}>
      <Btn onClick={() => addReview(cWords)}>Добавить все слова в повторение</Btn>
      <Card><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-2 pr-3">Слово</th><th className="pr-3">Ромадзи</th><th>Перевод</th></tr></thead>
        <tbody>{lesson.words.map((w, i) => <tr key={i} className="border-b align-top"><td className="py-2 pr-3 text-base"><Jp jp={w.jp || w.kana} reading={w.kana} /></td><td className="pr-3 text-slate-500">{w.romaji}</td><td>{w.ru}</td></tr>)}</tbody></table></div></Card>
      {lesson.glossary.length > 0 && <Drop t={`Справочный глоссарий (${lesson.glossary.length})`}><div className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm md:grid-cols-3">{lesson.glossary.map(([jp, ru]) => <div key={jp}><span className="text-base">{jp}</span> — <span className="text-slate-600">{ru}</span></div>)}</div></Drop>}</Sec>
    <Sec id="kanji" t="Кандзи" sub={`Иероглифов в уроке: ${lesson.kanji.length}`}>
      <Btn onClick={() => addReview(cKanji)}>Добавить кандзи в повторение</Btn>
      <Drop t={`Составные слова с кандзи (${comps.length})`}><ul className="divide-y">{comps.map((w, i) => <li key={i} className="flex items-start gap-3 py-2"><span className="w-24 shrink-0 text-xl leading-loose"><Jp jp={w.jp} reading={w.kana} /></span><div className="text-sm"><div>{w.kana} <span className="text-slate-400">· {w.romaji}</span></div><div className="text-slate-600">{w.ru}</div><div className="text-xs text-slate-400">{[...w.jp].join(' + ')}</div></div></li>)}</ul></Drop>
      <Drop t={`Отдельные иероглифы (${lesson.kanji.length})`}><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-2 pr-3">Кандзи</th><th className="pr-3">Чтения</th><th className="pr-3">Значение</th><th>В словах</th></tr></thead>
        <tbody>{lesson.kanji.map((k, i) => <tr key={i} className="border-b align-top"><td className="py-2 pr-3 text-2xl">{k.k}</td><td className="pr-3">{k.read}</td><td className="pr-3">{k.ru}</td><td>{k.ex.split(', ').map((tok, j) => <span key={j} className="mr-2 inline-block leading-loose"><Jp jp={tok} reading={lesson.words.find(x => x.jp === tok)?.kana} /></span>)}</td></tr>)}</tbody></table></div></Drop></Sec>
    <Sec id="grammar" t="Грамматика" sub={`Тем: ${lesson.grammar.length}`}>{lesson.grammar.map((g, gi) => <Card key={gi}><div className="flex items-start justify-between gap-2"><div><h3 className="text-lg font-bold">{gi + 1}. {g.title}</h3><p className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 font-mono text-sm">{g.form}</p></div>
      <Btn kind="ghost" onClick={() => addReview([cGram[gi]])}>В повторение</Btn></div>
      <p className="mt-3 text-sm">{g.meaning}</p><ul className="mt-2 list-disc pl-5 text-sm">{g.usage.map((u, i) => <li key={i}>{u}</li>)}</ul>
      <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm"><b>Частые ошибки</b><ul className="mt-1 list-disc pl-5">{g.mistakes.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
      <ul className="mt-3 space-y-2">{g.examples.map((e, i) => <li key={i} className="rounded-xl border p-3"><div className="text-lg leading-loose"><Jp jp={e.jp} reading={e.reading} /></div><div className="text-sm">{e.ru}</div></li>)}</ul></Card>)}</Sec>
    <Sec id="dialogue" t="Диалоги">{lesson.dialogues.map((d, di) => <Card key={di}><b>{d.title}</b><ul className="mt-3 space-y-3">{d.lines.map((l, i) => <li key={i} className="flex gap-3"><span className="w-16 shrink-0 text-xs font-semibold text-rose-600">{l.who}</span><div><div className="text-lg leading-loose"><Jp jp={l.jp} reading={l.reading} /></div><div className="text-sm">{l.ru}</div></div></li>)}</ul></Card>)}</Sec>
    <Sec id="reading" t="Чтение">{lesson.passages.map((p, i) => <Card key={i}><b>{p.title}</b><p className="mt-2 text-lg leading-loose"><Jp jp={p.jp} reading={p.reading} /></p><p className="mt-2 text-sm">{p.ru}</p></Card>)}</Sec>
    <Sec id="listening" t="Аудирование">{lesson.listening && (lesson.listening.file || lesson.listening.transcript) ? <Card>{lesson.listening.file && <audio controls src={lesson.listening.file} className="mb-3 w-full" />}{lesson.listening.transcript && <p className="text-sm">{lesson.listening.transcript}</p>}</Card>
      : <EmptyState title="Аудиозаписи урока ещё не добавлены" text="Пока читайте диалоги вслух по транскрипту." action={<Btn kind="ghost" onClick={() => jump('dialogue')}>К диалогам</Btn>} />}</Sec>
    <Sec id="practice" t="Практика" sub={sent ? `Отвечено: ${sent} из ${lq.length} · верно: ${ok}` : `Вопросов: ${lq.length}`}>
      {lq.map((q, i) => <QuestionCard key={q.id} q={q} n={i + 1} total={lq.length} picked={pick[i] ?? null} submitted={!!sub[i]} onPick={k => setPick(p => ({ ...p, [i]: k }))} onSubmit={() => { setSub(p => ({ ...p, [i]: true })); touch(); }} />)}
      <div className="flex flex-wrap gap-2"><Btn kind="ghost" onClick={() => { setPick({}); setSub({}); }}>Сбросить ответы</Btn><Btn kind="ghost" onClick={() => { patch({ level: level as LevelId }); go('practice.run.quick'); }}>Мини-тест {level} в режиме практики</Btn></div></Sec>
    <Card className="border-rose-200 bg-rose-50"><H sub={`Слов: ${cWords.length} · иероглифов: ${cKanji.length} · тем грамматики: ${cGram.length}`}>Изучить урок</H>
      <p className="mb-3 text-sm text-slate-600">Все слова, иероглифы и темы грамматики попадут в список изучения. Карточки будут возвращаться через 1, 3, 7, 14, 30 и 60 дней.</p>
      <div className="flex flex-wrap gap-2"><Btn onClick={study}>Изучить урок — добавить {cWords.length + cKanji.length + cGram.length} карточек</Btn><Btn kind="ghost" onClick={() => { toggleDone(lesson.id); touch(); }}>{s.done.includes(lesson.id) ? 'Снять отметку «пройден»' : 'Отметить урок пройденным'}</Btn></div>
      {done && <p className="mt-3 text-sm">Новых карточек добавлено: {done.added} из {done.total}. <button className="font-semibold text-rose-600 underline" onClick={() => go('review')}>Перейти к повторению</button></p>}</Card>
    <div className="flex flex-wrap gap-2"><Btn onClick={() => go(`learn.lesson.${course}.${level}.${n + 1}`)}>Следующий урок →</Btn><Btn kind="ghost" onClick={() => go('review')}>К повторению</Btn><Btn kind="ghost" onClick={() => jump('note')}>↑ К началу урока</Btn></div></div>;
}

