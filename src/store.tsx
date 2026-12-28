import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import type { ExamSchedule } from './data/catalog';
import { INIT, State, envelope, httpRemote, loadUser, mergeUser, migrateUser, parseEnvelope, saveUser, syncProfile } from './storage';
import { REMOTE_TOKEN, REMOTE_URL } from './config';

export const TABS = [
  { id: 'home', ru: 'Главная' }, { id: 'learn', ru: 'Обучение' }, { id: 'practice', ru: 'Практика' },
  { id: 'review', ru: 'Повторение' }, { id: 'profile', ru: 'Профиль' },
];
export const iso = (d: Date) => d.toLocaleDateString('sv');
const nowIso = () => new Date().toISOString();

export function streakOf(days: string[]) {
  const set = new Set(days); const d = new Date(); let n = 0;
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  while (set.has(iso(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function bestStreakOf(days: string[]) {
  let best = 0, run = 0, prev = '';
  for (const d of [...days].sort()) { run = prev && Math.round((new Date(d).getTime() - new Date(prev).getTime()) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}

const firstSunday = (y: number, m: number) => { const d = new Date(y, m, 1); d.setDate(1 + ((7 - d.getDay()) % 7)); return d; };
/** Ближайший экзамен: по расписанию из админ-панели, иначе по правилу «первое воскресенье июля и декабря». */
export function nextExam(now = new Date(), exam?: ExamSchedule) {
  if (exam && !exam.auto) {
    const ok = exam.dates.filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)).map(s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }).sort((a, b) => a.getTime() - b.getTime());
    const hit = ok.find(d => { const end = new Date(d); end.setDate(d.getDate() + 1); return end > now; });
    if (hit) return hit;
  }
  for (const y of [now.getFullYear(), now.getFullYear() + 1]) for (const m of [6, 11]) { const d = firstSunday(y, m); const end = new Date(d); end.setDate(d.getDate() + 1); if (end > now) return d; }
  return firstSunday(now.getFullYear() + 1, 6);
}

export interface SyncInfo { status: 'off' | 'ok' | 'pending' | 'syncing' | 'error'; last: string; error: string }
interface Api {
  s: State; patch: (p: Partial<State>) => void; go: (v: string) => void; touch: () => void; reset: () => void; toggleDone: (id: string) => void;
  exportProfile: () => string; importProfile: (text: string, mode: 'replace' | 'merge') => void; sync: SyncInfo; syncNow: () => void;
}
const Ctx = createContext<Api>(null as unknown as Api);
export const useApp = () => useContext(Ctx);

export function Provider({ children }: { children: ReactNode }) {
  const [testMode] = useState(() => { try { return Boolean(sessionStorage.getItem('katoba:test-bot:active')); } catch { return false; } });
  const [s, set] = useState<State>(() => {
    try {
      const activeId = sessionStorage.getItem('katoba:test-bot:active');
      const rawBotProfile = activeId ? localStorage.getItem('katoba:test-bot:profile:' + activeId) : null;
      if (rawBotProfile) return migrateUser(JSON.parse(rawBotProfile));
      if (activeId) return { ...INIT, updatedAt: nowIso(), account: { id: 'test-bot-' + activeId, name: 'Тестовый бот', email: activeId + '@test.katoba.local', role: 'ученик', premium: false } };
    } catch { /* повреждённый тестовый профиль не должен ломать запуск приложения */ }
    const saved = loadUser(); try { const hash = window.location.hash; const routeFromUrl = hash.startsWith('#view=') ? decodeURIComponent(hash.slice(6)) : ''; const route = routeFromUrl || sessionStorage.getItem('katoba:route:last'); return route ? { ...saved, view: route, tab: TABS.some(t => t.id === route.split('.')[0]) ? route.split('.')[0] : saved.tab } : saved; } catch { return saved; } });
  const remote = useMemo(() => (!testMode && REMOTE_URL ? httpRemote(REMOTE_URL, REMOTE_TOKEN) : null), [testMode]);
  const [sync, setSync] = useState<SyncInfo>({ status: remote ? 'pending' : 'off', last: '', error: '' });
  const latest = useRef(s); latest.current = s; const pushed = useRef(''); const timer = useRef<any>(null); const authProfileTimer = useRef<any>(null);

  const run = async () => {
    if (!remote) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setSync(x => ({ ...x, status: 'pending', error: 'Нет сети: данные сохранены на устройстве и отправятся позже.' })); return; }
    setSync(x => ({ ...x, status: 'syncing', error: '' }));
    try { const merged = await syncProfile(remote, latest.current); pushed.current = merged.updatedAt; set(merged); setSync({ status: 'ok', last: nowIso(), error: '' }); }
    catch (e: any) { setSync(x => ({ ...x, status: 'error', error: e?.message ?? 'Не удалось синхронизировать.' })); }
  };
  useEffect(() => {
    if (testMode) {
      try {
        const activeId = sessionStorage.getItem('katoba:test-bot:active');
        if (activeId) localStorage.setItem('katoba:test-bot:profile:' + activeId, JSON.stringify(s));
      } catch { /* тестовый профиль остаётся в памяти, если storage недоступен */ }
      return;
    }
    saveUser(s);
    if (s.account) {
      let authToken = ''; try { authToken = localStorage.getItem('katoba:auth:token') || ''; } catch { /* storage disabled */ }
      if (authToken) {
        clearTimeout(authProfileTimer.current);
        authProfileTimer.current = setTimeout(() => { fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ action: 'profile-save', profile: latest.current }) }).catch(() => { /* local copy remains available if offline */ }); }, 1800);
      }
    }
    if (!remote || s.updatedAt === pushed.current) return;
    setSync(x => (x.status === 'syncing' ? x : { ...x, status: 'pending' })); clearTimeout(timer.current); timer.current = setTimeout(run, 2000);
  }, [s]);
  useEffect(() => { if (!remote || testMode) return; window.addEventListener('online', run); run(); return () => window.removeEventListener('online', run); }, [testMode]);

  const patch = (p: Partial<State>) => set(x => ({ ...x, ...p, updatedAt: nowIso() }));
  const go = (view: string) => { try { sessionStorage.setItem('katoba:route:last', view); const nextHash = '#view=' + encodeURIComponent(view); if (!(view === 'auth' && window.location.hash.startsWith('#auth-reset=')) && window.location.hash !== nextHash) window.history.pushState(null, '', window.location.pathname + window.location.search + nextHash); } catch { /* route state will still update in memory */ } set(x => x.view === view ? x : ({ ...x, view, tab: TABS.some(t => t.id === view.split('.')[0]) ? view.split('.')[0] : x.tab })); window.scrollTo(0, 0); };
  const touch = () => set(x => (x.days.includes(iso(new Date())) ? x : { ...x, days: [...x.days, iso(new Date())], updatedAt: nowIso() }));
  const toggleDone = (id: string) => set(x => ({ ...x, done: x.done.includes(id) ? x.done.filter(d => d !== id) : [...x.done, id], updatedAt: nowIso() }));
  const reset = () => set({ ...INIT, updatedAt: nowIso() });
  const exportProfile = () => JSON.stringify(envelope('profile', latest.current), null, 1);
  const importProfile = (text: string, mode: 'replace' | 'merge') => {
    const data = migrateUser(parseEnvelope(text, 'profile'));
    set(x => ({ ...(mode === 'merge' ? mergeUser(x, data) : data), view: x.view, tab: x.tab, updatedAt: nowIso() }));
  };
  return <Ctx.Provider value={{ s, patch, go, touch, reset, toggleDone, exportProfile, importProfile, sync, syncNow: run }}>{children}</Ctx.Provider>;
}
