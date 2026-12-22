import { useEffect, useState } from 'react';
import { MODES, SECTIONS, Mode, Question } from '../data/catalog';
import { useContent } from '../contentStore';
import { useApp } from '../store';
import { Btn, Card, Chip } from '../components/ui';
import QuestionCard from '../components/QuestionCard';

const mmss = (n: number) => `${String(Math.floor(Math.max(n, 0) / 60)).padStart(2, '0')}:${String(Math.max(n, 0) % 60).padStart(2, '0')}`;

export default function Runner({ mode }: { mode: Mode }) {
  const { levels: LEVELS, questions: QUESTIONS } = useContent();
  const { s, go, touch, patch } = useApp();
  const lv = LEVELS.find(l => l.id === s.level)!; const m = MODES.find(x => x.id === mode)!;
  const bank = QUESTIONS.filter(q => q.level === s.level); const ph = bank.length === 0;
  const qs: Question[] = ph ? Array.from({ length: 5 }, (_, i) => ({
    id: `ph${i}`, level: s.level, section: lv.sections[i % lv.sections.length], prompt: 'Здесь появится текст вопроса после наполнения банка.',
    options: ['Вариант 1', 'Вариант 2', 'Вариант 3', 'Вариант 4'], correct: 0, why: 'Здесь будет объяснение, почему этот вариант верен.',
    whyNot: ['', 'Здесь будет причина, почему вариант 2 не подходит.', 'Здесь будет причина, почему вариант 3 не подходит.', 'Здесь будет причина, почему вариант 4 не подходит.'], tip: 'Здесь будет совет преподавателя.',
  })) : bank;
  const [i, setI] = useState(0); const [pick, setPick] = useState<Record<number, number>>({}); const [sub, setSub] = useState<Record<number, boolean>>({});
  const [plays, setPlays] = useState<Record<number, number>>({}); const [done, setDone] = useState(false); const [paused, setPaused] = useState(false);
  const [left, setLeft] = useState(lv.minutes * 60); const q = qs[i];

  function finish() {
    if (done) return; setDone(true); touch();
    if (ph) return; const at = new Date().toISOString();
    patch({
      attempts: [{ id: String(Date.now()), mode, level: s.level, score: qs.filter((x, k) => pick[k] === x.correct).length, total: qs.length, at }, ...s.attempts],
      mistakes: [...qs.flatMap((x, k) => (pick[k] === x.correct ? [] : [{ id: `${Date.now()}-${k}`, questionId: x.id, picked: pick[k] ?? null, correct: x.correct, at }])), ...s.mistakes],
    });
  }
  useEffect(() => { if (mode === 'quick' || done || paused) return; const t = setInterval(() => setLeft(l => l - 1), 1000); return () => clearInterval(t); }, [mode, done, paused]);
  useEffect(() => { if (mode !== 'quick' && left <= 0 && !done) finish(); }, [left]);

  if (done) {
    const by = lv.sections.map(sec => { const ix = qs.map((x, k) => k).filter(k => qs[k].section === sec); return { sec, ok: ix.filter(k => pick[k] === qs[k].correct).length, n: ix.length }; });
    const ok = qs.filter((x, k) => pick[k] === x.correct).length;
    return <Card><h2 className="text-xl font-bold">Результат · {m.ru} · {s.level}</h2>
      <div className="my-4 text-4xl font-bold text-rose-600">{ok} / {qs.length}</div>
      <div className="space-y-2">{by.map(b => <div key={b.sec} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{b.sec} — {SECTIONS[b.sec].ru}</span><b>{b.ok} / {b.n}</b></div>)}</div>
      {ph && <p className="mt-3 text-sm text-slate-500">Тренировочный каркас: банк вопросов пуст, результат не сохраняется.</p>}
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
    {mode === 'study' && <div className="flex flex-wrap gap-2">{qs.map((x, k) => <button key={k} onClick={() => setI(k)} className={`h-9 w-9 rounded-lg border text-sm ${k === i ? 'border-rose-600 bg-rose-600 text-white' : sub[k] ? 'bg-emerald-50' : 'bg-white'}`}>{k + 1}</button>)}</div>}
    {mode === 'quick' && <div className="flex flex-wrap gap-2">{lv.sections.map(x => <Chip key={x} on={x === sec} onClick={() => setI(Math.max(0, qs.findIndex(y => y.section === x)))}>{x}</Chip>)}</div>}
    {sec === '聴解' && <Card className="flex items-center gap-3"><Btn disabled={mode === 'real' && (plays[i] ?? 0) >= 1 || paused} onClick={() => setPlays(p => ({ ...p, [i]: (p[i] ?? 0) + 1 }))}>▶ Аудио (聴解)</Btn>
      <span className="text-sm text-slate-500">{mode === 'real' ? `Прослушано: ${plays[i] ?? 0} из 1` : `Прослушано раз: ${plays[i] ?? 0} · повтор без ограничений`}</span></Card>}
    <QuestionCard q={q} n={i + 1} total={qs.length} picked={pick[i] ?? null} submitted={!!sub[i]} hideAnalysis={mode === 'real'}
      onPick={k => setPick(p => ({ ...p, [i]: k }))} onSubmit={() => { setSub(p => ({ ...p, [i]: true })); touch(); }} />
    <div className="flex flex-wrap gap-2">
      {mode !== 'real' && <Btn kind="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>← Назад</Btn>}
      <Btn kind="ghost" disabled={i === qs.length - 1} onClick={() => setI(i + 1)}>Далее →</Btn>
      <Btn className="ml-auto" onClick={finish}>{mode === 'real' ? 'Завершить экзамен' : 'Завершить и показать итог'}</Btn></div>
    
  </div>;
}
