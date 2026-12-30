import { MODES, REAL_EXAM_READY_LEVELS, SECTIONS } from '../data/catalog';
import { useContent } from '../contentStore';
import { useApp } from '../store';
import { Btn, Card, Chip, H } from '../components/ui';
import AdSlot from '../components/AdSlot';

export default function Practice() {
  const { levels: LEVELS } = useContent();
  const { s, patch, go } = useApp(); const lv = LEVELS.find(l => l.id === s.level)!;
  const realExamReady = REAL_EXAM_READY_LEVELS.includes(s.level);
  return <div className="space-y-6">
    <Card><H sub={`${lv.ru} · ${lv.minutes} мин · проходной балл ${lv.pass}/180`}>Практика JLPT {s.level}</H>
      <div className="flex flex-wrap gap-2">{LEVELS.map(l => <Chip key={l.id} on={l.id === s.level} onClick={() => patch({ level: l.id })}>{l.id}</Chip>)}</div>
      <div className="mt-4 flex flex-wrap gap-2">{lv.sections.map(x => <span key={x} className="rounded-lg bg-slate-100 px-3 py-1 text-xs">{x} ({SECTIONS[x].read}) — {SECTIONS[x].ru}</span>)}</div></Card>
    <div className="grid gap-4 md:grid-cols-3">{MODES.map(m => <Card key={m.id} className={m.id === 'real' ? 'border-rose-400 bg-rose-50' : m.id === 'study' ? 'border-sky-300 bg-sky-50' : ''}>
      <span className="text-xs font-semibold text-slate-500">{m.tag}</span><h3 className="text-lg font-bold">{m.ru}</h3><div className="text-xs text-slate-500">{m.jp}</div>
      <p className="mt-2 text-sm">{m.desc}</p>{m.id === 'real' && !realExamReady && <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">Полноценный экзамен пока недоступен для JLPT {s.level}.</p>}<div className="mt-3 flex flex-wrap gap-1">{m.conds.map(c => <span key={c} className="rounded bg-white px-2 py-0.5 text-xs shadow-sm">{c}</span>)}</div>
      <Btn className="mt-4 w-full" disabled={m.id === 'real' && !realExamReady} onClick={() => go(`practice.run.${m.id}`)}>{m.id === 'real' && !realExamReady ? 'Полный формат готовится' : `Начать · ${m.ru}`}</Btn></Card>)}</div>
    <AdSlot slot="practice-footer" premium={s.account?.premium === true} />
    <div className="flex flex-wrap gap-2"><Btn kind="ghost" onClick={() => go('practice.compare')}>Сравнить режимы</Btn><Btn kind="ghost" onClick={() => go('practice.archive')}>Архив полных экзаменов</Btn><Btn kind="ghost" onClick={() => go('practice.sprint')}>План спринта</Btn></div>
  </div>;
}
