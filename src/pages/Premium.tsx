import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { Btn, Card, H } from '../components/ui';

const benefits = [
  { title: 'Пробные экзамены JLPT', description: 'Расширенный формат подготовки и больше возможностей для тренировки.' },
  { title: 'Персональная аналитика слабых мест', description: 'Группировка ошибок по JLPT-уровням и разделам, а также средний результат последних 10 попыток.' },
  { title: 'Умное повторение', description: 'Расширенная работа с карточками и повторением изученного.' },
  { title: 'Подробная история обучения', description: 'Архив результатов доступен всем; Premium добавляет аналитическую сводку и динамику последних попыток.' },
  { title: 'Учебный режим без рекламы', description: 'Более спокойная среда для занятий.' },
  { title: 'Расширенные объяснения', description: 'Дополнительные советы и разбор причин, почему альтернативные ответы неверны, в сохранённом разборе ошибок.' },
];
const plans = [
  { id: 'monthly', title: '30 дней', detail: 'Разовый платёж · 30 дней доступа', marker: 'Для подготовки к ближайшему экзамену' },
  { id: 'yearly', title: '1 год', detail: 'Разовый платёж · 365 дней доступа', marker: 'Выгодный план на весь учебный год' },
  { id: 'lifetime', title: 'Навсегда', detail: 'Один платёж · бессрочный доступ', marker: 'Для долгого пути от N5 до N1' },
] as const;

export default function Premium() {
  const { s, go, patch } = useApp();
  const active = s.account?.premium === true;
  const until = s.account?.premiumUntil;
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const paymentState = new URLSearchParams(window.location.search).get('payment');
  const refreshPremium = async (showError = true) => {
    try {
      const token = localStorage.getItem('katoba:auth:token') || '';
      if (!token) throw new Error('Сессия не найдена. Войдите в аккаунт заново.');
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'session' }), cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.user) throw new Error(result.error || 'Не удалось проверить статус Premium.');
      patch({ ...(result.profile && typeof result.profile === 'object' ? result.profile : {}), account: result.user });
      setError('');
      return true;
    } catch (e) { if (showError) setError(e instanceof Error ? e.message : 'Не удалось проверить статус Premium.'); return false; }
  };
  useEffect(() => {
    if (paymentState !== 'success' || !s.account) return;
    let attempts = 0;
    let stopped = false;
    const check = async () => { if (stopped) return; attempts += 1; await refreshPremium(false); if (attempts >= 12) { clearInterval(interval); setLoading(null); } };
    const interval = window.setInterval(check, 5000);
    void check();
    return () => { stopped = true; clearInterval(interval); };
  }, [paymentState, s.account?.email]);
  const checkout = async (plan: string) => {
    if (!s.account) { go('auth'); return; }
    setLoading(plan); setError('');
    try {
      const token = localStorage.getItem('katoba:auth:token') || '';
      if (!token) throw new Error('Сессия не найдена. Войдите в аккаунт заново.');
      const response = await fetch('/api/billing/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ plan }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Не удалось создать платёж.');
      if (typeof result.url !== 'string' || !result.url.startsWith('https://checkout.stripe.com/')) throw new Error('Платёжная ссылка не прошла проверку.');
      window.location.assign(result.url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка оплаты.'); setLoading(null); }
  };
  return <div className="space-y-6">
    {paymentState === 'success' && <Card className="border-emerald-200 bg-emerald-50"><p className="font-bold text-emerald-800">Платёж отправлен на подтверждение</p><p className="mt-1 text-sm text-emerald-700">Проверяем подтверждение Stripe автоматически. Если статус не изменился, нажмите кнопку проверки ниже.</p>{s.account && <button type="button" onClick={() => void refreshPremium()} className="mt-3 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">Проверить статус Premium</button>}</Card>}
    {paymentState === 'cancelled' && <Card className="border-slate-200 bg-slate-50"><p className="font-semibold">Оплата отменена</p><p className="mt-1 text-sm text-slate-600">Списания не произошло. Можно выбрать тариф ещё раз.</p></Card>}
    <Card className="overflow-hidden border-amber-200 bg-gradient-to-br from-amber-50 via-white to-rose-50">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Расширенная подготовка</p><h1 className="mt-2 text-3xl font-extrabold text-slate-900">Katoba <span className="text-amber-600">Premium ✦</span></h1><p className="mt-2 max-w-xl text-sm text-slate-600">Больше инструментов для системной подготовки к JLPT — от пробных экзаменов до анализа прогресса.</p></div>
        <span className={active ? 'rounded-full border border-amber-300 bg-amber-100 px-3 py-1.5 text-sm font-bold text-amber-800' : 'rounded-full border bg-white px-3 py-1.5 text-sm font-semibold text-slate-600'}>{active ? 'Premium активен' : 'Базовый доступ'}</span>
      </div>
      {active && <div className="mt-4 rounded-xl border border-amber-200 bg-white/80 p-3 text-sm text-slate-700">{s.account?.premiumLifetime ? 'Ваш Premium доступ бессрочный.' : until ? `Подписка активна до ${new Date(until * 1000).toLocaleDateString('ru-RU')}.` : 'Ваш Premium статус активен.'}</div>}
      <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={() => go(s.account ? 'profile' : 'auth')}>{s.account ? 'Вернуться в профиль' : 'Войти в аккаунт'} →</Btn><Btn kind="ghost" onClick={() => go('practice')}>К практике</Btn></div>
    </Card>
    <section><H sub="Выберите период доступа">Тарифы Katoba Premium</H><div className="grid gap-3 md:grid-cols-3">{plans.map((plan, index) => <Card key={plan.id} className={index === 1 ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200'}><p className="text-xs font-bold uppercase tracking-wide text-amber-700">{plan.marker}</p><h2 className="mt-2 text-xl font-extrabold">{plan.title}</h2><p className="mt-1 text-sm text-slate-600">{plan.detail}</p><button type="button" disabled={loading !== null} onClick={() => checkout(plan.id)} className="mt-4 w-full rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60">{loading === plan.id ? 'Переходим к оплате…' : s.account ? 'Оплатить через Stripe' : 'Войти и продолжить'}</button></Card>)}</div><p className="mt-3 text-xs text-slate-500">Оплата разовая, автоматическое продление не включено. Цена и валюта показываются на защищённой странице Stripe и задаются администратором платежей.</p>{error && <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}</section>
    <section><H sub="Возможности расширенного доступа">Что входит в Premium</H><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{benefits.map((item, index) => <Card key={item.title} className="border-amber-100"><div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 font-bold text-amber-700">{['試','分析','復','記','✦','解'][index]}</div><h2 className="font-bold">{item.title}</h2><p className="mt-1 text-sm text-slate-600">{item.description}</p></Card>)}</div></section>
    <Card><H sub="Оплата и безопасность">Как активируется Premium</H><p className="text-sm leading-6 text-slate-600">Платёж обрабатывает Stripe. Katoba активирует доступ только после подписанного серверного уведомления о завершённой оплате. Тарифы подключаются к Stripe Price ID в настройках Cloudflare Worker. Если платёжная конфигурация ещё не задана, кнопка сообщит об этом, а списания не будет.</p>{!active && <p className="mt-3 text-sm text-slate-600">{s.account ? 'После подтверждения оплаты статус появится в профиле.' : 'Войдите в аккаунт, чтобы купить Premium.'}</p>}</Card>
  </div>;
}
