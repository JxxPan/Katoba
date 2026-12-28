import { useEffect, useRef, useState } from 'react';
import { LevelId, SECTIONS, SKILLS } from '../data/catalog';
import { GOOGLE_CLIENT_ID } from '../config';
import { bestStreakOf, iso, nextExam, streakOf, useApp } from '../store';
import { useContent } from '../contentStore';
import { Btn, Card, EmptyState, H } from '../components/ui';


export default function Profile() {
  const { levels: LEVELS, exam, questions } = useContent();
  const { s, patch, go, reset } = useApp(); const [ask, setAsk] = useState(false); const [googleLinkMessage, setGoogleLinkMessage] = useState(''); const [googleLinkError, setGoogleLinkError] = useState(''); const googleLinkRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => { try { return localStorage.getItem('katoba:theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } });
  const changeTheme = (next: 'light' | 'dark') => { setTheme(next); try { localStorage.setItem('katoba:theme', next); } catch { /* Выбор темы остаётся в текущем сеансе. */ } document.documentElement.setAttribute('data-theme', next); };
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  useEffect(() => {
    if (!s.account || !googleLinkRef.current) return;
    let alive = true;
    const container = googleLinkRef.current;
    container.replaceChildren();
    const loadGoogle = () => new Promise<any>((resolve, reject) => {
      const w = window as any;
      if (w.google?.accounts?.id) return resolve(w.google);
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
      script.onload = () => w.google?.accounts?.id ? resolve(w.google) : reject(new Error('Google SDK unavailable'));
      script.onerror = () => reject(new Error('Google SDK load failed'));
      document.head.appendChild(script);
    });
    loadGoogle().then(g => {
      if (!alive || !container) return;
      g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async (response: any) => {
        if (!response?.credential) { setGoogleLinkError('Google не вернул токен авторизации.'); return; }
        let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* storage disabled */ }
        if (!token) { setGoogleLinkError('Сессия Katoba не найдена. Войдите повторно.'); return; }
        setGoogleLinkError(''); setGoogleLinkMessage('');
        try {
          const res = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'google-link', credential: response.credential }) });
          const result = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(result.error || `Ошибка сервера (${res.status}).`);
          setGoogleLinkMessage('Google успешно привязан. Теперь можно входить через Google.');
        } catch (e: any) { setGoogleLinkError(e?.message || 'Не удалось привязать Google.'); }
      } });
      g.accounts.id.renderButton(container, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', width: Math.min(360, container.clientWidth || 360) });
    }).catch(() => { if (alive) setGoogleLinkError('Не удалось загрузить Google Sign-In. Проверьте подключение.'); });
    return () => { alive = false; container.replaceChildren(); };
  }, [s.account]);
  const today = iso(new Date()); const due = s.review.filter(r => r.due <= today).length; const done = s.reviewed[today] ?? 0;
  const mine = s.attempts.filter(a => a.level === s.level); const avg = mine.length ? Math.round(mine.reduce((a, t) => a + t.score / t.total, 0) / mine.length * 100) : null;
  const xp = s.attempts.reduce((a, t) => a + t.score * 10, 0) + Object.values(s.reviewed).reduce((a, n) => a + n, 0) * 2;
  const left = Math.ceil((nextExam(new Date(), exam).getTime() - Date.now()) / 864e5); const lv = LEVELS.find(l => l.id === s.level)!;
  const next = s.attempts.length === 0 ? { t: `Пройдите пробный тест ${s.level}`, d: 'Начните с малого, чтобы понять, где вы сейчас.', b: 'К практике', to: 'practice' } : s.mistakes.length ? { t: 'Разберите ошибки', d: `В работе ошибок: ${s.mistakes.length}.`, b: 'Работа над ошибками', to: 'review.mistakes' } : { t: 'Повторите карточки', d: 'Повторение перед забыванием закрепляет слова надолго.', b: 'К повторению', to: 'review' };
  const weakAreas = s.mistakes.reduce((acc, mistake) => { const question = questions.find(q => q.id === mistake.questionId); const section = question?.section ?? 'unknown'; const level = question?.level ?? s.level; const key = level + '|' + section; acc[key] = (acc[key] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const weakAreaRows = Object.entries(weakAreas).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const recentAttempts = [...s.attempts].filter(a => a.total > 0).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  const recentAverage = recentAttempts.length ? Math.round(recentAttempts.reduce((sum, a) => sum + a.score / a.total * 100, 0) / recentAttempts.length) : null;
  const box = (t: string, v: string | number, d: string) => <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">{t}</div><div className="text-xl font-bold">{v}</div><div className="text-xs text-slate-500">{d}</div></div>;
  const scroll = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  return <div className="space-y-6">
    <Card className="bg-gradient-to-br from-rose-50 to-white"><p className="text-xs font-semibold text-rose-600">Ваш партнёр по JLPT</p><h1 className="text-2xl font-bold">Продолжаем!</h1><p className="text-sm text-slate-600">Маленькие шаги каждый день дают результат.</p>
      <div className="mt-4 rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">ДАЛЬШЕ ПО ПЛАНУ</p><p className="font-semibold">{next.t}</p><p className="text-sm text-slate-500">{next.d}</p><Btn className="mt-3" onClick={() => go(next.to)}>{next.b} →</Btn></div></Card>
    <div className="grid gap-4 md:grid-cols-2">
      <Card><H sub="Повторение до того, как забудете">Повторение сегодня</H><div className="grid grid-cols-2 gap-3">{box('К повторению', due, 'карточек')}{box('Серия', `🔥 ${streakOf(s.days)}`, 'дн. подряд')}</div><Btn className="mt-3" onClick={() => go('review')}>Начать повторение →</Btn></Card>
      <Card><H sub="Ваша цель">Цель и экзамен</H><div className="grid grid-cols-2 gap-3">{box('Уровень', s.level, lv.ru)}{box('До экзамена JLPT', Math.max(left, 0), 'дн.')}</div>
        <p className="mt-2 text-xs text-slate-500">Средний результат тестов {s.level}: {avg === null ? 'тестов пока нет' : `${avg}%`}</p><Btn kind="ghost" className="mt-2" onClick={() => scroll('settings')}>Изменить</Btn></Card>
      <Card><H sub="Smart Review">Умное повторение</H><p className="text-sm">Повторено сегодня: {done} / {s.account?.premium ? '∞' : '20'}</p>{!s.account?.premium && <div className="mt-2 h-2 overflow-hidden rounded bg-slate-100"><div className="h-2 bg-rose-500" style={{ width: `${Math.min(done / 20, 1) * 100}%` }} /></div>}{!s.account?.premium && done >= 15 && <p className="mt-2 text-xs text-amber-700">Осталось {Math.max(20-done,0)} карточек в бесплатном дневном лимите.</p>}<Btn className="mt-3" onClick={() => go('review')}>Начать повторение →</Btn></Card>
      <Card><H sub="Проходная граница — 60%">Расстояние до 60%</H>{avg === null ? <p className="text-sm text-slate-500">Пройдите один тест, чтобы увидеть, сколько осталось до 60%.</p> : <p className="text-sm">Ваш средний результат: <b>{avg}%</b>. {avg >= 60 ? 'Вы выше границы.' : `До границы не хватает ${60 - avg}%.`}</p>}<Btn className="mt-3" onClick={() => go('practice')}>Пройти тест</Btn></Card></div>
    <Card><H sub="Импульс обучения">Статистика</H><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{box('Серия', streakOf(s.days), 'дн.')}{box('Лучшая серия', bestStreakOf(s.days), 'дн.')}{box('Дней занятий', s.days.length, 'всего')}{box('Опыт (XP)', xp, 'с начала занятий')}</div>
      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4"><Btn kind="ghost" onClick={() => go('review.mistakes')}>Ошибки · {s.mistakes.length}</Btn><Btn kind="ghost" onClick={() => go('review.mistakes')}>Слабые места</Btn><Btn kind="ghost" onClick={() => go('practice.run.study')}>Тренировка слабых мест</Btn></div></Card>
    <Card className={s.account?.premium ? 'border-amber-300 bg-gradient-to-br from-amber-50 to-white' : ''}><H sub="Аналитика по сохранённым результатам">{s.account?.premium ? 'Premium · Слабые места и динамика' : 'Аналитика Premium'}</H>{s.account?.premium ? <><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Средний результат последних 10 попыток</p><p className="mt-1 text-2xl font-bold">{recentAverage === null ? '—' : recentAverage + '%'}</p><p className="text-xs text-slate-500">{recentAttempts.length} сохранённых попыток в выборке</p></div><div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Ошибки в журнале</p><p className="mt-1 text-2xl font-bold">{s.mistakes.length}</p><p className="text-xs text-slate-500">Ошибки сгруппированы по уровню и разделу</p></div></div><div className="mt-3"><p className="mb-2 text-sm font-semibold">Топ слабых областей</p>{weakAreaRows.length ? <ul className="space-y-2">{weakAreaRows.map(([key, count]) => { const [level, section] = key.split('|'); return <li key={key} className="flex items-center justify-between gap-3 rounded-lg border bg-white px-3 py-2 text-sm"><span>{level} · {SECTIONS[section]?.ru ?? section}</span><b>{count} {count === 1 ? 'ошибка' : 'ошибок'}</b></li>; })}</ul> : <p className="text-sm text-slate-500">Пока нет сохранённых ошибок. Пройдите практику, чтобы сформировать персональную аналитику.</p>}</div><Btn className="mt-3" onClick={() => go('review.mistakes')}>Разобрать журнал ошибок →</Btn></> : <><p className="text-sm text-slate-600">Premium показывает распределение ошибок по уровню и разделам, а также средний результат последних попыток. Базовые статистика и журнал ошибок остаются доступны.</p><Btn className="mt-3" onClick={() => go('premium')}>Открыть аналитические инструменты ✦</Btn></>}</Card>
    <Card><H sub="Материалы для подготовки">Учебный контент</H><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{SKILLS.filter(k => ['vocab', 'grammar', 'reading', 'listening'].includes(k.id)).map(k => <Btn key={k.id} kind="ghost" onClick={() => go(`learn.skill.${k.id}`)}>{k.ru}</Btn>)}</div></Card>
    {s.account && <Card><H sub="Безопасность аккаунта">Привязка Google</H><p className="mb-3 text-sm text-slate-600">Привяжите Google с тем же подтверждённым email, что указан в Katoba. Прогресс, роль и Premium останутся в текущем аккаунте.</p><div className="flex justify-center"><div ref={googleLinkRef} className="min-h-10 max-w-full" /></div>{googleLinkError && <p role="alert" className="mt-3 text-sm text-rose-600">{googleLinkError}</p>}{googleLinkMessage && <p role="status" className="mt-3 text-sm text-emerald-700">{googleLinkMessage}</p>}</Card>}
    <Card className="scroll-mt-20"><div id="settings"><H sub="Сохраняется в браузере">Настройки и цель</H></div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Целевой уровень<select value={s.level} onChange={e => patch({ level: e.target.value as LevelId })} className="mt-1 block w-full rounded-lg border px-3 py-2">{LEVELS.map(l => <option key={l.id} value={l.id}>{l.id} — {l.ru}</option>)}</select></label></div>
      <div className="mt-3 space-y-3 text-sm">
        <button type="button" role="switch" aria-checked={theme === 'dark'} onClick={() => changeTheme(theme === 'light' ? 'dark' : 'light')} className="katoba-theme-switch flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left"><span><b>Тема оформления</b><br /><span className="text-slate-500">{theme === 'light' ? 'Светлая тема включена' : 'Тёмная тема включена'}</span></span><span className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${theme === 'dark' ? 'bg-rose-600' : 'bg-slate-300'}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${theme === 'dark' ? 'translate-x-5' : ''}`} /></span></button>
        <button role="switch" aria-checked={s.furigana} onClick={() => patch({ furigana: !s.furigana })} className="flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left"><span><b>Фуригана</b><br /><span className="text-slate-500">Чтение кана над иероглифами в уроках</span></span>
          <span className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${s.furigana ? 'bg-rose-600' : 'bg-slate-300'}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${s.furigana ? 'translate-x-5' : ''}`} /></span></button>
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.compact} onChange={e => patch({ compact: e.target.checked })} /> Компактный вид</label></div></Card>
    <Card><H>История попыток</H>{s.attempts.length === 0 ? <EmptyState title="Попыток пока нет" action={<Btn onClick={() => go('practice')}>Пройти тест</Btn>} />
      : <ul className="space-y-2 text-sm">{s.attempts.map(a => <li key={a.id} className="flex justify-between rounded-lg border p-3"><span>JLPT {a.level} · {a.mode}</span><b>{a.score}/{a.total}</b></li>)}</ul>}</Card>
    <Card className={s.account?.premium ? 'border-amber-300 bg-gradient-to-br from-amber-50 to-white' : ''}><div className="flex flex-wrap items-center gap-2"><H sub="Расширенный режим">Katoba Premium</H>{s.account?.premium && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">✦ Premium активен</span>}</div><p className="mb-3 text-sm text-slate-600">{s.account?.premium ? (s.account.premiumLifetime ? 'Ваш доступ действует бессрочно.' : s.account.premiumUntil ? `Доступ действует до ${new Date(s.account.premiumUntil * 1000).toLocaleDateString('ru-RU')}.` : 'Расширенные возможности доступны вашему аккаунту.') : 'Откройте расширенные инструменты подготовки к JLPT и повторения.'}</p><div className="grid gap-3 md:grid-cols-3">{['Полные пробные экзамены', 'Подробный анализ слабых мест', 'Расширенное умное повторение'].map(t => <div key={t} className="rounded-xl border border-amber-200 bg-white p-4 text-sm"><span className="mr-2 text-amber-600">✦</span>{t}</div>)}</div><Btn className="mt-4" onClick={() => go('premium')}>{s.account?.premium ? 'Подробнее о Premium →' : 'Открыть Premium →'}</Btn></Card>
    <div className="flex flex-wrap gap-2">{s.account ? <Btn kind="ghost" onClick={() => { try { localStorage.removeItem('katoba:auth:token'); } catch { /* storage disabled */ } patch({ account: null }); go('auth'); }}>Выйти из аккаунта</Btn> : <Btn onClick={() => go('auth')}>Войти / Регистрация</Btn>}<Btn kind="ghost" onClick={() => go('tools')}>Инструменты</Btn>
      {ask ? <><span className="self-center text-sm">Удалить весь прогресс?</span><Btn onClick={() => { reset(); setAsk(false); go('home'); }}>Да, удалить</Btn><Btn kind="ghost" onClick={() => setAsk(false)}>Отмена</Btn></> : <Btn kind="ghost" onClick={() => setAsk(true)}>Сбросить прогресс</Btn>}</div>
  </div>;
}
