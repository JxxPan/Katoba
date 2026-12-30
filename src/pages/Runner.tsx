import { useEffect, useState } from 'react';
import { MODES, REAL_EXAM_READY_LEVELS, SECTIONS, Mode, Question } from '../data/catalog';
import { useContent } from '../contentStore';
import { iso, useApp } from '../store';
import { Btn, Card, Chip, EmptyState } from '../components/ui';
import QuestionCard from '../components/QuestionCard';

const mmss = (n: number) => `${String(Math.floor(Math.max(n, 0) / 60)).padStart(2, '0')}:${String(Math.max(n, 0) % 60).padStart(2, '0')}`;

export default function Runner({ mode }: { mode: Mode }) {
  const { levels: LEVELS, questions: QUESTIONS } = useContent();
  const { s, go, touch, patch } = useApp();
  const lv = LEVELS.find(l => l.id === s.level)!; const m = MODES.find(x => x.id === mode)!;
  const bank = QUESTIONS.filter(q => q.level === s.level); const hasQuestions = bank.length > 0;
  const qs: Question[] = bank;
  const [i, setI] = useState(0); const [pick, setPick] = useState<Record<number, number>>({}); const [sub, setSub] = useState<Record<number, boolean>>({});
  const [done, setDone] = useState(false); const [paused, setPaused] = useState(false);
  const [left, setLeft] = useState(lv.minutes * 60); const q = qs[i];

  function finish() {
    if (done) return; setDone(true); touch();
    const at = new Date().toISOString();
    const due = iso(new Date());
    const missed = qs.flatMap((x, k) => pick[k] === x.correct ? [] : [{
      id: `question-${x.id}`,
      kind: 'question' as const,
      title: x.prompt,
      front: x.prompt,
      back: `Правильный ответ: ${x.options[x.correct]}. ${x.why}${x.tip ? ` Совет: ${x.tip}` : ''}${x.whyNot.length ? ` Разбор вариантов: ${x.whyNot.map((reason, index) => `${index + 1}) ${reason}`).join(' ')}` : ''}`,
      due, step: 0, reps: 1, ok: 0, fail: 1, intervalDays: 0, easeFactor: 2.5, lapses: 1,
      introducedAt: at, lastReviewed: at, upd: at,
    }]);
    const existing = new Map(s.review.map(item => [item.id, item]));
    const review = missed.map(item => {
      const previous = existing.get(item.id);
      return previous ? {
        ...previous, due, step: 0, intervalDays: 0,
        reps: (previous.reps ?? 0) + 1,
        fail: (previous.fail ?? 0) + 1,
        lapses: (previous.lapses ?? previous.fail ?? 0) + 1,
        lastReviewed: at, upd: at,
      } : item;
    });
    const missedIds = new Set(missed.map(item => item.id));
    patch({
      attempts: [{ id: String(Date.now()), mode, level: s.level, score: qs.filter((x, k) => pick[k] === x.correct).length, total: qs.length, at }, ...s.attempts],
      mistakes: [...qs.flatMap((x, k) => (pick[k] === x.correct ? [] : [{ id: `${Date.now()}-${k}`, questionId: x.id, picked: pick[k] ?? null, correct: x.correct, at }])), ...s.mistakes],
      review: [...s.review.filter(item => !missedIds.has(item.id)), ...review],
    });
  }
  useEffect(() => { if (mode === 'quick' || done || paused || !hasQuestions) return; const t = setInterval(() => setLeft(l => l - 1), 1000); return () => clearInterval(t); }, [mode, done, paused, hasQuestions]);
  useEffect(() => { if (mode !== 'quick' && hasQuestions && left <= 0 && !done) finish(); }, [left, mode, hasQuestions, done]);

  if (mode === 'real' && !s.account?.premium) return <Card className="border-amber-300 bg-amber-50/50">
    <h2 className="text-xl font-bold">Реальный экзамен — возможность Premium</h2>
    <p className="mt-2 text-sm text-slate-600">Бесплатный профиль сохраняет доступ к быстрой практике и учебному режиму. Premium открывает симуляцию экзамена JLPT для уровней, где полный банк заданий готов.</p>
    <div className="mt-4 flex flex-wrap gap-2"><Btn onClick={() => go('premium')}>Открыть Premium ✦</Btn><Btn kind="ghost" onClick={() => go('practice.run.study')}>Продолжить в учебном режиме</Btn><Btn kind="ghost" onClick={() => go('practice')}>Назад к практике</Btn></div>
  </Card>;

  if (mode === 'real' && !REAL_EXAM_READY_LEVELS.includes(s.level)) return <Card>
    <h2 className="text-xl font-bold">Полноценный экзамен JLPT {s.level} пока не готов</h2>
    <div className="mt-3"><EmptyState title="Режим временно отключён" text="Для настоящей симуляции нужны полный набор заданий всех разделов, реальные аудиозаписи и отдельные таймеры с правилами перехода. Сейчас доступные вопросы можно решать в быстрой практике или режиме обучения." /></div>
    <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={() => go('practice')}>К выбору режимов</Btn><Btn kind="ghost" onClick={() => go('learn')}>К учебным материалам</Btn></div>
  </Card>;

  if (!hasQuestions) return <Card>
    <h2 className="text-xl font-bold">Практика JLPT {s.level} пока не готова</h2>
    <div className="mt-3"><EmptyState title="Банк заданий ещё не наполнен" text="Мы не показываем вымышленные вопросы и не запускаем пустой таймер. Когда для этого уровня появятся реальные задания, здесь откроется практика." /></div>
    <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={() => go('practice')}>К выбору режимов</Btn><Btn kind="ghost" onClick={() => go('learn')}>К учебным материалам</Btn></div>
  </Card>;

  if (done) {
    const by = lv.sections.map(sec => { const ix = qs.map((x, k) => k).filter(k => qs[k].section === sec); return { sec, ok: ix.filter(k => pick[k] === qs[k].correct).length, n: ix.length }; });
    const ok = qs.filter((x, k) => pick[k] === x.correct).length;
    return <Card><h2 className="text-xl font-bold">Результат · {m.ru} · {s.level}</h2>
      <div className="my-4 text-4xl font-bold text-rose-600">{ok} / {qs.length}</div>
      <div className="space-y-2">{by.map(b => <div key={b.sec} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{b.sec} — {SECTIONS[b.sec].ru}</span><b>{b.ok} / {b.n}</b></div>)}</div>
      <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={() => go('review.mistakes')}>Работа над ошибками</Btn><Btn kind="ghost" onClick={() => go('practice.results')}>Подробный итог</Btn><Btn kind="ghost" onClick={() => go('practice')}>К режимам</Btn></div>
      </Card>;
  }
  const view = `practice.run.${mode}`; const sec = q.section;
  return <div className="space-y-4">
    <Card className={mode === 'real' ? 'border-rose-400' : mode === 'study' ? 'border-sky-300' : ''}>
      <div className="flex flex-wrap items-center gap-2"><b>{m.ru}</b><span className="text-sm text-slate-500">JLPT {s.level}</span>
        {mode !== 'quick' && <span className={`ml-auto rounded-lg px-3 py-1 font-mono ${left < 300 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100'}`}>⏱ {mmss(left)}</span>}
        {mode === 'study' && <Btn kind="ghost" onClick={() => setPaused(p => !p)}>{paused ? '▶ Продолжить' : '⏸ Пауза'}</Btn>}</div>
      <div className="mt-3 flex flex-wrap gap-1">{m.conds.map(c => <span key={c} className="rounded bg-slate-100 px-2 py-0.5 text-xs">{c}</span>)}</div>
      {mode === 'real' && <div className="mt-4 border-t pt-3"><div className="flex flex-wrap gap-2">{lv.sections.map(x => <span key={x} className={`rounded-lg px-3 py-1 text-sm ${x === sec ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-400'}`}>{x} 🔒</span>)}</div>
        <div className="mt-3 rounded-lg border-2 border-slate-800 p-3 text-sm"><b>例 (れい) — пример</b><br />Здесь будет образец задания, как в бланке реального экзамена.</div></div>}
    </Card>
    {mode === 'study' && <div className="flex flex-wrap gap-2">{qs.map((x, k) => <button key={k} type="button" aria-current={k === i ? 'step' : undefined} aria-label={`Вопрос ${k + 1}${sub[k] ? ', ответ отправлен' : ''}`} onClick={() => setI(k)} className={`h-9 w-9 rounded-lg border text-sm ${k === i ? 'border-rose-600 bg-rose-600 text-white' : sub[k] ? 'bg-emerald-50' : 'bg-white'}`}}>{k + 1}{sub[k] ? '✓' : ''}</button>)}</div>}
    {mode === 'quick' && <div className="flex flex-wrap gap-2">{lv.sections.map(x => <Chip key={x} on={x === sec} onClick={() => setI(Math.max(0, qs.findIndex(y => y.section === x)))}>{x}</Chip>)}</div>}
    {sec === '聴解' && <Card><p className="text-sm font-semibold">Аудиоматериал ещё не подключён</p><p className="mt-1 text-sm text-slate-500">Для этого задания пока доступен только текст. Кнопка воспроизведения появится после подключения реальной аудиозаписи.</p></Card>}
    <QuestionCard q={q} n={i + 1} total={qs.length} picked={pick[i] ?? null} submitted={!!sub[i]} hideAnalysis={mode === 'real'}
      onPick={k => setPick(p => ({ ...p, [i]: k }))} onSubmit={() => { setSub(p => ({ ...p, [i]: true })); touch(); }} />
    <div className="flex flex-wrap gap-2">
      {mode !== 'real' && <Btn kind="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>← Назад</Btn>}
      <Btn kind="ghost" disabled={i === qs.length - 1} onClick={() => setI(i + 1)}>Далее →</Btn>
      <Btn className="ml-auto" onClick={finish}>{mode === 'real' ? 'Завершить экзамен' : 'Завершить и показать итог'}</Btn></div>
    
  </div>;
}
