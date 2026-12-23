import { MODES, SECTIONS } from '../data/catalog';
import { useContent } from '../contentStore';
import { useApp } from '../store';
import { Btn, Card, H } from '../components/ui';

const details: Record<string, { heading: string; points: string[]; bestFor: string }> = {
  quick: {
    heading: 'Короткая тренировка без давления',
    points: ['Нет таймера', 'Аудио можно повторять', 'Результат и разбор сразу после ответа'],
    bestFor: 'Закрепить тему, повторить знакомые задания или начать заниматься на короткое время.',
  },
  study: {
    heading: 'Учебный режим с управлением',
    points: ['Таймер можно поставить на паузу', 'Можно свободно переходить между вопросами', 'Разбор доступен после отправки ответов'],
    bestFor: 'Осваивать формат JLPT, разбирать ошибки и привыкать к структуре экзамена.',
  },
  real: {
    heading: 'Пробный экзамен в условиях JLPT',
    points: ['Таймер без паузы', 'Аудио доступно один раз', 'Время завершения ограничено'],
    bestFor: 'Проверить готовность и потренировать дисциплину экзамена. Выбирайте уровень, который уже изучили.',
  },
};

export default function PracticeCompare() {
  const { levels } = useContent();
  const { s, patch, go } = useApp();
  const level = levels.find(item => item.id === s.level) ?? levels[0];

  return <div className="space-y-5">
    <Card>
      <H sub="Выберите формат под текущую цель. Сравнение описывает режимы, а не гарантирует, что все экзаменационные функции доступны для каждого уровня.">Сравнение режимов практики</H>
      <div className="flex flex-wrap gap-2" aria-label="Уровень JLPT">
        {levels.map(item => <button key={item.id} type="button" aria-pressed={item.id === s.level} onClick={() => patch({ level: item.id })} className={`rounded-full border px-3 py-1 text-sm ${item.id === s.level ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white hover:bg-slate-50'}`}>{item.id}</button>)}
      </div>
      <p className="mt-3 text-sm text-slate-600">JLPT {level.id} · ориентировочная продолжительность {level.minutes} минут · проходной ориентир {level.pass}/180.</p>
      <div className="mt-3 flex flex-wrap gap-2">{level.sections.map(section => <span key={section} className="rounded-lg bg-slate-100 px-3 py-1 text-xs">{SECTIONS[section]?.ru ?? section}</span>)}</div>
    </Card>

    <div className="grid gap-4 lg:grid-cols-3">
      {MODES.map(mode => {
        const info = details[mode.id];
        return <Card key={mode.id} className={mode.id === 'real' ? 'border-rose-300' : ''}>
          <div className="text-xs font-semibold text-slate-500">{mode.tag}</div>
          <h2 className="mt-1 text-lg font-bold">{mode.ru}</h2>
          <p className="mt-2 text-sm text-slate-600">{info.heading}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{info.points.map(point => <li key={point}>{point}</li>)}</ul>
          <div className="mt-4 rounded-xl bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-500">Когда подходит</p><p className="mt-1 text-sm">{info.bestFor}</p></div>
          {mode.id === 'real' && !s.account?.premium ? <Btn className="mt-4 w-full" onClick={() => go('premium')}>Premium ✦ · открыть режим</Btn> : <Btn className="mt-4 w-full" onClick={() => go(`practice.run.${mode.id}`)}>{mode.id === 'real' ? 'Начать экзамен →' : `Начать · ${mode.ru}`}</Btn>}
        </Card>;
      })}
    </div>
    <Btn kind="ghost" onClick={() => go('practice')}>← Назад к практике</Btn>
  </div>;
}
