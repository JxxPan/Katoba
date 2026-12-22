import { useMemo, useState } from 'react';
import { LOOP, ReviewItem } from '../data/catalog';
import { iso, useApp } from '../store';
import { useContent } from '../contentStore';
import { Btn, Card, Chip, EmptyState, H } from '../components/ui';

const KINDS: { id: ReviewItem['kind']; ru: string }[] = [{ id: 'word', ru: 'Слова' }, { id: 'kanji', ru: 'Кандзи' }, { id: 'grammar', ru: 'Грамматика' }, { id: 'question', ru: 'Ошибки тестов' }];
type Grade = 'again' | 'hard' | 'good' | 'easy';
const plusDays = (days: number) => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + days); return iso(x); };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function schedule(item: ReviewItem, grade: Grade) {
  const oldInterval = Math.max(0, item.intervalDays ?? [1, 3, 7, 14, 30, 60][clamp(item.step ?? 0, 0, 5)]);
  const oldEase = clamp(item.easeFactor ?? 2.5, 1.3, 3.5);
  const reps = (item.reps ?? 0) + 1;
  let intervalDays: number;
  let easeFactor = oldEase;
  let step = item.step ?? 0;
  let lapse = false;

  if (grade === 'again') {
    intervalDays = 1;
    easeFactor = clamp(oldEase - 0.2, 1.3, 3.5);
    step = 0;
    lapse = true;
  } else if (grade === 'hard') {
    intervalDays = Math.max(1, Math.round((oldInterval || 1) * 1.2));
    easeFactor = clamp(oldEase - 0.15, 1.3, 3.5);
    step = Math.max(0, step);
  } else if (grade === 'good') {
    intervalDays = oldInterval === 0 ? 1 : Math.max(1, Math.round(oldInterval * oldEase));
    step += 1;
  } else {
    intervalDays = oldInterval === 0 ? 3 : Math.max(2, Math.round(oldInterval * oldEase * 1.3));
    easeFactor = clamp(oldEase + 0.15, 1.3, 3.5);
    step += 1;
  }

  return {
    ...item,
    due: plusDays(intervalDays),
    intervalDays,
    easeFactor: Math.round(easeFactor * 100) / 100,
    step,
    reps,
    ok: (item.ok ?? 0) + (grade === 'again' ? 0 : 1),
    fail: (item.fail ?? 0) + (grade === 'again' ? 1 : 0),
    lapses: (item.lapses ?? item.fail ?? 0) + (lapse ? 1 : 0),
    lastReviewed: new Date().toISOString(),
    upd: new Date().toISOString(),
  };
}

