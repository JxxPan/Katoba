import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import type { LevelId, ReviewItem, MistakeItem, Attempt } from './data/catalog';

export const TABS = [
  { id: 'home', ru: 'Главная' }, { id: 'learn', ru: 'Обучение' },
  { id: 'practice', ru: 'Практика' }, { id: 'review', ru: 'Повторение' },
  { id: 'profile', ru: 'Профиль' },
];
export interface State {
  level: LevelId; tab: string; view: string; account: { name: string; email: string } | null;
  days: string[]; review: ReviewItem[]; mistakes: MistakeItem[]; attempts: Attempt[];
  furigana: boolean; compact: boolean; reviewed: Record<string, number>;
}
const init: State = { level: 'N5', tab: 'home', view: 'home', account: null, days: [], review: [], mistakes: [], attempts: [], furigana: true, compact: false, reviewed: {} };
const KEY = 'katoba:v1';
/** Ближайший экзамен JLPT: проводится дважды в год — в первое воскресенье июля и декабря. */
const firstSunday = (y: number, m: number) => { const d = new Date(y, m, 1); d.setDate(1 + ((7 - d.getDay()) % 7)); return d; };
export function nextExam(now = new Date()) {
  for (const y of [now.getFullYear(), now.getFullYear() + 1]) for (const m of [6, 11]) { const d = firstSunday(y, m); const end = new Date(d); end.setDate(d.getDate() + 1); if (end > now) return d; }
  return firstSunday(now.getFullYear() + 1, 6);
}
export const iso = (d: Date) => d.toLocaleDateString('sv');
export function streakOf(days: string[]) {
  const set = new Set(days); const d = new Date(); let n = 0;
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  while (set.has(iso(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
interface Api { s: State; patch: (p: Partial<State>) => void; go: (v: string) => void; touch: () => void; reset: () => void }
const Ctx = createContext<Api>(null as unknown as Api);
export const useApp = () => useContext(Ctx);

export function Provider({ children }: { children: ReactNode }) {
  const [s, set] = useState<State>(() => { try { return { ...init, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return init; } });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* хранилище недоступно */ } }, [s]);
  const patch = (p: Partial<State>) => set(x => ({ ...x, ...p }));
  const go = (view: string) => { set(x => ({ ...x, view, tab: TABS.some(t => t.id === view.split('.')[0]) ? view.split('.')[0] : x.tab })); window.scrollTo(0, 0); };
  const touch = () => set(x => (x.days.includes(iso(new Date())) ? x : { ...x, days: [...x.days, iso(new Date())] }));
  const reset = () => set(init);
  return <Ctx.Provider value={{ s, patch, go, touch, reset }}>{children}</Ctx.Provider>;
}
