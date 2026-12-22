import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store';
import { useContent } from '../contentStore';
import { Btn, Card, EmptyState, H } from '../components/ui';
import type { Word } from '../data/catalog';

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeRound(pool: Word[], count = 10): Word[] {
  const unique = pool.filter((word, index) => pool.findIndex(other => other.jp === word.jp && other.ru === word.ru) === index);
  return shuffle(unique).slice(0, Math.min(count, unique.length));
}

export default function WordGames() {
  const { s, patch, go } = useApp();
  const { lessons, levels } = useContent();
  const level = levels.find(item => item.id === s.level) ?? levels[0];
  const pool = useMemo(() => lessons.filter(lesson => lesson.level === s.level).flatMap(lesson => lesson.words), [lessons, s.level]);
  const [round, setRound] = useState<Word[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  useEffect(() => {
    setRound(makeRound(pool));
    setIndex(0);
    setAnswer(null);
    setScore(0);
  }, [pool]);

  const current = round[index];
  const choices = useMemo(() => {
    if (!current) return [];
    const distractors = pool.filter(word => word.ru !== current.ru).map(word => word.ru);
    const unique = [...new Set(distractors)];
    return shuffle([...shuffle(unique).slice(0, 3), current.ru]);
  }, [current, pool]);

  const choose = (choice: string) => {
    if (answer !== null) return;
    setAnswer(choice);
    if (choice === current.ru) setScore(value => value + 1);
  };
  const next = () => {
    setIndex(value => value + 1);
    setAnswer(null);
  };
  const restart = () => {
    setRound(makeRound(pool));
    setIndex(0);
    setAnswer(null);
    setScore(0);
  };

  return <div className="space-y-5">
    <Card><H sub="Выбирайте перевод японского слова. Раунд формируется из лексики опубликованных уроков выбранного уровня.">Игры со словами · JLPT {level.id}</H>
      <div className="flex flex-wrap gap-2">{levels.map(item => <button key={item.id} type="button" aria-pressed={item.id === s.level} onClick={() => patch({ level: item.id })} className={`rounded-full border px-3 py-1 text-sm ${item.id === s.level ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white'}`}>{item.id}</button>)}</div>
    </Card>
    {pool.length < 4 ? <EmptyState title={`Пока недостаточно слов для JLPT ${level.id}`} text="Для игры нужно не менее четырёх слов из опубликованных уроков этого уровня. Выберите другой уровень или вернитесь после добавления лексики." action={<Btn onClick={() => go('learn')}>К урокам</Btn>} /> : current ? <Card>
      <div className="flex items-center justify-between gap-3 text-xs text-slate-500"><span>Вопрос {index + 1} из {round.length}</span><span>Счёт: {score}</span></div>
      <div className="mt-5 rounded-2xl bg-slate-50 p-6 text-center">
        <p className="text-xs font-semibold tracking-wide text-slate-500">КАК ПЕРЕВОДИТСЯ</p>
        <h2 className="mt-2 text-3xl font-bold">{current.jp}</h2>
        <p className="mt-1 text-lg text-slate-600">{current.kana}</p>
        <p className="mt-1 text-sm text-slate-400">{current.romaji}</p>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">{choices.map(choice => {
        const isCorrect = choice === current.ru;
        const picked = choice === answer;
        const style = answer === null ? 'border-slate-200 bg-white hover:border-rose-300 hover:bg-rose-50' : isCorrect ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : picked ? 'border-rose-500 bg-rose-50 text-rose-800' : 'border-slate-200 bg-white text-slate-400';
        return <button key={choice} type="button" disabled={answer !== null} onClick={() => choose(choice)} className={`rounded-xl border p-4 text-left font-semibold transition disabled:cursor-default ${style}`}>{choice}</button>;
      })}</div>
      {answer !== null && <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className={`text-sm font-semibold ${answer === current.ru ? 'text-emerald-700' : 'text-rose-700'}`}>{answer === current.ru ? 'Верно!' : `Неверно. Правильный ответ: ${current.ru}`}</p><Btn onClick={next}>{index + 1 === round.length ? 'Итоги' : 'Следующее слово'}</Btn></div>}
    </Card> : <Card><H sub={`Раунд завершён · ${round.length} слов`}>Результат: {score} из {round.length}</H><p className="text-sm text-slate-600">{round.length ? `Точность: ${Math.round(score / round.length * 100)}%.` : 'Раунд пока не сформирован.'} Запустите новый раунд для повторения слов.</p><Btn className="mt-4" onClick={restart}>Новый раунд</Btn></Card>}
    <Btn kind="ghost" onClick={() => go('practice')}>← К практике</Btn>
  </div>;
}