export default function Review({ sub }: { sub?: string }) {
  const { questions: QUESTIONS } = useContent();
  const { s, patch, go } = useApp();
  const [k, setK] = useState<ReviewItem['kind']>('word');
  const [shown, setShown] = useState(false);
  const mist = sub === 'mistakes';
  const today = iso(new Date());
  const dueAll = s.review.filter(r => r.due <= today).length;
  const items = useMemo(() => s.review.filter(r => r.kind === k).sort((a, b) => a.due.localeCompare(b.due)), [s.review, k]);
  const next = items.find(r => r.due <= today);
  const activity = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
    const key = iso(d);
    return { key, label: d.toLocaleDateString('ru-RU', { weekday: 'short' }), count: s.reviewed[key] ?? 0 };
  }), [s.reviewed]);
  const weekTotal = activity.reduce((sum, day) => sum + day.count, 0);
  const reviewedTotal = s.review.reduce((sum, item) => sum + (item.reps ?? 0), 0);
  const successTotal = s.review.reduce((sum, item) => sum + (item.ok ?? 0), 0);
  const successRate = reviewedTotal ? Math.round(successTotal / reviewedTotal * 100) : 0;

  const rate = (grade: Grade) => {
    if (!next) return;
    const updated = schedule(next, grade);
    patch({
      review: s.review.map(item => item.id === next.id ? updated : item),
      reviewed: { ...s.reviewed, [today]: (s.reviewed[today] ?? 0) + 1 },
    });
    setShown(false);
  };

  return <div className="space-y-6">
    <Card><H sub="Каждый вопрос питает следующее занятие">Цикл обучения</H>
      <div className="flex flex-wrap items-center gap-2">{LOOP.map((x, i) => <span key={x} className="flex items-center gap-2"><span className="rounded-lg bg-rose-50 px-3 py-1 text-sm font-medium text-rose-700">{i + 1}. {x}</span>{i < LOOP.length - 1 && <span>→</span>}</span>)}</div></Card>
    <div className="flex gap-2"><Chip on={!mist} onClick={() => go('review')}>Интервальное повторение</Chip><Chip on={mist} onClick={() => go('review.mistakes')}>Работа над ошибками</Chip></div>

    {!mist ? <>
      <Card><H sub={`В коллекции: ${s.review.length} · к повторению сегодня: ${dueAll}`}>Умное повторение</H>
        <p className="mb-3 text-xs text-slate-500">Интервалы адаптируются к ответу: «Забыл», «Трудно», «Помню» и «Легко». Уверенные ответы увеличивают интервал, а ошибки возвращают карточку на ближайшее повторение.</p>
        <div className="mb-4 flex flex-wrap gap-2">{KINDS.map(x => <Chip key={x.id} on={k === x.id} onClick={() => { setK(x.id); setShown(false); }}>{x.ru} · {s.review.filter(r => r.kind === x.id).length}</Chip>)}</div>
        {items.length === 0 ? <EmptyState title="Список пуст" text="Слова, кандзи и грамматика добавляются из уроков. Неверные ответы из тестов автоматически попадают во вкладку «Ошибки тестов»." action={<Btn onClick={() => go('learn')}>К урокам</Btn>} />
          : next && !s.account?.premium && (s.reviewed[today] ?? 0) >= 20 ? <EmptyState title="Дневной лимит достигнут" text="В бесплатном доступе можно повторить 20 карточек в день. Katoba Premium открывает неограниченное интервальное повторение." action={<Btn onClick={() => go('premium')}>Открыть Premium ✦</Btn>} />
        : next ? <div className="rounded-xl border p-5 text-center sm:p-6">
            <div className="mb-2 text-xs text-slate-500">КАРТОЧКА · {KINDS.find(x => x.id === next.kind)?.ru.toUpperCase()}</div>
            <div className="text-3xl font-semibold leading-relaxed">{next.front ?? next.title}</div>
            {shown ? <>
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-left"><p className="text-sm font-semibold text-slate-500">ОТВЕТ</p><p className="mt-1 text-base">{next.back ?? next.title}</p></div>
              <p className="mt-3 text-xs text-slate-400">Повторений: {next.reps ?? 0} · успешно: {next.ok ?? 0} · ошибок: {next.fail ?? 0} · интервал: {next.intervalDays ?? 0} дн.</p>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Btn kind="ghost" className="border border-rose-200 text-rose-700" onClick={() => rate('again')}>Забыл · 1 дн.</Btn>
                <Btn kind="ghost" className="border border-amber-200 text-amber-700" onClick={() => rate('hard')}>Трудно</Btn>
                <Btn className="bg-emerald-600 hover:bg-emerald-700" onClick={() => rate('good')}>Помню</Btn>
                <Btn className="bg-sky-600 hover:bg-sky-700" onClick={() => rate('easy')}>Легко</Btn>
              </div>
            </> : <Btn className="mt-4" onClick={() => setShown(true)}>Показать ответ</Btn>}
          </div>
          : <EmptyState title="На сегодня всё" text="Все карточки этого типа повторены. Следующие вернутся по адаптивному расписанию." />}
      </Card>

      <Card><H sub="Сохраняется в вашем профиле и синхронизируется вместе с прогрессом">История повторений</H>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">За 7 дней</div><div className="text-2xl font-bold">{weekTotal}</div><div className="text-xs text-slate-500">ответов</div></div>
          <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Всего повторений</div><div className="text-2xl font-bold">{reviewedTotal}</div><div className="text-xs text-slate-500">по карточкам</div></div>
          <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Успешность</div><div className="text-2xl font-bold">{successRate}%</div><div className="text-xs text-slate-500">ответов не «Забыл»</div></div>
        </div>
        <div className="mt-4 flex h-28 items-end justify-between gap-2" aria-label="Активность повторения за последние семь дней">
          {activity.map(day => <div key={day.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px] text-slate-500">{day.count}</span>
            <div className="w-full max-w-8 rounded-t-md bg-rose-500" style={{ height: `${Math.max(day.count ? 8 : 3, day.count / Math.max(1, ...activity.map(x => x.count)) * 72)}px` }} />
            <span className="text-[10px] text-slate-500">{day.label}</span>
          </div>)}
        </div>
      </Card>
    </> : <Card><H sub="Неверные и пропущенные вопросы">Работа над ошибками</H>
      {s.mistakes.length === 0 ? <EmptyState title="Ошибок пока нет" text="Пройдите тест — неверные ответы сохранятся здесь." action={<Btn onClick={() => go('practice')}>К практике</Btn>} />
        : <ul className="space-y-2">{s.mistakes.map(m => <li key={m.id} className="rounded-lg border p-3 text-sm">{(() => { const q = QUESTIONS.find(x => x.id === m.questionId); const right = m.correct ?? q?.correct; return <><div className="flex justify-between gap-2"><b>{q ? q.prompt : `Вопрос ${m.questionId}`}</b><span className="shrink-0 text-slate-400">{m.at.slice(0, 10)}</span></div>
          <div className="mt-1 text-slate-600">Ваш ответ: {m.picked == null ? 'пропущен' : q ? `${m.picked + 1}) ${q.options[m.picked]}` : m.picked + 1} · верный: {right == null ? '—' : q ? `${right + 1}) ${q.options[right]}` : right + 1}</div></>; })()}</li>)}</ul>}
      {s.mistakes.length > 0 && <div className="mt-4 flex gap-2"><Btn onClick={() => go('practice.run.study')}>Решить снова</Btn><Btn kind="ghost" onClick={() => patch({ mistakes: [] })}>Очистить список</Btn></div>}</Card>}
  </div>;
}
