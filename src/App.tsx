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
import PracticeResult from './pages/PracticeResult';
import Runner from './pages/Runner';
import Review from './pages/Review';
import Profile from './pages/Profile';
import ProfileSettings from './pages/ProfileSettings';
import Tools from './pages/Tools';
import Prep from './pages/Prep';
import Auth from './pages/Auth';
import Admin from './pages/Admin';
import PageEditor from './components/PageEditor';
import Premium from './pages/Premium';
import WordGames from './pages/WordGames';
import ProjectPages from './pages/ProjectPages';

function AdminAccess() {
  const { go } = useApp();
  const [status, setStatus] = useState<'checking' | 'allowed' | 'denied'>('checking');
  useEffect(() => {
    let alive = true;
    (async () => {
      let token = '';
      try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* storage unavailable */ }
      if (!token) { if (alive) setStatus('denied'); return; }
      try {
        const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-panel-access-check' }) });
        if (alive) setStatus(response.ok ? 'allowed' : 'denied');
      } catch { if (alive) setStatus('denied'); }
    })();
    return () => { alive = false; };
  }, []);
  if (status === 'checking') return <section className="mx-auto max-w-xl rounded-2xl border bg-white p-6 text-center"><p className="text-sm text-slate-600">Проверяем разрешение на вход в админ-панель…</p></section>;
  if (status === 'denied') return <section className="mx-auto max-w-xl rounded-2xl border bg-white p-6 text-center"><h1 className="text-xl font-bold">Доступ запрещён</h1><p className="mt-2 text-sm text-slate-600">Для входа в административную панель вашему аккаунту необходимо разрешение «Доступ в админ-панель».</p><button type="button" className="katoba-btn-primary mt-4 rounded-xl px-4 py-2 text-sm font-semibold" onClick={() => go('home')}>Вернуться на главную</button></section>;
  return <Admin />;
}

function Router() {
  const { s } = useApp(); const [a, b, c, d, e] = s.view.split('.');
  if (a === 'learn') return b === 'course' ? <Course id={c} /> : b === 'lesson' ? <LessonView course={c} level={d} n={Number(e)} /> : <Learn />;
  if (a === 'practice') return b === 'results' ? <PracticeResult /> : b === 'run' ? <Runner key={c + s.level} mode={c as 'quick' | 'study' | 'real'} /> : b === 'compare' ? <PracticeCompare /> : b === 'archive' ? <PracticeArchive /> : b === 'sprint' ? <PracticeSprint /> : <Practice />;
  if (a === 'stub' && b === 'vocabgames') return <WordGames />;
  if (a === 'stub' && b === 'results') return <PracticeResult />;
  if (a === 'stub' && b === 'archive') return <PracticeArchive />;
  if (a === 'stub' && b === 'compare') return <PracticeCompare />;
  if (a === 'stub' && b === 'sprint') return <PracticeSprint />;
  if (a === 'stub' && b === 'vip') return <Premium />;
  if (a === 'stub' && ['about','contact','bug','community','privacy','terms'].includes(b)) return <ProjectPages page={b as 'about'|'contact'|'bug'|'community'|'privacy'|'terms'} />;
  if (a === 'review') return <Review sub={b} />;
  if (a === 'profile' && b === 'settings') return <ProfileSettings />;
  if (a === 'profile') return <Profile />;
  if (a === 'premium') return <Premium />;
  if (a === 'tools') return <Tools id={b} />;
  if (a === 'prep' && b === 'vocabgames') return <WordGames />;
  if (a === 'prep') return <Prep skill={b} />;
  if (a === 'auth') {
    try { if (sessionStorage.getItem('katoba:test-bot:active')) return <section className="mx-auto max-w-xl rounded-2xl border bg-white p-6 text-center"><h1 className="text-xl font-bold">Вход отключён в режиме тестового бота</h1><p className="mt-2 text-sm text-slate-600">Чтобы не создавать реальные аккаунты во время проверки, авторизация временно недоступна. Завершите тестовый режим и повторите действие.</p></section>; } catch { /* обычный режим */ }
    return <Auth />;
  }
  if (a === 'admin') return <AdminAccess />;
  if (a === 'stub') return <StubScreen k={b} />;
  return <Home />;
}

