import { useEffect, useState } from 'react';
import type { Course as CourseT } from '../data/catalog';
import { LOOP, MODES, PATH, SKILLS, LevelId } from '../data/catalog';
import { useContent } from '../contentStore';
import { iso, nextExam, streakOf, useApp } from '../store';
import { Btn, Card, Chip, H } from '../components/ui';
import QuestionCard from '../components/QuestionCard';
import AdSlot from '../components/AdSlot';

const FAQ: [string, string][] = [
  ['Что такое JLPT?', 'Официальный экзамен по японскому языку (Japanese-Language Proficiency Test), его проводят Japan Foundation и JEES. Пять уровней: от N5 (начальный) до N1 (продвинутый).'],
  ['Чем отличаются режимы практики?', 'Быстрая практика — разминка с мгновенным итогом. Режим обучения — свой темп, пауза и разбор. Реальный экзамен — таймер, секции и аудио один раз, как на тесте.'],
  ['Это бесплатно?', 'Базовые уроки и быстрая практика доступны бесплатно. Premium открывает дополнительные возможности, включая безлимитное Smart Review и реальный экзаменационный режим на готовых уровнях. Доступ Premium пока выдаётся администратором.'],
  ['Где посмотреть свои ответы и ошибки?', 'В Профиле: история попыток, статистика и работа над ошибками.'],
];
const BENEFITS: [string, string][] = [
  ['Короткие занятия каждый день', '15 минут хватает: выберите урок, немного потренируйтесь и всегда знайте, что делать дальше.'],
  ['Колода повторения собирается сама', 'Слова урока и грамматика попадают в Smart Review одной кнопкой, а ошибки из тестов — автоматически.'],
  ['Расписание, а не гора карточек', 'Повторения распределены по дням, поэтому вы видите, что повторить сегодня, а не бесконечную стопку.'],
];

function Countdown() {
  const { exam } = useContent();
  const { go } = useApp(); const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const d = nextExam(now, exam); const ms = d.getTime() - now.getTime(); const p = (n: number) => String(n).padStart(2, '0');
  const days = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  return <div><H sub="Экзамен проходит дважды в год, в первое воскресенье июля и декабря">До ближайшего экзамена JLPT</H>
    <p className="text-sm text-slate-600">{d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}</p>
    {ms > 0 ? <div className="mt-2 flex items-end gap-4"><div><div className="text-4xl font-bold text-rose-600">{days}</div><div className="text-xs text-slate-500">дн.</div></div><div className="pb-1 font-mono text-xl">{p(h)}:{p(m)}:{p(s)}</div></div> : <p className="mt-2 text-xl font-bold text-rose-600">Экзамен проходит сегодня</p>}
    <button onClick={() => go('stub.sprint')} className="mt-3 text-sm text-rose-600 underline">План спринта перед экзаменом</button></div>;
}

