import { useCallback, useState } from 'react';

type InsightUser = { id: string; email: string; name: string; role: string; premium: boolean; premium_until?: number | null; premium_lifetime?: number };
type Check = { label: string; status: 'ok' | 'warning' | 'error'; detail: string };

const token = () => { try { return localStorage.getItem('katoba:auth:token') || ''; } catch { return ''; } };
const adminUsers = async () => {
  const auth = token();
  if (!auth) throw new Error('Войдите под аккаунтом администратора.');
  const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: JSON.stringify({ action: 'admin-users-list' }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
  return Array.isArray(result.users) ? result.users as InsightUser[] : [];
};

export default function AdminInsights({ mode }: { mode: 'analytics' | 'diagnostics' }) {
  const [users, setUsers] = useState<InsightUser[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [status, setStatus] = useState('Нажмите «Обновить», чтобы получить актуальные данные.');
  const [busy, setBusy] = useState(false);
  const refreshAnalytics = useCallback(async () => {
    setBusy(true); setStatus('Получаем статистику аккаунтов из D1…');
    try {
      const rows = await adminUsers(); setUsers(rows);
      setStatus(`Статистика обновлена: ${rows.length} аккаунтов получено с сервера.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось получить статистику.'); }
    finally { setBusy(false); }
  }, []);
  const runDiagnostics = useCallback(async () => {
    setBusy(true); setStatus('Проверяем доступные API Katoba…');
    const results: Check[] = [];
    const checkGet = async (label: string, url: string) => {
      try {
        const response = await fetch(url, { method: 'GET', cache: 'no-store' });
        const body = await response.json().catch(() => ({}));
        results.push({ label, status: response.ok ? 'ok' : response.status === 503 ? 'warning' : 'error', detail: response.ok ? `HTTP ${response.status} · ответ получен` : `HTTP ${response.status} · ${body.error || response.statusText || 'ошибка'}` });
      } catch (e) { results.push({ label, status: 'error', detail: e instanceof Error ? e.message : 'Сетевой сбой' }); }
    };
    await checkGet('API опубликованного контента / Cloudflare KV', '/api/content');
    await checkGet('API публичного объявления', '/api/announcement');
    try {
      const auth = token();
      if (!auth) results.push({ label: 'Авторизованный API администратора / D1', status: 'warning', detail: 'Не выполнена проверка: отсутствует токен сессии.' });
      else {
        const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: JSON.stringify({ action: 'admin-users-list' }) });
        const body = await response.json().catch(() => ({}));
        results.push({ label: 'Авторизованный API администратора / D1', status: response.ok ? 'ok' : response.status === 403 ? 'warning' : 'error', detail: response.ok ? `HTTP ${response.status} · пользователей: ${Array.isArray(body.users) ? body.users.length : 0}` : `HTTP ${response.status} · ${body.error || 'ошибка'}` });
      }
    } catch (e) { results.push({ label: 'Авторизованный API администратора / D1', status: 'error', detail: e instanceof Error ? e.message : 'Сетевой сбой' }); }
    setChecks(results);
    const failed = results.filter(x => x.status === 'error').length;
    const warn = results.filter(x => x.status === 'warning').length;
    setStatus(`Проверка завершена: ${results.length} проверок, ошибок ${failed}, предупреждений ${warn}. Stripe-тестовые платежи и защищённые KV-записи не выполнялись.`);
    setBusy(false);
  }, []);
  const activePremium = users.filter(u => u.premium).length;
  const admins = users.filter(u => u.role === 'администратор').length;
  const editors = users.filter(u => u.role === 'редактор').length;
  const students = users.filter(u => u.role === 'ученик').length;
  const statusClass = (s: Check['status']) => s === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : s === 'warning' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-rose-200 bg-rose-50 text-rose-800';
  return <div className="space-y-4">
    <section className="katoba-admin-panel">
      <header><span className="katoba-admin-panel-icon">{mode === 'analytics' ? '▥' : '✓'}</span><h3>{mode === 'analytics' ? 'Аналитика аккаунтов' : 'Диагностика системы'}</h3><button className="ml-auto rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold" onClick={() => void (mode === 'analytics' ? refreshAnalytics() : runDiagnostics())} disabled={busy}>{busy ? 'Проверяем…' : 'Обновить'}</button></header>
      <p className="text-sm text-stone-600">{status}</p>
      {mode === 'analytics' ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[['Всего аккаунтов',users.length],['Premium активен',activePremium],['Администраторы',admins],['Редакторы',editors],['Ученики',students]].map(([label,value]) => <div key={String(label)} className="rounded-2xl border border-stone-200 bg-white p-4"><span className="text-xs text-stone-500">{label}</span><strong className="mt-1 block text-2xl">{value}</strong></div>)}
        <p className="col-span-full text-xs text-stone-500">Данные получены из API пользователей D1. Метрики ежедневной активности, завершения уроков и Stripe-конверсии не включены, поскольку их источник/агрегация ещё не предоставлены API.</p>
      </div> : <div className="space-y-2">{checks.map((check) => <article key={check.label} className={`rounded-xl border p-3 ${statusClass(check.status)}`}><div className="flex flex-wrap items-center gap-2"><b className="mr-auto">{check.label}</b><span className="text-xs font-bold uppercase">{check.status === 'ok' ? 'Работает' : check.status === 'warning' ? 'Предупреждение' : 'Ошибка'}</span></div><p className="mt-1 text-sm">{check.detail}</p></article>)}</div>}
    </section>
  </div>;
}
