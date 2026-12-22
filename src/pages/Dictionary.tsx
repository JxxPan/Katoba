import { useMemo, useState } from 'react';
import { useContent } from '../contentStore';
import { useApp } from '../store';
import { Card, H, Btn } from '../components/ui';

const norm = (value: string) => value.toLocaleLowerCase('ru').normalize('NFKC').replace(/[\s　・［］\[\]〜～]/g, '');

export default function Dictionary() {
  const { lessons } = useContent();
  const { go } = useApp();
  const [query, setQuery] = useState('');
  const entries = useMemo(() => lessons.flatMap(lesson => lesson.words.map((word, index) => ({
    ...word, lessonTitle: lesson.title, courseId: lesson.courseId, level: lesson.level,
    number: lesson.number, key: lesson.id + ':' + index,
  }))), [lessons]);
  const q = norm(query.trim());
  const results = useMemo(() => {
    if (!q) return [];
    return entries.filter(word => [word.jp, word.kana, word.romaji, word.ru].some(value => norm(value || '').includes(q)))
      .sort((a, b) => a.number - b.number || a.jp.localeCompare(b.jp, 'ja'));
  }, [entries, q]);
  return <div className="space-y-4">
    <Card>
      <H sub={`Поиск по японскому написанию, чтению, ромадзи и переводу. В индексе ${entries.length} словарных записей из подключённых уроков.`}>Словарь японских слов</H>
      <label className="mt-3 block text-sm font-medium">Найти слово
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Например: 学生, がくせい, gakusei или студент" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-base outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100" autoComplete="off" />
      </label>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span>{q ? `Найдено: ${results.length}` : 'Начните вводить слово или перевод'}</span>
        {query && <button className="text-rose-700 underline" onClick={() => setQuery('')}>Очистить</button>}
      </div>
    </Card>
    {q && (results.length ? <div className="space-y-2">{results.map(word => <button key={word.key} onClick={() => go(`learn.lesson.${word.courseId}.${word.level}.${word.number}`)} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-rose-400">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="text-xl font-semibold">{word.jp || word.kana}</div><div className="text-sm text-slate-500">{word.kana} · {word.romaji}</div><div className="mt-1 text-sm">{word.ru}</div></div><span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-xs">{word.level} · ур. {word.number}</span></div>
      <div className="mt-2 text-xs text-rose-700">{word.lessonTitle} · открыть урок →</div>
    </button>)}</div> : <Card><p className="text-sm text-slate-600">Ничего не найдено. Проверьте написание или попробуйте поиск по чтению, ромадзи либо русскому переводу.</p></Card>)}
    {!q && <Card><p className="text-sm text-slate-600">Слова индексируются из разделов «Слова» всех подключённых уроков. Нажмите на результат, чтобы открыть урок, в котором он изучается.</p><Btn kind="ghost" onClick={() => go('learn.course.minna')}>Открыть Minna no Nihongo</Btn></Card>}
  </div>;
}