function Menu({ onLogout }: { onLogout: () => void }) {
  const { courses: COURSES, levels: LEVELS } = useContent();
  const { s, patch, go } = useApp(); const [open, setOpen] = useState(false); const [lv, setLv] = useState<LevelId | null>(null); const ref = useRef<HTMLDivElement>(null); const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (ev: Event) => { if (ref.current && !ref.current.contains(ev.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); menuButton.current?.focus(); } };
    document.addEventListener('mousedown', h); document.addEventListener('touchstart', h); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('touchstart', h); document.removeEventListener('keydown', escape); };
  }, [open]);
  const to = (v: string, level?: LevelId) => { if (level) patch({ level }); setOpen(false); go(v); };
  const row = (label: string, v: string, badge?: string, level?: LevelId) => <button key={label + v} onClick={() => to(v, level)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"><span>{label}</span>{badge && <span className="rounded bg-rose-100 px-1.5 text-[10px] font-bold text-rose-700">{badge}</span>}</button>;
  const list = (l: LevelId, g: 'book' | 'pj') => COURSES.filter(c => c.group === g && (c.levels.some(x => x.level === l) || c.also?.includes(l)));
  const cnt = (c: CourseT, l: LevelId) => (c.levels.find(x => x.level === l) ?? c.levels[0]).lessons ?? '—';
  const head = (t: string) => <p className="px-3 pt-2 text-[11px] font-semibold tracking-wide text-slate-400">{t}</p>;
  return <div ref={ref} className="relative" onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <button ref={menuButton} type="button" aria-label={open ? 'Закрыть меню' : 'Открыть меню навигации'} aria-expanded={open} onClick={() => setOpen(o => !o)} className="inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-lg font-semibold leading-none shadow-sm transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 sm:h-11 sm:px-3"><span aria-hidden="true">{open ? '×' : '☰'}</span><span className="hidden text-sm sm:inline">{open ? 'Закрыть' : 'Меню'}</span></button>
    {open && <div className="absolute right-0 top-full z-[120] mt-2 max-h-[min(75dvh,36rem)] w-[min(calc(100vw-1.5rem),22rem)] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" style={{ maxWidth: 'calc(100vw - 1.5rem)' }}>
      {LEVELS.map(l => <div key={l.id}><button type="button" aria-expanded={lv === l.id} onClick={() => setLv(lv === l.id ? null : l.id)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"><span>JLPT {l.id} · {l.ru}</span><span aria-hidden="true" className="text-slate-400">{lv === l.id ? '−' : '+'}</span></button>
        {lv === l.id && <div className="mb-1 ml-3 border-l pl-2">{row(`Что нужно знать для JLPT ${l.id}`, 'prep.grammar', undefined, l.id)}{row('Прошлые экзамены и пробные тесты', 'practice', undefined, l.id)}
          {head('УЧЕБНИКИ')}{list(l.id, 'book').map(c => row(`${c.title} · ${cnt(c, l.id)} ур.`, `learn.course.${c.id}`))}
          {head('КУРСЫ KATOBA')}{list(l.id, 'pj').map(c => row(`${c.title} · ${cnt(c, l.id)} ур.`, `learn.course.${c.id}`))}</div>}</div>)}
      <div className="my-1 border-t" />
      {row('Minna no Nihongo', 'learn.course.minna')}{row('Программа обучения', 'learn', 'HOT')}{row('Игры со словами', 'stub.vocabgames', 'NEW')}{row('Инструменты', 'tools')}
      <div className="my-1 border-t" />
      {row('Katoba Premium', 'premium', '✦')}{s.account ? <button key="logout" onClick={() => { setOpen(false); onLogout(); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"><span>Выход</span></button> : row('Вход / Регистрация', 'auth')}</div>}
  </div>;
}


function AccountDropdown({ onLogout }: { onLogout: () => void }) {
  const { s, go } = useApp();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return localStorage.getItem('katoba:theme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  const ref = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); accountButton.current?.focus(); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('touchstart', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('touchstart', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const navigate = (view: string) => { setOpen(false); go(view); };
  const changeTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try { localStorage.setItem('katoba:theme', next); } catch { /* theme remains active for this session */ }
    document.documentElement.setAttribute('data-theme', next);
  };
  if (!s.account) return <button type="button" onClick={() => go('auth')} className="katoba-btn-primary shrink-0 rounded-xl px-2.5 py-2 text-xs font-semibold sm:px-3 sm:text-sm">Войти</button>;
  const initial = s.account.name.trim().charAt(0).toUpperCase() || 'K';
  return <div ref={ref} className="relative min-w-0" onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <button ref={accountButton} type="button" aria-label="Открыть меню аккаунта" aria-expanded={open} onClick={() => setOpen(value => !value)}
      className="flex min-w-0 max-w-[8.5rem] items-center gap-1.5 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 sm:max-w-[12rem] sm:gap-2 sm:px-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-700 text-sm font-bold text-white sm:h-9 sm:w-9">{initial}</span>
      <span className="min-w-0 truncate text-xs font-semibold text-slate-800 sm:text-sm">{s.account.name}</span>
      <span aria-hidden="true" className="shrink-0 text-[10px] text-slate-500">{open ? '▲' : '▼'}</span>
    </button>
    {open && <div role="group" aria-label="Меню аккаунта" className="absolute right-0 top-full z-[130] mt-2 w-[min(calc(100vw-1rem),20rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl">
      <div className="border-b border-slate-100 px-4 py-3">
        <p className="truncate text-sm font-bold">{s.account.name}</p>
        <p className="truncate text-xs text-slate-500">{s.account.email}</p>
        <p className="mt-1 text-[11px] font-semibold text-slate-400">{s.account.premium ? (s.account.premiumLifetime ? 'Premium · бессрочно' : 'Premium активен') : 'Базовый аккаунт'}</p>
      </div>
      <div className="p-2">
        {([
          ['Мой профиль', 'profile'],
          ['Мой прогресс и история тестов', 'profile'],
          ['Умное повторение', 'review'],
          ['Инструменты', 'tools'],
          ['Настройки профиля', 'profile.settings'],
        ] as const).map(([label, view]) => <button key={label} type="button" onClick={() => navigate(view)} className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm hover:bg-slate-50">{label}</button>)}
      </div>
      <div className="border-t border-slate-100 p-2">
        <button type="button" onClick={() => navigate('premium')} className="flex w-full items-center justify-between rounded-xl bg-amber-50 px-3 py-2.5 text-left text-sm font-bold text-amber-800 hover:bg-amber-100">
          <span>✦ Katoba Premium</span><span aria-hidden="true">→</span>
        </button>
        <button type="button" role="switch" aria-checked={theme === 'dark'} onClick={changeTheme} className="mt-1 flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm hover:bg-slate-50">
          <span>Тёмная тема</span><span className={`relative h-5 w-9 rounded-full transition ${theme === 'dark' ? 'bg-rose-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${theme === 'dark' ? 'left-[18px]' : 'left-0.5'}`} /></span>
        </button>
        <button type="button" onClick={() => { setOpen(false); onLogout(); }} className="mt-1 flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50">Выйти из аккаунта</button>
      </div>
    </div>}
  </div>;
}

function Shell() {
  const [testBotMode, setTestBotMode] = useState(() => { try { return Boolean(sessionStorage.getItem('katoba:test-bot:active')); } catch { return false; } });
  const exitTestBot = () => {
    try {
      const pausedToken = sessionStorage.getItem('katoba:test-bot:paused-auth-token');
      if (pausedToken) localStorage.setItem('katoba:auth:token', pausedToken);
      sessionStorage.removeItem('katoba:test-bot:paused-auth-token');
      sessionStorage.removeItem('katoba:test-bot:active');
      sessionStorage.removeItem('katoba:route:last');
    } catch { /* best effort */ }
    setTestBotMode(false); window.location.hash = '#view=home'; window.location.reload();
  };
  useEffect(() => { try { document.documentElement.setAttribute('data-theme', localStorage.getItem('katoba:theme') === 'dark' ? 'dark' : 'light'); } catch { document.documentElement.setAttribute('data-theme', 'light'); } }, []);
  // Проверяем сохранённую авторизацию при запуске, а не только при открытии экрана входа.
  useEffect(() => {
    if (testBotMode) return;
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
  // Записываем просмотр маршрута отдельно от heartbeat, чтобы навигация не сбрасывала таймер активности.
  useEffect(() => {
    if (testBotMode || !s.account?.id) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) return;
    void fetch('/api/auth', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'activity-track', eventType: 'page_view', details: s.view.slice(0, 120) }) }).catch(() => { /* аналитика не должна мешать работе сайта */ });
  }, [testBotMode, s.account?.id, s.view]);
  useEffect(() => {
    if (testBotMode || !s.account?.id) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetch('/api/auth', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'activity-track', eventType: 'heartbeat' }) }).catch(() => { /* аналитика не должна мешать работе сайта */ });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [testBotMode, s.account?.id]);
  // The page editor unlock is scoped to the admin route; leaving the admin panel clears it.
  useEffect(() => { if (s.view.split('.')[0] !== 'admin') { try { sessionStorage.removeItem('katoba:admin:open'); } catch { /* best effort */ } } }, [s.view]);
  const [announcement, setAnnouncement] = useState<{ title: string; message: string } | null>(null);
  const [announcementHidden, setAnnouncementHidden] = useState(false);
  useEffect(() => {
    if (testBotMode) return;
    let alive = true;
    fetch('/api/announcement', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(result => {
      const item = result?.announcement;
      if (alive && item && typeof item.title === 'string' && typeof item.message === 'string') setAnnouncement({ title: item.title, message: item.message });
    }).catch(() => { /* оповещения необязательны для работы сайта */ });
    return () => { alive = false; };
  }, []);
  const logout = () => {
    if (testBotMode) { exitTestBot(); return; }
    try { localStorage.removeItem('katoba:auth:token'); } catch { /* браузерное хранилище недоступно */ }
    patch({ account: null });
    go('home');
  };
  /** Скрытые входы в админ-панель: семь быстрых нажатий на название сайта или адрес со словом #admin. Нигде не отображаются. */
  const logo = () => { const now = Date.now(); taps.current = [...taps.current.filter(x => now - x < 4000), now]; if (taps.current.length >= 7) { taps.current = []; go('admin'); } else go('home'); };
  useEffect(() => {
    const h = () => { if (location.hash.startsWith('#auth-reset=')) go('auth'); else if (location.hash.startsWith('#email-change=')) go('profile.settings'); else if (location.hash === '#admin') { go('admin'); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* запрещено средой */ } } else if (location.hash.startsWith('#view=')) { try { const view = decodeURIComponent(location.hash.slice(6)); if (view) go(view); } catch { go('home'); } } };
    h(); window.addEventListener('hashchange', h); window.addEventListener('popstate', h); return () => { window.removeEventListener('hashchange', h); window.removeEventListener('popstate', h); };
  }, []);
  const section = s.view.split('.')[0];
  const link = (id: string, ru: string) => <button key={id} aria-current={section === id ? 'page' : undefined} onClick={() => go(id)} className={`shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold transition xl:px-2.5 xl:text-sm ${section === id ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-600 hover:bg-white/60'}`}>{ru}</button>;
  return <><button type="button" className="katoba-skip-link" onClick={() => { const main = document.getElementById('katoba-main'); main?.focus(); main?.scrollIntoView(); }}>Перейти к содержимому</button><div className={`katoba-page min-h-screen bg-slate-50 text-slate-900 ${s.compact ? 'text-sm' : ''} ${s.view.split('.')[0] === 'admin' ? 'katoba-admin-route' : ''}`}>
    {testBotMode && <div role="status" className="sticky top-0 z-[200] flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-950 sm:text-sm"><span className="mr-auto">РЕЖИМ ТЕСТОВОГО БОТА · изменения не затрагивают реальные аккаунты</span><button type="button" onClick={exitTestBot} className="rounded-lg border border-amber-400 bg-white px-3 py-1.5">Завершить тест</button></div>}
    <header className={`sticky ${testBotMode ? "top-10" : "top-0"} z-10 border-b bg-white katoba-card`}><div className="mx-auto flex w-full max-w-screen-2xl flex-nowrap items-center gap-2 px-3 py-2 sm:px-4 xl:px-6">
      <button onClick={logo} className="min-w-0 shrink-0 text-base font-bold text-rose-600 sm:text-lg">Katoba <span className="hidden text-xs font-normal text-slate-400 sm:inline">かとば</span></button>
      <nav aria-label="Основная навигация" className="mx-1 hidden min-w-0 flex-1 flex-nowrap items-center justify-center gap-0.5 overflow-visible whitespace-nowrap rounded-xl bg-slate-100 p-1 lg:flex xl:mx-2 xl:gap-1">{TABS.map(t => link(t.id, t.ru))}{link('tools', 'Инструменты')}</nav>
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1 whitespace-nowrap sm:gap-2">
        <button type="button" onClick={() => go('premium')} title={s.account?.premium ? 'Premium активен' : 'Открыть Katoba Premium'} className="shrink-0 rounded-xl border border-amber-300 bg-gradient-to-r from-amber-50 to-yellow-100 px-2 py-2 text-[10px] font-extrabold text-amber-800 shadow-sm transition hover:from-amber-100 hover:to-yellow-200 sm:px-3 sm:text-xs">♛ <span>Premium</span></button>
        <AccountDropdown onLogout={logout} />
        <div className="shrink-0"><Menu onLogout={logout} /></div>
      </div></div></header>
    <main id="katoba-main" tabIndex={-1} className="mx-auto max-w-5xl px-4 pb-16 pt-6">{announcement && !announcementHidden && <section role="status" className="mb-5 flex flex-wrap items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><div className="min-w-0 flex-1"><h2 className="font-bold">{announcement.title}</h2><p className="mt-1 whitespace-pre-wrap text-sm">{announcement.message}</p></div><button type="button" className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold hover:bg-amber-100" onClick={() => setAnnouncementHidden(true)}>Скрыть</button></section>}<Router /></main>
    <Footer />
    <PageEditor pageKey={s.view || 'home'} />
    <nav aria-label="Основная навигация" className="fixed inset-x-2 z-40 flex gap-1 rounded-2xl border bg-white p-1.5 shadow-lg md:hidden" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}>{TABS.map(t => <button key={t.id} aria-current={section === t.id ? 'page' : undefined} onClick={() => go(t.id)} className={`min-w-0 flex-1 rounded-xl px-0.5 py-2.5 text-[11px] font-semibold transition sm:text-[13px] ${section === t.id ? 'bg-rose-600 text-white shadow' : 'text-slate-600 active:bg-slate-100'}`}>{t.ru}</button>)}</nav>
  </div></>;
}
export default function App() { return <Provider><ContentProvider><Shell /></ContentProvider></Provider>; }
