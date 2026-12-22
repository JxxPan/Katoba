import { useMemo, useState } from 'react';
import { MODES } from '../data/catalog';
import { useApp } from '../store';
import { Btn, Card, H } from '../components/ui';

const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Дата неизвестна' : date.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function PracticeArchive() {
  const { s, go } = useApp();
  const [level, setLevel] = useState('all');
  const [mode, setMode] = useState('all');
  const attempts = useMemo(() => s.attempts.filter(a => (level === 'all' || a.level === level) && (mode === 'all' || a.mode === mode)), [s.attempts, level, mode]);
  const scored = attempts.filter(a => a.total > 0);
  const average = scored.length ? Math.round(scored.reduce((sum, a) => sum + a.score / a.total * 100, 0) / scored.length) : null;

  return <div className="space-y-5">
    <Card><H sub="История попыток, которые были завершены с сохранением результата. Данные берутся из вашего профиля Katoba.">Архив полных экзаменов и практики</H>
      <div className="flex flex-wrap gap-2">
        {['all', 'N5', 'N4', 'N3', 'N2', 'N1'].map(item => <button key={item} type="button" aria-pressed={level === item} onClick={() => setLevel(item)} className={`rounded-full border px-3 py-1 text-sm ${level === item ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white'}`}>{item === 'all' ? 'Все уровни' : item}</button>)}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">{['all', ...MODES.map(m => m.id)].map(item => <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)} className={`rounded-lg border px-3 py-1 text-sm ${mode === item ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white'}`}>{item === 'all' ? 'Все режимы' : MODES.find(m => m.id === item)?.ru}</button>)}</div>
    </Card>
    <div className="grid gap-3 sm:grid-cols-3">
      <Card><p className="text-sm text-slate-500">Попыток в выборке</p><p className="mt-1 text-2xl font-bold">{attempts.length}</p></Card>
      <Card><p className="text-sm text-slate-500">Средний результат</p><p className="mt-1 text-2xl font-bold">{average === null ? '—' : `${average}%`}</p></Card>
      <Card><p className="text-sm text-slate-500">Режим «Реальный экзамен»</p><p className="mt-1 text-2xl font-bold">{attempts.filter(a => a.mode === 'real').length}</p></Card>
    </div>
    {attempts.length ? <div className="space-y-3">{attempts.map(attempt => {
      const modeInfo = MODES.find(m => m.id === attempt.mode);
      const pct = attempt.total > 0 ? Math.round(attempt.score / attempt.total * 100) : 0;
      return <Card key={attempt.id}><div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-bold">{modeInfo?.ru ?? 'Практика'} · JLPT {attempt.level}</h2><p className="mt-1 text-xs text-slate-500">{dateLabel(attempt.at)}</p></div>
        <div className="text-right"><p className="text-xl font-bold">{attempt.score}/{attempt.total}</p><p className="text-xs text-slate-500">{pct}% правильных</p></div>
      </div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-rose-600" style={{ width: `${pct}%` }} /></div>
      </Card>;
    })}</div> : <Card><p className="font-semibold">В этой выборке пока нет сохранённых результатов.</p><p className="mt-1 text-sm text-slate-600">Завершите практику на уровне JLPT, чтобы запись появилась здесь. Пустой или демонстрационный банк вопросов не сохраняет попытки.</p><Btn className="mt-4" onClick={() => go('practice')}>Перейти к практике</Btn></Card>}
    <Btn kind="ghost" onClick={() => go('practice')}>← К режимам практики</Btn>
  </div>;
}
