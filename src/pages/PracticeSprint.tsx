import { useApp } from '../store';
import { useContent } from '../contentStore';
import { Btn, Card, H } from '../components/ui';

const days = [
  { title: 'Понедельник', focus: 'Лексика и кандзи', action: 'prep.vocab' },
  { title: 'Вторник', focus: 'Грамматика', action: 'prep.grammar' },
  { title: 'Среда', focus: 'Чтение', action: 'prep.reading' },
  { title: 'Четверг', focus: 'Аудирование', action: 'prep.listening' },
  { title: 'Пятница', focus: 'Смешанная практика', action: 'practice.run.study' },
  { title: 'Суббота', focus: 'Пробный экзамен', action: 'practice.run.real' },
  { title: 'Воскресенье', focus: 'Разбор ошибок и Smart Review', action: 'review.mistakes' },
];

export default function PracticeSprint() {
  const { s, go } = useApp();
  const { levels } = useContent();
  const level = levels.find(item => item.id === s.level) ?? levels[0];
  const start = new Date();
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  const dateFor = (index: number) => {
    const date = new Date(start); date.setDate(start.getDate() + index);
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  };

  return <div className="space-y-5">
    <Card><H sub="Недельный план подготовки под выбранный уровень. План — ориентир: отмечайте прогресс в уроках и повторении Katoba.">План спринта · JLPT {level.id}</H>
      <p className="text-sm text-slate-600">Неделя: {dateFor(0)} — {dateFor(6)} · рекомендуемый темп: 25–45 минут в день.</p>
      <div className="mt-3 flex flex-wrap gap-2">{levels.map(item => <button key={item.id} type="button" aria-pressed={item.id === s.level} onClick={() => goWithLevel(item.id)} className={`rounded-full border px-3 py-1 text-sm ${item.id === s.level ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white'}`}>{item.id}</button>)}</div>
    </Card>
    <div className="space-y-3">{days.map((day, index) => <Card key={day.title}><div className="flex flex-wrap items-center gap-3">
      <div className="min-w-[7rem]"><p className="text-xs font-semibold text-slate-500">{day.title}</p><p className="text-sm font-bold">{dateFor(index)}</p></div>
      <div className="min-w-0 flex-1"><h2 className="font-bold">{day.focus}</h2><p className="mt-1 text-xs text-slate-500">{index === 5 ? `Ориентир по длительности: ${level.minutes} минут` : index === 6 ? 'Повторите карточки и разберите неверные ответы' : 'Короткий тематический блок + закрепление'}</p></div>
      <Btn kind="ghost" onClick={() => go(day.action)}>Начать</Btn>
    </div></Card>)}</div>
    <Card><h2 className="font-bold">Как оценить завершение спринта</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600"><li>Выполнены занятия по пяти тематическим дням.</li><li>Проведена хотя бы одна пробная попытка.</li><li>Ошибки просмотрены, просроченные карточки Smart Review повторены.</li></ul></Card>
    <Btn kind="ghost" onClick={() => go('practice')}>← К практике</Btn>
  </div>;

  function goWithLevel(id: typeof level.id) {
    // Update selected JLPT level in shared profile state, preserving the existing progress.
    const { patch } = useApp();
    patch({ level: id });
  }
}
