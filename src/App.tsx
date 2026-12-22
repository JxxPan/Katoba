import { useEffect, useRef, useState } from 'react';
import type { Course as CourseT } from './data/catalog';
import { LevelId } from './data/catalog';
import { ContentProvider, useContent } from './contentStore';
import { Provider, TABS, useApp } from './store';
import { StubScreen } from './components/ui';
import Footer from './components/Footer';
import Home from './pages/Home';
import { Learn, Course, LessonView } from './pages/Learn';
import Practice from './pages/Practice';
import PracticeCompare from './pages/PracticeCompare';
import PracticeArchive from './pages/PracticeArchive';
import PracticeSprint from './pages/PracticeSprint';
import Runner from './pages/Runner';
import Review from './pages/Review';
import Profile from './pages/Profile';
import Tools from './pages/Tools';
import Prep from './pages/Prep';
import Auth from './pages/Auth';
import Admin from './pages/Admin';
import PageEditor from './components/PageEditor';
import Premium from './pages/Premium';
import WordGames from './pages/WordGames';

function Router() {
  const { s } = useApp(); const [a, b, c, d, e] = s.view.split('.');
  if (a === 'learn') return b === 'course' ? <Course id={c} /> : b === 'lesson' ? <LessonView course={c} level={d} n={Number(e)} /> : <Learn />;
  if (a === 'practice') return b === 'run' ? <Runner key={c + s.level} mode={c as 'quick' | 'study' | 'real'} /> : b === 'compare' ? <PracticeCompare /> : b === 'archive' ? <PracticeArchive /> : b === 'sprint' ? <PracticeSprint /> : <Practice />;
  if (a === 'stub' && b === 'vocabgames') return <WordGames />;
  if (a === 'review') return <Review sub={b} />;
  if (a === 'profile') return <Profile />;
  if (a === 'premium') return <Premium />;
  if (a === 'tools') return <Tools id={b} />;
  if (a === 'prep') return <Prep skill={b} />;
  if (a === 'auth') return <Auth />;
  if (a === 'admin') return <Admin />;
  if (a === 'stub') return <StubScreen k={b} />;
  return <Home />;
}

