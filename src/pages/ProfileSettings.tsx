import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { useApp } from '../store';
import { Btn, Card, H } from '../components/ui';

async function api(action: string, values: Record<string, unknown> = {}, authToken = ''): Promise<any> {
  const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) }, body: JSON.stringify({ action, ...values }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Ошибка сервера (${response.status}).`);
  return result;
}
const token = () => { try { return localStorage.getItem('katoba:auth:token') || ''; } catch { return ''; } };

export default function ProfileSettings() {
  const { s, patch, go } = useApp();
  const [name, setName] = useState(s.account?.name || '');
  const [nameMessage, setNameMessage] = useState(''); const [nameError, setNameError] = useState('');
  const [email, setEmail] = useState(''); const [emailMessage, setEmailMessage] = useState(''); const [emailError, setEmailError] = useState('');
  const [currentPassword, setCurrentPassword] = useState(''); const [newPassword, setNewPassword] = useState(''); const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState(''); const [passwordError, setPasswordError] = useState('');
  const [googleMessage, setGoogleMessage] = useState(''); const [googleError, setGoogleError] = useState('');
  const [busy, setBusy] = useState(false); const googleRef = useRef<HTMLDivElement>(null);
  const [adminPanelAllowed, setAdminPanelAllowed] = useState(false);

  useEffect(() => { setName(s.account?.name || ''); }, [s.account?.name]);
  useEffect(() => {
    let alive = true;
    setAdminPanelAllowed(false);
    if (!s.account) return () => { alive = false; };
    api('admin-panel-access-check', {}, token())
      .then(result => { if (alive) setAdminPanelAllowed(result?.allowed === true); })
      .catch(() => { if (alive) setAdminPanelAllowed(false); });
    return () => { alive = false; };
  }, [s.account?.id, s.account?.role]);
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#email-change=')) return;
    const verificationToken = decodeURIComponent(hash.slice('#email-change='.length));
    let alive = true;
    history.replaceState(null, '', location.pathname + location.search + '#view=profile.settings');
    api('email-change-confirm', { token: verificationToken }).then(result => {
      if (!alive) return;
      setEmailMessage(result.message || 'Email изменён. Войдите заново.');
      try { localStorage.removeItem('katoba:auth:token'); } catch { /* storage unavailable */ }
      patch({ account: null });
    }).catch((error: any) => { if (alive) setEmailError(error?.message || 'Не удалось подтвердить email.'); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!s.account || s.account.googleLinked || !googleRef.current || !GOOGLE_CLIENT_ID) return;
    let alive = true; const container = googleRef.current; container.replaceChildren();
    const loadGoogle = () => new Promise<any>((resolve, reject) => {
      const w = window as any; if (w.google?.accounts?.id) return resolve(w.google);
      const script = document.createElement('script'); script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
      script.onload = () => w.google?.accounts?.id ? resolve(w.google) : reject(new Error('Google SDK unavailable'));
      script.onerror = () => reject(new Error('Google SDK load failed')); document.head.appendChild(script);
    });
    loadGoogle().then(g => {
      if (!alive) return;
      g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async (response: any) => {
        if (!response?.credential) { setGoogleError('Google не вернул токен авторизации.'); return; }
        setGoogleError(''); setGoogleMessage('');
        try {
          const result = await api('google-link', { credential: response.credential }, token());
          setGoogleMessage('Google успешно привязан. Теперь можно входить через Google.');
          patch({ account: { ...s.account!, googleLinked: true, hasPassword: result.user?.hasPassword ?? s.account!.hasPassword } });
        } catch (error: any) { setGoogleError(error?.message || 'Не удалось привязать Google.'); }
      } });
      g.accounts.id.renderButton(container, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', width: Math.min(360, container.clientWidth || 360) });
    }).catch(() => { if (alive) setGoogleError('Не удалось загрузить Google Sign-In. Проверьте подключение.'); });
    return () => { alive = false; container.replaceChildren(); };
  }, [s.account?.id, s.account?.googleLinked]);

  async function saveName() {
    setBusy(true); setNameError(''); setNameMessage('');
    try {
      const result = await api('account-update-name', { name }, token());
      patch({ account: { ...s.account!, name: result.user.name, email: result.user.email, role: result.user.role, premium: result.user.premium, premiumUntil: result.user.premiumUntil, premiumLifetime: result.user.premiumLifetime, googleLinked: result.user.googleLinked, hasPassword: result.user.hasPassword } });
      setNameMessage('Никнейм обновлён.');
    } catch (error: any) { setNameError(error?.message || 'Не удалось сохранить никнейм.'); }
    finally { setBusy(false); }
  }
  async function requestEmailChange() {
    setBusy(true); setEmailError(''); setEmailMessage('');
    try { const result = await api('email-change-request', { email }, token()); setEmailMessage(result.message || 'Письмо подтверждения отправлено.'); }
    catch (error: any) { setEmailError(error?.message || 'Не удалось запросить смену email.'); }
    finally { setBusy(false); }
  }
  async function changePassword() {
    setPasswordError(''); setPasswordMessage('');
    if (newPassword.length < 8) { setPasswordError('Пароль должен содержать не менее 8 символов.'); return; }
    if (newPassword !== confirmPassword) { setPasswordError('Пароли не совпадают.'); return; }
    setBusy(true);
    try {
      const result = await api('password-change', { currentPassword, newPassword }, token());
      try { localStorage.setItem('katoba:auth:token', result.token); } catch { /* storage unavailable */ }
      patch({ account: { ...s.account!, hasPassword: true } });
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setPasswordMessage(s.account?.hasPassword ? 'Пароль изменён. Активная сессия обновлена.' : 'Пароль создан. Теперь доступен вход по email и паролю.');
    } catch (error: any) { setPasswordError(error?.message || 'Не удалось обновить пароль.'); }
    finally { setBusy(false); }
  }

  if (!s.account) return <div className="mx-auto max-w-2xl space-y-4"><Card><H sub="Управление аккаунтом">Настройки профиля</H><p className="text-sm text-slate-600">Для управления личными данными войдите в Katoba.</p><Btn className="mt-3" onClick={() => go('auth')}>Войти в аккаунт →</Btn></Card>{emailMessage && <Card><p role="status" className="text-sm text-emerald-700">{emailMessage}</p></Card>}{emailError && <Card><p role="alert" className="text-sm text-rose-600">{emailError}</p></Card>}</div>;

  const field = 'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-100';
  return <div className="mx-auto max-w-3xl space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-rose-600">Аккаунт Katoba</p><h1 className="text-2xl font-bold">Настройки профиля</h1><p className="mt-1 text-sm text-slate-500">Личные данные, способы входа и безопасность аккаунта.</p></div><Btn kind="ghost" onClick={() => go('profile')}>← Мой профиль</Btn></div>
    {adminPanelAllowed && <Card className="border-rose-200 bg-rose-50"><H sub="Доступ по назначенному разрешению">Административные возможности</H><p className="mb-3 text-sm text-slate-600">Для вашей учётной записи разрешён вход в административную панель Katoba.</p><Btn onClick={() => go('admin')}>Вход в админ панель →</Btn></Card>}
    <Card><H sub="Публичное имя в Katoba">Никнейм</H><label className="block text-sm font-medium">Имя профиля<input value={name} onChange={e => setName(e.target.value)} maxLength={80} className={field} /></label><p className="mt-1 text-xs text-slate-500">От 2 до 80 символов. Будет отображаться в шапке и аккаунте.</p>{nameError && <p role="alert" className="mt-3 text-sm text-rose-600">{nameError}</p>}{nameMessage && <p role="status" className="mt-3 text-sm text-emerald-700">{nameMessage}</p>}<Btn className="mt-3" onClick={saveName} disabled={busy || name.trim() === s.account.name}>Сохранить никнейм</Btn></Card>
    <Card><H sub="Подтверждённый адрес аккаунта">Электронная почта</H><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Текущий email</p><p className="break-all font-semibold">{s.account.email}</p></div><label className="mt-3 block text-sm font-medium">Новый email<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="new-address@example.com" className={field} /></label><p className="mt-1 text-xs text-slate-500">Для смены адреса потребуется подтвердить ссылку, отправленную на новый email. Ссылка действует 30 минут.</p>{emailError && <p role="alert" className="mt-3 text-sm text-rose-600">{emailError}</p>}{emailMessage && <p role="status" className="mt-3 text-sm text-emerald-700">{emailMessage}</p>}<Btn className="mt-3" onClick={requestEmailChange} disabled={busy || !email.trim()}>Отправить подтверждение</Btn></Card>
    <Card><H sub="Вход по email и паролю">Пароль</H><p className="mb-3 text-sm text-slate-600">{s.account.hasPassword ? 'Обновите пароль для защиты аккаунта.' : 'Для аккаунта, созданного через Google, можно создать пароль и включить альтернативный способ входа.'}</p>{s.account.hasPassword && <label className="mb-3 block text-sm font-medium">Текущий пароль<input type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className={field} /></label>}<label className="mb-3 block text-sm font-medium">{s.account.hasPassword ? 'Новый пароль' : 'Создать пароль'}<input type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} className={field} /></label><label className="block text-sm font-medium">Повторите пароль<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className={field} /></label><p className="mt-1 text-xs text-slate-500">Не менее 8 символов.</p>{passwordError && <p role="alert" className="mt-3 text-sm text-rose-600">{passwordError}</p>}{passwordMessage && <p role="status" className="mt-3 text-sm text-emerald-700">{passwordMessage}</p>}<Btn className="mt-3" onClick={changePassword} disabled={busy || !newPassword || !confirmPassword}>{s.account.hasPassword ? 'Изменить пароль' : 'Создать пароль'}</Btn></Card>
    <Card><H sub="Вход через Google">Привязка Google</H>{s.account.googleLinked ? <div className="space-y-3"><div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-white font-bold text-emerald-700">G</span><div><p className="font-semibold text-emerald-800">Google подключён</p><p className="text-xs text-emerald-700">Этот Google-аккаунт связан с вашим профилем Katoba.</p></div></div><Btn kind="ghost" disabled={busy} onClick={async () => { if (!s.account?.hasPassword) { setGoogleError('Сначала создайте пароль выше, чтобы не потерять доступ к аккаунту.'); return; } if (!window.confirm('Отвязать Google от аккаунта Katoba? Вы сможете продолжить вход по email и паролю.')) return; setBusy(true); setGoogleError(''); setGoogleMessage(''); try { const result = await api('google-unlink', {}, token()); try { localStorage.setItem('katoba:auth:token', result.token); } catch { /* storage unavailable */ } patch({ account: { ...s.account!, googleLinked: false, hasPassword: result.user?.hasPassword ?? s.account!.hasPassword } }); setGoogleMessage('Google отвязан. Вход через Google для этого аккаунта отключён.'); } catch (error: any) { setGoogleError(error?.message || 'Не удалось отвязать Google.'); } finally { setBusy(false); } }}>Отвязать Google</Btn>{!s.account.hasPassword && <p className="text-xs text-amber-700">Чтобы безопасно отвязать Google, сначала создайте пароль в разделе «Пароль».</p>}</div> : <><p className="mb-3 text-sm text-slate-600">Привяжите Google с тем же подтверждённым email, что указан в Katoba. Прогресс и Premium сохранятся.</p><div className="flex justify-center"><div ref={googleRef} className="min-h-10 max-w-full" /></div></>}{googleError && <p role="alert" className="mt-3 text-sm text-rose-600">{googleError}</p>}{googleMessage && <p role="status" className="mt-3 text-sm text-emerald-700">{googleMessage}</p>}{!GOOGLE_CLIENT_ID && <p className="mt-2 text-xs text-amber-700">Google OAuth не настроен.</p>}</Card>
    <Card className="border-rose-100"><H sub="Выход завершит текущую сессию">Сеанс</H><p className="text-sm text-slate-600">Если вы используете общее устройство, выйдите из аккаунта после завершения работы.</p><Btn kind="ghost" className="mt-3" onClick={() => { try { localStorage.removeItem('katoba:auth:token'); } catch { /* storage unavailable */ } patch({ account: null }); go('auth'); }}>Выйти из аккаунта</Btn></Card>
  </div>;
}
