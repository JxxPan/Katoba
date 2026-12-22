import type { ReactNode } from 'react';
import { SKILLS, TOOLS, LevelId } from '../data/catalog';
import { useContent } from '../contentStore';
import { useApp } from '../store';

export default function Footer() {
  const { courses: COURSES, levels: LEVELS } = useContent();
  const { patch, go } = useApp();
  const lvl = (l: LevelId, v: string) => { patch({ level: l }); go(v); };
  const link = (t: string, to: () => void) => <button key={t} onClick={to} className="text-left text-slate-600 hover:text-rose-600 hover:underline">{t}</button>;
  const col = (t: string, items: ReactNode[]) => <div><p className="mb-2 text-xs font-semibold tracking-wide text-slate-400">{t}</p><div className="flex flex-col items-start gap-1.5 text-sm">{items}</div></div>;
  return <footer className="border-t bg-white pb-24 pt-8 md:pb-10"><div className="mx-auto max-w-5xl space-y-8 px-4">
    <div><button onClick={() => go('home')} className="text-lg font-bold text-rose-600">Katoba</button><p className="mt-1 max-w-md text-sm text-slate-500">Бесплатные инструменты для изучения японского: уроки по учебникам, пробные тесты JLPT и умное повторение.</p></div>
    <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
      {col('УРОВНИ JLPT', LEVELS.map(l => link(`JLPT ${l.id}`, () => lvl(l.id, 'prep.grammar'))))}
      {col('ЭКЗАМЕНЫ', [...LEVELS.map(l => link(`Пробный тест ${l.id}`, () => lvl(l.id, 'practice'))), link('Архив полных экзаменов', () => go('practice.archive')), link('План спринта и отсчёт', () => go('practice.sprint'))])}
      {col('УЧЕБНИКИ', [...COURSES.filter(c => c.group === 'book').slice(0, 6).map(c => link(c.title, () => go(`learn.course.${c.id}`))), link('Все курсы', () => go('learn')), link('Игры со словами', () => go('stub.vocabgames'))])}
      {col('НАВЫКИ', SKILLS.filter(k => k.id !== 'vocabgames').map(k => link(k.ru, () => go(`prep.${k.id}`))))}</div>
    <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
      {col('ИНСТРУМЕНТЫ', [...TOOLS.slice(0, 6).map(x => link(x.ru, () => go(`tools.${x.id}`))), link('Все инструменты', () => go('tools'))])}
      {col('ПРОЕКТ', [link('О проекте', () => go('stub.about')), link('Режимы экзамена', () => go('practice.compare')), link('VIP-план', () => go('premium')), link('Статистика сообщества', () => go('stub.community')), link('Контакты', () => go('stub.contact')), link('Сообщить об ошибке', () => go('stub.bug'))])}</div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs text-slate-400"><span>© 2026 Katoba. Все права защищены.</span>
      <span className="flex gap-4"><button className="hover:underline" onClick={() => go('stub.privacy')}>Политика конфиденциальности</button><button className="hover:underline" onClick={() => go('stub.terms')}>Условия использования</button></span></div>
  </div></footer>;
}