function Menu({ onLogout }: { onLogout: () => void }) {
  const { courses: COURSES, levels: LEVELS } = useContent();
  const { s, patch, go } = useApp(); const [open, setOpen] = useState(false); const [lv, setLv] = useState<LevelId | null>(null); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (ev: Event) => { if (ref.current && !ref.current.contains(ev.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h); document.addEventListener('touchstart', h);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('touchstart', h); };
  }, [open]);
  const to = (v: string, level?: LevelId) => { if (level) patch({ level }); setOpen(false); go(v); };
  const row = (label: string, v: string, badge?: string, level?: LevelId) => <button key={label + v} onClick={() => to(v, level)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"><span>{label}</span>{badge && <span className="rounded bg-rose-100 px-1.5 text-[10px] font-bold text-rose-700">{badge}</span>}</button>;
  const list = (l: LevelId, g: 'book' | 'pj') => COURSES.filter(c => c.group === g && (c.levels.some(x => x.level === l) || c.also?.includes(l)));
  const cnt = (c: CourseT, l: LevelId) => (c.levels.find(x => x.level === l) ?? c.levels[0]).lessons ?? '—';
  const head = (t: string) => <p className="px-3 pt-2 text-[11px] font-semibold tracking-wide text-slate-400">{t}</p>;
  return <div ref={ref} className="relative">
    <button type="button" aria-label={open ? 'Закрыть меню' : 'Открыть меню навигации'} aria-expanded={open} onClick={() => setOpen(o => !o)} className="inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-lg font-semibold leading-none shadow-sm transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 sm:h-11 sm:px-3"><span aria-hidden="true">{open ? '×' : '☰'}</span><span className="hidden text-sm sm:inline">{open ? 'Закрыть' : 'Меню'}</span></button>
    {open && <div className="absolute right-0 top-full z-[120] mt-2 max-h-[min(75dvh,36rem)] w-[min(calc(100vw-1.5rem),22rem)] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" style={{ maxWidth: 'calc(100vw - 1.5rem)' }}>
      {LEVELS.map(l => <div key={l.id}><button onClick={() => setLv(lv === l.id ? null : l.id)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"><span>JLPT {l.id} · {l.ru}</span><span className="text-slate-400">{lv === l.id ? '−' : '+'}</span></button>
        {lv === l.id && <div className="mb-1 ml-3 border-l pl-2">{row(`Что нужно знать для JLPT ${l.id}`, 'prep.grammar', undefined, l.id)}{row('Прошлые экзамены и пробные тесты', 'practice', undefined, l.id)}
          {head('УЧЕБНИКИ')}{list(l.id, 'book').map(c => row(`${c.title} · ${cnt(c, l.id)} ур.`, `learn.course.${c.id}`))}
          {head('КУРСЫ KATOBA')}{list(l.id, 'pj').map(c => row(`${c.title} · ${cnt(c, l.id)} ур.`, `learn.course.${c.id}`))}</div>}</div>)}
      <div className="my-1 border-t" />
      {row('Minna no Nihongo', 'learn.course.minna')}{row('Программа обучения', 'learn', 'HOT')}{row('Игры со словами', 'stub.vocabgames', 'NEW')}{row('Инструменты', 'tools')}
      <div className="my-1 border-t" />
      {row('Katoba Premium', 'premium', '✦')}{s.account ? <button key="logout" onClick={() => { setOpen(false); onLogout(); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"><span>Выход</span></button> : row('Вход / Регистрация', 'auth')}</div>}
  </div>;
}

function Shell() {
  useEffect(() => { try { document.documentElement.setAttribute('data-theme', localStorage.getItem('katoba:theme') === 'dark' ? 'dark' : 'light'); } catch { document.documentElement.setAttribute('data-theme', 'light'); } }, []);
  // Проверяем сохранённую авторизацию при запуске, а не только при открытии экрана входа.
  useEffect(() => {
    let alive = true;
    (async () => {
      let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* браузерное хранилище недоступно */ }
      if (!token) { if (s.account && alive) patch({ account: null }); return; }
      try {
        const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'session' }) });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
          try { localStorage.removeItem('katoba:auth:token'); } catch { /* браузерное хранилище недоступно */ }
          if (alive) patch({ account: null });
          return;
        }
        if (!response.ok) return; // transient server error must not destroy a valid local session
        if (alive) patch({ ...(result.profile && typeof result.profile === 'object' ? result.profile : {}), account: result.user });
      } catch {
        // Network/offline errors are transient; preserve the stored token and account state.
      }
    })();
    return () => { alive = false; };
  }, []);
  const { s, patch, go } = useApp(); const taps = useRef<number[]>([]);
  // The page editor unlock is scoped to the admin route; leaving the admin panel clears it.
  useEffect(() => { if (s.view.split('.')[0] !== 'admin') { try { sessionStorage.removeItem('katoba:admin:open'); } catch { /* best effort */ } } }, [s.view]);
  const [announcement, setAnnouncement] = useState<{ title: string; message: string } | null>(null);
  const [announcementHidden, setAnnouncementHidden] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch('/api/announcement', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(result => {
      const item = result?.announcement;
      if (alive && item && typeof item.title === 'string' && typeof item.message === 'string') setAnnouncement({ title: item.title, message: item.message });
    }).catch(() => { /* оповещения необязательны для работы сайта */ });
    return () => { alive = false; };
  }, []);
  const logout = () => {
    try { localStorage.removeItem('katoba:auth:token'); } catch { /* браузерное хранилище недоступно */ }
    patch({ account: null });
    go('home');
  };
  /** Скрытые входы в админ-панель: семь быстрых нажатий на название сайта или адрес со словом #admin. Нигде не отображаются. */
  const logo = () => { const now = Date.now(); taps.current = [...taps.current.filter(x => now - x < 4000), now]; if (taps.current.length >= 7) { taps.current = []; go('admin'); } else go('home'); };
  useEffect(() => {
    const h = () => { if (location.hash.startsWith('#auth-reset=')) go('auth'); else if (location.hash === '#admin') { go('admin'); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* запрещено средой */ } } };
    h(); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h);
  }, []);
  const link = (id: string, ru: string) => <button key={id} onClick={() => go(id)} className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${s.tab === id ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-600 hover:bg-white/60'}`}>{ru}</button>;
  return <div className={`katoba-page min-h-screen bg-slate-50 text-slate-900 ${s.compact ? 'text-sm' : ''} ${s.view.split('.')[0] === 'admin' ? 'katoba-admin-route' : ''}`}>
    <header className="sticky top-0 z-10 border-b bg-white katoba-card"><div className="mx-auto flex max-w-5xl flex-nowrap items-center gap-2 px-2 py-2 sm:px-4 sm:py-3">
      <button onClick={logo} className="min-w-0 shrink-0 text-base font-bold text-rose-600 sm:text-lg">Katoba <span className="hidden text-xs font-normal text-slate-400 sm:inline">かとば</span></button>
      <nav aria-label="Основная навигация" className="ml-2 hidden min-w-0 flex-1 gap-1 overflow-x-auto whitespace-nowrap rounded-xl bg-slate-100 p-1 lg:ml-4 lg:flex">{TABS.map(t => link(t.id, t.ru))}{link('tools', 'Инструменты')}</nav>
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1 whitespace-nowrap md:gap-2">
        {s.account?.premium && <button type="button" onClick={() => go('premium')} title={s.account.premiumLifetime ? 'Premium действует бессрочно' : 'Premium активен'} className="shrink-0 rounded-full border border-amber-300 bg-gradient-to-r from-amber-100 to-yellow-50 px-1.5 py-1 text-[10px] font-extrabold text-amber-800 shadow-sm sm:px-2.5 sm:text-xs"><span className="sm:hidden" aria-label="Premium">✦</span><span className="hidden sm:inline">✦ Premium</span></button>}
        <button onClick={() => go(s.account ? 'profile' : 'auth')} className="katoba-btn-primary shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold sm:px-3 sm:text-sm">{s.account ? <span className="max-w-[6rem] truncate">{s.account.name}</span> : <><span className="sm:hidden">Вход</span><span className="hidden sm:inline">Вход / Регистрация</span></>}</button>
        {s.account && <button type="button" onClick={logout} className="katoba-btn-secondary hidden shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold md:inline-flex" title="Выйти из аккаунта">Выйти</button>}
        <div className="hidden shrink-0 md:block"><Menu onLogout={logout} /></div></div></div></header>
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6">{announcement && !announcementHidden && <section role="status" className="mb-5 flex flex-wrap items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><div className="min-w-0 flex-1"><h2 className="font-bold">{announcement.title}</h2><p className="mt-1 whitespace-pre-wrap text-sm">{announcement.message}</p></div><button type="button" className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold hover:bg-amber-100" onClick={() => setAnnouncementHidden(true)}>Скрыть</button></section>}<Router /></main>
    <Footer />
    <PageEditor pageKey={s.view || 'home'} />
    <nav aria-label="Основная навигация" className="fixed inset-x-2 z-40 flex gap-1 rounded-2xl border bg-white p-1.5 shadow-lg md:hidden" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}>{TABS.map(t => <button key={t.id} onClick={() => go(t.id)} className={`min-w-0 flex-1 rounded-xl px-0.5 py-2.5 text-[11px] font-semibold transition sm:text-[13px] ${s.tab === t.id ? 'bg-rose-600 text-white shadow' : 'text-slate-600 active:bg-slate-100'}`}>{t.ru}</button>)}</nav>
  </div>;
}
export default function App() { return <Provider><ContentProvider><Shell /></ContentProvider></Provider>; }
