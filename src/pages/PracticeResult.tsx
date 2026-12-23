import { useMemo } from 'react';
import { MODES, SECTIONS } from '../data/catalog';
import { useContent } from '../contentStore';
import { useApp } from '../store';
import { Btn, Card, H } from '../components/ui';

const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Дата неизвестна' : date.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function PracticeResult() {
  const { s, go } = useApp();
  const { questions } = useContent();
  const latest = useMemo(
    () => [...s.attempts].sort((a, b) => b.at.localeCompare(a.at))[0] ?? null,
    [s.attempts],
  );
  const mistakes = useMemo(
    () => latest ? s.mistakes.filter(item => item.at === latest.at) : [],
    [s.mistakes, latest],
  );
  const pct = latest && latest.total > 0 ? Math.round(latest.score / latest.total * 100) : 0;
  const mode = latest ? MODES.find(item => item.id === latest.mode) : undefined;
  const grouped = useMemo(() => {
    const counts = new Map<string, number>();
    mistakes.forEach(item => {
      const question = questions.find(q => q.id === item.questionId);
      const section = question?.section ?? 'unknown';
      counts.set(section, (counts.get(section) ?? 0) + 1);
    });
    return [...counts.entries()];
  }, [mistakes, questions]);

  if (!latest) {
    return <Card>
      <H sub="Подробный разбор появится после завершённой попытки с сохранённым результатом.">Результат пока не найден</H>
      <p className="text-sm text-slate-600">Демонстрационные задания и пустой банк вопросов не создают запись в истории.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn onClick={() => go('practice')}>К практике</Btn>
        <Btn kind="ghost" onClick={() => go('practice.archive')}>Архив попыток</Btn>
      </div>
    </Card>;
  }

  return <div className="space-y-4">
    <Card>
      <H sub={dateLabel(latest.at)}>{mode?.ru ?? 'Практика'} · JLPT {latest.level}</H>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-4xl font-bold text-rose-600">{latest.score} / {latest.total}</p><p className="mt-1 text-sm text-slate-500">{pct}% правильных ответов</p></div>
        <div className="text-right text-sm text-slate-500">Ошибок: {mistakes.length}</div>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-rose-600" style={{ width: pct + '%' }} /></div>
      {grouped.length > 0 && <div className="mt-4 space-y-2">
        <h3 className="font-semibold">Ошибки по разделам</h3>
        {grouped.map(([section, count]) => <div key={section} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{SECTIONS[section]?.ru ?? section}</span><b>{count}</b></div>)}
      </div>}
    </Card>

    <Card>
      <H sub="Сохранённые неверные ответы этой попытки">Разбор ошибок</H>
      {mistakes.length === 0 ? <p className="text-sm text-slate-600">В этой попытке нет сохранённых ошибок.</p> : <div className="space-y-4">
        {mistakes.map((item, index) => {
          const question = questions.find(q => q.id === item.questionId);
          const picked = item.picked === null ? null : question?.options[item.picked];
          const correctIndex = item.correct ?? question?.correct;
          const correct = typeof correctIndex === 'number' ? question?.options[correctIndex] : undefined;
          return <article key={item.id} className="border-b pb-4 last:border-0 last:pb-0">
            <p className="text-xs font-semibold text-slate-500">Ошибка {index + 1}{question ? ' · ' + (SECTIONS[question.section]?.ru ?? question.section) : ''}</p>
            <h3 className="mt-1 font-semibold">{question?.prompt ?? 'Вопрос больше не найден в текущем банке заданий.'}</h3>
            {question && <div className="mt-2 space-y-1 text-sm">
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">Ваш ответ: {picked ?? 'Не выбран'}</p>
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Правильный ответ: {correct ?? 'Не удалось восстановить'}</p>
              {question.why && <p className="pt-1 text-slate-600">{question.why}</p>}{s.account?.premium && <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-xs font-bold text-amber-800">Premium · Расширенное объяснение</p>{question.tip && <p className="mt-1 text-sm text-amber-900">Совет: {question.tip}</p>}{question.whyNot?.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{question.whyNot.map((reason, reasonIndex) => <li key={reasonIndex}>{reason}</li>)}</ul>}</div>}{!s.account?.premium && (question.tip || question.whyNot?.length > 0) && <p className="mt-2 text-xs text-slate-500">Подробный разбор вариантов и дополнительные советы доступны в Premium.</p>}
              {question.tip && <p className="text-slate-500">Совет: {question.tip}</p>}
            </div>}
          </article>;
        })}
      </div>}
      <p className="mt-3 text-xs text-slate-500">Показываются только ошибки, сохранённые для последней попытки. Полный снимок всех выбранных ответов в старых попытках не сохранялся.</p>
    </Card>
    <div className="flex flex-wrap gap-2">
      <Btn onClick={() => go('practice.archive')}>Архив попыток</Btn>
      <Btn kind="ghost" onClick={() => go('review.mistakes')}>Работа над ошибками</Btn>
      <Btn kind="ghost" onClick={() => go('practice')}>К практике</Btn>
    </div>
  </div>;
}
