import { useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { useApp } from '../store';
import { Btn, Card } from '../components/ui';

function loadGoogle(): Promise<any> {
  return new Promise((res, rej) => {
    const w = window as any; if (w.google?.accounts?.id) return res(w.google);
    const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
    sc.onload = () => res(w.google); sc.onerror = () => rej(new Error('load')); document.head.appendChild(sc);
  });
}
const decode = (jwt: string) => JSON.parse(decodeURIComponent(escape(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));

export default function Auth() {
  const { s, patch, go } = useApp(); const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState('');
  const up = mode === 'up'; const field = 'mt-1 block w-full rounded-lg border px-3 py-2';
  function submit() {
    if (up && !name.trim()) return setErr('Введите ваше имя.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setErr('Введите корректный адрес почты.');
    if (pw.length < 6) return setErr('Пароль должен содержать не менее 6 символов.');
    setErr(''); setPw(''); patch({ account: { name: up ? name.trim() : email.split('@')[0], email } }); go('profile');
  }
  async function google() {
    if (!GOOGLE_CLIENT_ID) return setErr('Вход через Google скоро будет доступен.');
    try {
      const g = await loadGoogle();
      g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r: any) => { const p = decode(r.credential); patch({ account: { name: p.name || p.email, email: p.email } }); go('profile'); } });
      g.accounts.id.prompt();
    } catch { setErr('Не удалось подключить вход через Google. Попробуйте позже.'); }
  }
  const switchMode = (m: 'in' | 'up') => { setMode(m); setErr(''); };
  if (s.account) return <Card className="mx-auto max-w-md"><h1 className="text-xl font-bold">Вы вошли как {s.account.name}</h1><p className="mb-4 text-sm text-slate-500">{s.account.email}</p>
    <div className="flex gap-2"><Btn onClick={() => go('profile')}>В профиль</Btn><Btn kind="ghost" onClick={() => patch({ account: null })}>Выйти</Btn></div></Card>;
  return <div className="mx-auto max-w-md"><Card>
    <h1 className="text-2xl font-bold">{up ? 'Регистрация' : 'Вход'}</h1>
    <div className="mt-4 space-y-3">
      {up && <label className="block text-sm">Ваше имя<input value={name} onChange={e => setName(e.target.value)} placeholder="Ямада Таро" className={field} /></label>}
      <label className="block text-sm">Адрес почты<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className={field} /></label>
      <label className="block text-sm">Пароль<input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="не менее 6 символов" className={field} /></label>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      <Btn className="w-full" onClick={submit}>{up ? 'Создать аккаунт' : 'Войти'}</Btn>
      <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />или<span className="h-px flex-1 bg-slate-200" /></div>
      <Btn kind="ghost" className="w-full" onClick={google}><span className="mr-2 font-bold text-rose-600">G</span>Войти через Google</Btn></div>
    {up && <p className="mt-4 text-xs text-slate-500">Регистрируясь, вы соглашаетесь с <button className="underline" onClick={() => go('stub.terms')}>Условиями использования</button> и <button className="underline" onClick={() => go('stub.privacy')}>Политикой конфиденциальности</button>.</p>}
    <div className="mt-6 border-t pt-4 text-center text-sm">{up ? <><p className="mb-2 text-slate-500">Уже есть аккаунт?</p><Btn kind="ghost" className="w-full" onClick={() => switchMode('in')}>Войти</Btn></>
      : <><p className="mb-2 text-slate-500">Ещё нет аккаунта?</p><Btn kind="ghost" className="w-full" onClick={() => switchMode('up')}>Зарегистрироваться</Btn></>}</div></Card></div>;
}
