import { PREP_TABS } from '../data/prep';
import { useApp } from '../store';
import { useContent } from '../contentStore';
import { Btn, Card, Chip, Drop, EmptyState, H } from '../components/ui';

export default function Prep({ skill }: { skill?: string }) {
  const { levels, prep } = useContent(); const { s, patch, go } = useApp(); const tab = PREP_TABS.some(t => t[0] === skill) ? (skill as string) : 'grammar';
  const name = PREP_TABS.find(t => t[0] === tab)![1]; const groups = prep[tab]?.[s.level] ?? [];
  const total = groups.reduce((a, x) => a + (x.count ?? 0), 0); const have = groups.reduce((a, x) => a + x.items.length, 0);
  return <div className="space-y-4">
    <Card><H sub="Базовый минимум: что нужно знать для сдачи выбранного уровня">Подготовка к JLPT {s.level}</H>
      <div className="flex flex-wrap gap-2">{levels.map(l => <Chip key={l.id} on={l.id === s.level} onClick={() => patch({ level: l.id })}>{l.id}</Chip>)}</div>
      <div className="mt-3 flex flex-wrap gap-2">{PREP_TABS.map(([id, ru]) => <Chip key={id} on={id === tab} onClick={() => go(`prep.${id}`)}>{ru}</Chip>)}</div></Card>
    {groups.length > 0 ? <>
      <p className="text-sm text-slate-500">Групп: {groups.length} · элементов по плану: {total} · добавлено: {have}</p>
      {groups.map(g => <Drop key={g.id} t={`${g.ru} (${g.count})`}>{g.items.length ? <ul className="divide-y">{g.items.map(i => <li key={i.p} className="flex gap-3 py-2 text-sm"><b className="w-44 shrink-0 text-base">{i.p}</b><span className="text-slate-600">{i.ru}</span></li>)}</ul>
        : <p className="text-sm text-slate-500">Список этой группы будет добавлен.</p>}</Drop>)}</>
      : <EmptyState title={`${name} · JLPT ${s.level}: список пока не добавлен`} text="Материалы этого раздела добавляются по уровням." />}
    <div className="flex flex-wrap gap-2"><Btn onClick={() => go('practice')}>Пробный тест {s.level}</Btn><Btn kind="ghost" onClick={() => go('learn')}>К курсам</Btn></div>
  </div>;
}
