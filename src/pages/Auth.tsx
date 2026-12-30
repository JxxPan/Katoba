import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { useApp } from '../store';
import { INIT } from '../storage';
import { Btn, Card } from '../components/ui';

const TOKEN_KEY = 'katoba:auth:token';
type AuthResult = { token: string; user: { id: string; name: string; email: string; role?: string; premium?: boolean; premiumUntil?: number | null; premiumLifetime?: boolean; googleLinked?: boolean; hasPassword?: boolean }; profile?: any; created?: boolean };
async function api(action: string, values: Record<string, unknown> = {}, token = ''): Promise<any> {
  const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ action, ...values }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Ошибка сервера (${response.status}).`);
  return result;
}
function loadGoogle(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any; if (w.google?.accounts?.id) return resolve(w.google);
    const script = document.createElement('script'); script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
    script.onload = () => w.google ? resolve(w.google) : reject(new Error('Google SDK unavailable')); script.onerror = () => reject(new Error('Google SDK load failed')); document.head.appendChild(script);
  });
}
function applyAuth(result: AuthResult, patch: (p: any) => void, localProfile: any) {
  try { localStorage.setItem(TOKEN_KEY, result.token); } catch { /* browser storage may be disabled */ }
  const profile = result.profile && typeof result.profile === 'object' ? result.profile : result.created ? localProfile : { ...INIT, view: localProfile.view, tab: localProfile.tab };
  patch({ ...profile, account: { id: result.user.id, name: result.user.name, email: result.user.email, role: result.user.role, premium: result.user.premium, premiumUntil: result.user.premiumUntil, premiumLifetime: result.user.premiumLifetime, googleLinked: result.user.googleLinked, hasPassword: result.user.hasPassword } });
}
export default function Auth() {
  const { s, patch, go } = useApp(); const [mode, setMode] = useState<'in' | 'up' | 'reset-request' | 'reset-confirm'>('in'); const [resetToken, setResetToken] = useState(''); const [resetPassword, setResetPassword] = useState(''); const [notice, setNotice] = useState('');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [checking, setChecking] = useState(true); const googleButtonRef = useRef<HTMLDivElement>(null); const profileRef = useRef(s); profileRef.current = s;
  async function requestReset() {
    setBusy(true); setErr(''); setNotice('');
    try { const result = await api('password-reset-request', { email: email.trim() }); setNotice(result.message || 'Проверьте почту: если аккаунт найден, письмо отправлено.'); }
    catch (e: any) { setErr(e?.message || 'Не удалось отправить письмо.'); }
    finally { setBusy(false); }
  }
  async function confirmReset() {
    if (resetPassword.length < 8) return setErr('Пароль должен содержать не менее 8 символов.');
    setBusy(true); setErr(''); setNotice('');
    try { const result = await api('password-reset-confirm', { token: resetToken, password: resetPassword }); setNotice(result.message || 'Пароль изменён.'); setResetPassword(''); setMode('in'); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignored */ } }
    catch (e: any) { setErr(e?.message || 'Не удалось изменить пароль.'); }
    finally { setBusy(false); }
  }
  const up = mode === 'up'; const field = 'mt-1 block w-full rounded-lg border px-3 py-2';
  const submitEmail = () => mode === 'reset-request' ? requestReset() : submit();
  const onEnter = (action: () => void) => (e: { key: string; nativeEvent: { isComposing: boolean; keyCode: number }; preventDefault: () => void }) => { if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || busy) return; e.preventDefault(); action(); };
  useEffect(() => { const hash = location.hash; if (hash.startsWith('#auth-reset=')) { setResetToken(decodeURIComponent(hash.slice('#auth-reset='.length))); setMode('reset-confirm'); } }, []);
  useEffect(() => {
    let alive = true;
    (async () => {
      let token = ''; try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* storage disabled */ }
      if (token) {
        try { const result = await api('session', {}, token); if (alive) patch({ ...(result.profile && typeof result.profile === 'object' ? result.profile : { ...INIT, view: s.view, tab: s.tab }), account: result.user }); }
        catch { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignored */ } if (alive) patch({ account: null }); }
      } else if (s.account && alive) patch({ account: null });
      if (alive) setChecking(false);
    })();
    return () => { alive = false; };
  }, []);
  async function submit() {
    if (up && name.trim().length < 2) return setErr('Введите имя (не менее 2 символов).');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErr('Введите корректный адрес почты.');
    if (pw.length < 8) return setErr('Пароль должен содержать не менее 8 символов.');
    setBusy(true); setErr('');
    try { const { account: _account, ...localProfile } = s; const result = await api(up ? 'register' : 'login', up ? { name: name.trim(), email: email.trim(), password: pw, profile: localProfile } : { email: email.trim(), password: pw }); applyAuth(result, patch, localProfile); setPw(''); go('profile'); }
    catch (e: any) { setErr(e?.message || 'Не удалось выполнить вход.'); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (checking || s.account || (mode !== 'in' && mode !== 'up') || !googleButtonRef.current) return;
    if (!GOOGLE_CLIENT_ID) { setErr('Google OAuth не настроен: отсутствует Client ID.'); return; }
    let alive = true;
    googleButtonRef.current.replaceChildren();
    loadGoogle().then(g => {
      if (!alive || !googleButtonRef.current) return;
      g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async (credentialResponse: any) => {
        if (!credentialResponse?.credential) { setErr('Google не вернул токен авторизации.'); return; }
        setBusy(true); setErr('');
        try {
          const { account: _account, ...localProfile } = profileRef.current;
          const result = await api('google', { credential: credentialResponse.credential, profile: localProfile });
          applyAuth(result, patch, localProfile); go('profile');
        } catch (e: any) { setErr(e?.message || 'Не удалось войти через Google.'); }
        finally { setBusy(false); }
      } });
      g.accounts.id.renderButton(googleButtonRef.current, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', logo_alignment: 'left', width: Math.min(360, googleButtonRef.current.clientWidth || 360) });
    }).catch(() => { if (alive) setErr('Не удалось загрузить Google Sign-In. Проверьте подключение и блокировку сторонних скриптов.'); });
    return () => { alive = false; googleButtonRef.current?.replaceChildren(); };
  }, [checking, mode, s.account, patch, go]);
  const switchMode = (m: 'in' | 'up') => { setMode(m); setErr(''); };
  async function logout() {
    let token = '';
    try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* storage disabled */ }
    try { if (token) await api('logout', {}, token); }
    catch { /* Always clear the local session even if the network is unavailable. */ }
    finally {
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignored */ }
      patch({ account: null }); setErr('');
    }
  }
  if (checking) return <Card className="mx-auto max-w-md"><p className="text-sm text-slate-500">Проверяем сессию…</p></Card>;
  if (mode === 'reset-request') return <div className="mx-auto max-w-md"><Card><h1 className="text-2xl font-bold">Восстановление пароля</h1><p className="mt-2 text-sm text-slate-500">Укажите email, связанный с аккаунтом. Мы отправим ссылку для создания нового пароля.</p><label className="mt-4 block text-sm">Адрес почты<input autoComplete="email" type="email" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={onEnter(submitEmail)} placeholder="you@example.com" className={field} /></label>{err && <p role="alert" className="mt-3 text-sm text-rose-600">{err}</p>}{notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}<Btn className="mt-4 w-full" onClick={requestReset} disabled={busy}>{busy ? 'Отправляем…' : 'Отправить ссылку'}</Btn><Btn kind="ghost" className="mt-2 w-full" onClick={() => { setMode('in'); setErr(''); setNotice(''); }}>Вернуться ко входу</Btn></Card></div>;
  if (mode === 'reset-confirm') return <div className="mx-auto max-w-md"><Card><h1 className="text-2xl font-bold">Новый пароль</h1><p className="mt-2 text-sm text-slate-500">Ссылка действительна 30 минут. Создайте новый пароль.</p><label className="mt-4 block text-sm">Новый пароль<input autoComplete="new-password" type="password" value={resetPassword} onChange={e => setResetPassword(e.target.value)} onKeyDown={onEnter(confirmReset)} placeholder="не менее 8 символов" className={field} /></label>{err && <p role="alert" className="mt-3 text-sm text-rose-600">{err}</p>}{notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}<Btn className="mt-4 w-full" onClick={confirmReset} disabled={busy}>{busy ? 'Сохраняем…' : 'Изменить пароль'}</Btn></Card></div>;
  if (s.account) return <Card className="mx-auto max-w-md"><h1 className="text-xl font-bold">Вы вошли как {s.account.name}</h1><p className="mb-4 text-sm text-slate-500">{s.account.email}</p>
    <div className="flex gap-2"><Btn onClick={() => go('profile')}>В профиль</Btn><Btn kind="ghost" onClick={logout}>Выйти</Btn></div></Card>;
  return <div className="mx-auto max-w-md"><Card>
    <h1 className="text-2xl font-bold">{up ? 'Регистрация' : 'Вход'}</h1>
    <div className="mt-4 space-y-3">
      {up && <label className="block text-sm">Ваше имя<input autoComplete="name" value={name} onChange={e => setName(e.target.value)} onKeyDown={onEnter(submit)} placeholder="Ямада Таро" className={field} /></label>}
      <label className="block text-sm">Адрес почты<input autoComplete="email" type="email" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={onEnter(submitEmail)} placeholder="you@example.com" className={field} /></label>
      <label className="block text-sm">Пароль<input autoComplete={up ? 'new-password' : 'current-password'} type="password" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={onEnter(submit)} placeholder="не менее 8 символов" className={field} /></label>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
      <Btn className="w-full" onClick={submit} disabled={busy}>{busy ? 'Подождите…' : up ? 'Создать аккаунт' : 'Войти'}</Btn>
      {!up && <button type="button" className="w-full text-center text-sm text-slate-500 underline" onClick={() => { setMode('reset-request'); setErr(''); setNotice(''); }}>Забыли пароль?</button>}
      <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />или<span className="h-px flex-1 bg-slate-200" /></div>
      <div className="flex w-full justify-center" aria-label="Вход через Google"><div ref={googleButtonRef} className="min-h-10 max-w-full" /></div></div>
    {up && <p className="mt-4 text-xs text-slate-500">Регистрируясь, вы соглашаетесь с <button className="underline" onClick={() => go('stub.terms')}>Условиями использования</button> и <button className="underline" onClick={() => go('stub.privacy')}>Политикой конфиденциальности</button>.</p>}
    <div className="mt-6 border-t pt-4 text-center text-sm">{up ? <><p className="mb-2 text-slate-500">Уже есть аккаунт?</p><Btn kind="ghost" className="w-full" onClick={() => switchMode('in')}>Войти</Btn></>
      : <><p className="mb-2 text-slate-500">Ещё нет аккаунта?</p><Btn kind="ghost" className="w-full" onClick={() => switchMode('up')}>Зарегистрироваться</Btn></>}</div></Card></div>;
}
