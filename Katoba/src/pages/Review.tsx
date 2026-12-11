import { useState } from 'react';
import { LOOP, ReviewItem } from '../data/catalog';
import { iso, useApp } from '../store';
import { Btn, Card, Chip, EmptyState, H } from '../components/ui';

const KINDS: { id: ReviewItem['kind']; ru: string }[] = [{ id: 'word', ru: 'Слова' }, { id: 'kanji', ru: 'Кандзи' }, { id: 'grammar', ru: 'Грамматика' }];
const STEPS = [1, 3, 7, 14, 30, 60];
const plus = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return iso(x); };

export default function Review({ sub }: { sub?: string }) {
  const { s, patch, go } = useApp(); const [k, setK] = useState<ReviewItem['kind']>('word'); const [shown, setShown] = useState(false);
  const mist = sub === 'mistakes'; const today = iso(new Date()); const dueAll = s.review.filter(r => r.due <= today).length;
  const items = s.review.filter(r => r.kind === k); const next = items.find(r => r.due <= today);
  const gap = next ? STEPS[Math.min(next.step ?? 0, STEPS.length - 1)] : 1;
  const rate = (ok: boolean) => {
    if (!next) return;
    patch({ review: s.review.map(r => (r.id === next.id ? { ...r, step: ok ? (r.step ?? 0) + 1 : 0, due: plus(ok ? gap : 1) } : r)), reviewed: { ...s.reviewed, [today]: (s.reviewed[today] ?? 0) + 1 } });
    setShown(false);
  };
  return <div className="space-y-6">
    <Card><H sub="Каждый вопрос питает следующее занятие">Цикл обучения</H>
      <div className="flex flex-wrap items-center gap-2">{LOOP.map((x, i) => <span key={x} className="flex items-center gap-2"><span className="rounded-lg bg-rose-50 px-3 py-1 text-sm font-medium text-rose-700">{i + 1}. {x}</span>{i < LOOP.length - 1 && <span>→</span>}</span>)}</div></Card>
    <div className="flex gap-2"><Chip on={!mist} onClick={() => go('review')}>Список изучения</Chip><Chip on={mist} onClick={() => go('review.mistakes')}>Работа над ошибками</Chip></div>
    {!mist ? <Card><H sub={`В списке: ${s.review.length} · к повторению сегодня: ${dueAll}`}>Интервальное повторение</H>
      <p className="mb-3 text-xs text-slate-500">Карточка возвращается через 1, 3, 7, 14, 30 и 60 дней. Если забыли, она вернётся уже завтра.</p>
      <div className="mb-4 flex gap-2">{KINDS.map(x => <Chip key={x.id} on={k === x.id} onClick={() => { setK(x.id); setShown(false); }}>{x.ru} · {s.review.filter(r => r.kind === x.id).length}</Chip>)}</div>
      {items.length === 0 ? <EmptyState title="Список пуст" text="Нажмите «Изучить урок» в конце урока, и все слова, иероглифы и грамматика попадут сюда." action={<Btn onClick={() => go('learn')}>К урокам</Btn>} />
        : next ? <div className="rounded-xl border p-6 text-center"><div className="text-3xl">{next.front ?? next.title}</div>
          {shown ? <><p className="mt-3 text-sm text-slate-700">{next.back ?? next.title}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2"><Btn kind="ghost" onClick={() => rate(false)}>Забыл — завтра</Btn><Btn onClick={() => rate(true)}>Помню — через {gap} дн.</Btn></div></>
            : <Btn className="mt-4" onClick={() => setShown(true)}>Показать ответ</Btn>}</div>
          : <EmptyState title="На сегодня всё" text="Следующие карточки вернутся по расписанию." />}</Card>
    : <Card><H sub="Неверные и пропущенные вопросы">Работа над ошибками</H>
      {s.mistakes.length === 0 ? <EmptyState title="Ошибок пока нет" text="Пройдите тест — неверные ответы сохранятся здесь." action={<Btn onClick={() => go('practice')}>К практике</Btn>} />
        : <ul className="space-y-2">{s.mistakes.map(m => <li key={m.id} className="flex justify-between rounded-lg border p-3 text-sm"><span>Вопрос {m.questionId} · ваш ответ: {m.picked == null ? 'пропущен' : m.picked + 1}</span><span className="text-slate-400">{m.at.slice(0, 10)}</span></li>)}</ul>}
      {s.mistakes.length > 0 && <div className="mt-4 flex gap-2"><Btn onClick={() => go('practice.run.study')}>Решить снова</Btn><Btn kind="ghost" onClick={() => patch({ mistakes: [] })}>Очистить список</Btn></div>}</Card>}
  </div>;
}