export default function Home() {
  const { courses: COURSES, levels: LEVELS, lessons: LESSONS, questions: QUESTIONS } = useContent();
  const { s, patch, go } = useApp();
  const [pick, setPick] = useState<number | null>(null); const [sent, setSent] = useState(false); const [faq, setFaq] = useState<number | null>(null);
  const due = s.review.filter(r => r.due <= iso(new Date())).length; const demo = QUESTIONS[0]; const note = LESSONS[0];
  const test = (l: LevelId) => { patch({ level: l }); go('practice'); };
  const stat = (v: string | number, l: string, to: string) => <button onClick={() => go(to)} className="rounded-2xl border bg-white p-4 text-left shadow-sm hover:bg-slate-50"><div className="text-2xl font-bold">{v}</div><div className="text-xs text-slate-500">{l}</div></button>;
  const books = COURSES.filter(c => c.group === 'book'); const pj = COURSES.filter(c => c.group === 'pj');
  const chipRow = (c: CourseT) => <button key={c.id} onClick={() => go(`learn.course.${c.id}`)} className="rounded-2xl border bg-white p-4 text-left shadow-sm hover:border-rose-400"><div className="font-semibold">{c.title}</div><div className="text-xs text-slate-500">{c.jp}</div>
    <div className="mt-2 flex flex-wrap gap-1">{c.levels.map(l => <span key={l.level} className="rounded bg-slate-100 px-2 py-0.5 text-xs">{l.label ?? l.level} · {l.lessons ?? '—'}</span>)}</div></button>;
  return <div className="space-y-10">
    <Card className="bg-gradient-to-br from-rose-50 to-white">
      <p className="text-xs font-semibold text-rose-600">日本語 (にほんご) — японский язык</p>
      <h1 className="mt-1 text-2xl font-bold md:text-3xl">Японский шаг за шагом — от первого урока до JLPT N1</h1>
      <p className="mt-2 text-sm text-slate-600">Уроки по учебникам, пробные тесты в формате экзамена и умное повторение — в одном месте.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2"><Btn onClick={() => go('practice.run.quick')}>Пробный тест {s.level} — бесплатно →</Btn><Btn kind="ghost" onClick={() => go('learn')}>Путь по учебникам</Btn>{s.account && <button type="button" onClick={() => go('premium')} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${s.account.premium ? 'border-amber-300 bg-amber-100 text-amber-800' : 'border-slate-200 bg-white/80 text-slate-600'}`}>{s.account.premium ? '✦ Katoba Premium активен' : 'Katoba Premium · узнать'}</button>}</div>
      <div className="mt-4 rounded-xl border bg-white p-4"><p className="text-xs font-semibold text-slate-500">ВАШ БЕСПЛАТНЫЙ ПРОБНЫЙ ТЕСТ</p><p className="font-semibold">JLPT {s.level} · формат экзамена · быстрая практика</p><p className="text-xs text-slate-500">Без регистрации и банковской карты.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-sm text-slate-500">Другой уровень:</span>{LEVELS.map(l => <Chip key={l.id} on={s.level === l.id} onClick={() => patch({ level: l.id })}>{l.id}</Chip>)}</div></div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">{['✓ Разбор каждого ответа', '✓ Режимы как на экзамене', '✓ Умное повторение'].map(x => <span key={x} className="rounded-full bg-white px-3 py-1 shadow-sm">{x}</span>)}</div>
    </Card>
    <div className="grid gap-4 md:grid-cols-3">
      <Card className="md:col-span-2"><Countdown /></Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-1">{stat(`🔥 ${streakOf(s.days)}`, 'дн. подряд (стрик)', 'profile')}{stat(due, 'повторений на сегодня', 'review')}</div></div>
    <AdSlot slot="home-inline" premium={s.account?.premium === true} />
    <section><H sub="Каждый уровень: учебник + пробный тест в формате JLPT">Ваш путь в японском</H>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 shadow-sm"><b>あ</b> Азбука (хирагана и катакана) <Btn kind="ghost" className="ml-auto" onClick={() => go('tools.kana')}>Таблица каны</Btn></div>
        {PATH.map(p => <div key={p.level} className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3 shadow-sm"><span className="w-10 text-lg font-bold text-rose-600">{p.level}</span>
          {p.books.map(b => <Chip key={b.name} onClick={() => go(`learn.course.${b.id}`)}>{b.name}</Chip>)}<Btn className="ml-auto" onClick={() => test(p.level)}>Тест {p.level}</Btn></div>)}
        </div></section>
    <section><H sub="Те же книги, что в языковых школах, урок за уроком">Учитесь по проверенным учебникам</H><div className="grid gap-3 md:grid-cols-3">{books.map(chipRow)}</div></section>
    <section><H sub="Одна цель в день, тесты с разбором">Курсы по кандзи и словам</H><div className="grid gap-3 md:grid-cols-2">{pj.map(chipRow)}</div></section>
    {demo && <section><H sub="Не просто «верно/неверно»: почему верный вариант верен, почему не подходят остальные и совет преподавателя">После каждого ответа — разбор</H>
      <QuestionCard q={demo} n={1} total={1} picked={pick} submitted={sent} onPick={setPick} onSubmit={() => setSent(true)} />
      <Btn kind="ghost" className="mt-3" onClick={() => go('practice.run.quick')}>Попробовать целый тест →</Btn></section>}
    <section><H sub="Звук один раз, таймер не останавливается, секции закрываются">Условия, как в день экзамена</H>
      <div className="grid gap-4 md:grid-cols-3">{MODES.map(m => <Card key={m.id}><span className="text-xs font-semibold text-slate-500">{m.tag}</span><h3 className="text-lg font-bold">{m.ru}</h3><p className="mt-2 text-sm">{m.desc}</p><Btn className="mt-3 w-full" onClick={() => go(`practice.run.${m.id}`)}>Начать</Btn></Card>)}</div>
      <Btn kind="ghost" className="mt-3" onClick={() => go('stub.compare')}>Сравнить все три режима</Btn></section>
    <section><H sub="Каждый вопрос питает следующее занятие">Как это работает</H>
      <div className="flex flex-wrap items-center gap-2">{LOOP.map((x, i) => <span key={x} className="flex items-center gap-2"><span className="rounded-lg bg-rose-50 px-3 py-1 text-sm font-medium text-rose-700">{i + 1}. {x}</span>{i < LOOP.length - 1 && <span>→</span>}</span>)}</div></section>
    <section><H>Учитесь, не выгорая</H><div className="grid gap-4 md:grid-cols-3">{BENEFITS.map(([t, d]) => <Card key={t}><b>{t}</b><p className="mt-1 text-sm text-slate-600">{d}</p></Card>)}</div>
      <Btn kind="ghost" className="mt-3" onClick={() => go('review')}>Как работает Smart Review →</Btn></section>
    {note && <section><H sub="Пример заметки преподавателя из Урока 1 (Minna no Nihongo, N5)">Живой пример урока</H><Card className="bg-amber-50"><p className="text-sm">{note.teacherNote}</p><Btn className="mt-3" onClick={() => go('learn.lesson.minna.N5.1')}>Открыть Урок 1 →</Btn></Card></section>}
    <section><H sub="Начните бесплатно, расширяйте по мере необходимости">Тарифы</H>
      <div className="grid gap-4 md:grid-cols-2"><Card><b>Бесплатно</b><p className="text-2xl font-bold">0 ₽</p><ul className="mt-2 list-disc pl-5 text-sm"><li>Быстрая практика и режим обучения</li><li>Уроки, словарь и грамматика с разбором</li><li>Smart Review до 20 карточек в день</li></ul><Btn className="mt-3" onClick={() => go('practice')}>Начать бесплатно</Btn></Card>
        <Card className="border-rose-300"><b>Katoba Premium ✦</b><p className="text-2xl font-bold">Доступ по статусу</p><ul className="mt-2 list-disc pl-5 text-sm"><li>Полные экзамены и реальный режим без ограничений</li><li>Подробный анализ слабых мест</li><li>Безлимитный Smart Review</li></ul><Btn className="mt-3" onClick={() => go('premium')}>Подробнее о Premium</Btn></Card></div></section>
    <section><H>Частые вопросы</H><div className="space-y-2">{FAQ.map(([q, a], i) => <div key={q} className="rounded-xl border bg-white"><button onClick={() => setFaq(faq === i ? null : i)} className="flex w-full justify-between px-4 py-3 text-left font-medium">{q}<span>{faq === i ? '−' : '+'}</span></button>{faq === i && <p className="px-4 pb-3 text-sm text-slate-600">{a}</p>}</div>)}</div></section>
    <Card className="text-center"><h2 className="text-xl font-bold">Начните первый урок — бесплатно</h2><p className="text-sm text-slate-500">Выберите уровень и любой учебник. Карта не нужна.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2"><Btn onClick={() => go('learn.lesson.minna.N5.1')}>Начать Урок 1</Btn><Btn kind="ghost" onClick={() => go('learn')}>Все курсы</Btn></div></Card>
  </div>;
}
