import { useState } from 'react';
import { LevelId, SKILLS } from '../data/catalog';
import { bestStreakOf, iso, nextExam, streakOf, useApp } from '../store';
import { useContent } from '../contentStore';
import JsonBox from '../admin/JsonBox';
import { Btn, Card, EmptyState, H } from '../components/ui';


export default function Profile() {
  const { levels: LEVELS, exam } = useContent();
  const { s, patch, go, reset, exportProfile, importProfile, sync, syncNow } = useApp(); const [ask, setAsk] = useState(false); const [mode, setMode] = useState<'replace' | 'merge'>('merge');
  const today = iso(new Date()); const due = s.review.filter(r => r.due <= today).length; const done = s.reviewed[today] ?? 0;
  const mine = s.attempts.filter(a => a.level === s.level); const avg = mine.length ? Math.round(mine.reduce((a, t) => a + t.score / t.total, 0) / mine.length * 100) : null;
  const xp = s.attempts.reduce((a, t) => a + t.score * 10, 0) + Object.values(s.reviewed).reduce((a, n) => a + n, 0) * 2;
  const left = Math.ceil((nextExam(new Date(), exam).getTime() - Date.now()) / 864e5); const lv = LEVELS.find(l => l.id === s.level)!;
  const next = s.attempts.length === 0 ? { t: `Пройдите пробный тест ${s.level}`, d: 'Начните с малого, чтобы понять, где вы сейчас.', b: 'К практике', to: 'practice' } : s.mistakes.length ? { t: 'Разберите ошибки', d: `В работе ошибок: ${s.mistakes.length}.`, b: 'Работа над ошибками', to: 'review.mistakes' } : { t: 'Повторите карточки', d: 'Повторение перед забыванием закрепляет слова надолго.', b: 'К повторению', to: 'review' };
  const box = (t: string, v: string | number, d: string) => <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">{t}</div><div className="text-xl font-bold">{v}</div><div className="text-xs text-slate-500">{d}</div></div>;
  const scroll = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  return <div className="space-y-6">
    <Card className="bg-gradient-to-br from-rose-50 to-white"><p className="text-xs font-semibold text-rose-600">Ваш партнёр по JLPT</p><h1 className="text-2xl font-bold">Продолжаем!</h1><p className="text-sm text-slate-600">Маленькие шаги каждый день дают результат.</p>
      <div className="mt-4 rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">ДАЛЬШЕ ПО ПЛАНУ</p><p className="font-semibold">{next.t}</p><p className="text-sm text-slate-500">{next.d}</p><Btn className="mt-3" onClick={() => go(next.to)}>{next.b} →</Btn></div></Card>
    <div className="grid gap-4 md:grid-cols-2">
      <Card><H sub="Повторение до того, как забудете">Повторение сегодня</H><div className="grid grid-cols-2 gap-3">{box('К повторению', due, 'карточек')}{box('Серия', `🔥 ${streakOf(s.days)}`, 'дн. подряд')}</div><Btn className="mt-3" onClick={() => go('review')}>Начать повторение →</Btn></Card>
      <Card><H sub="Ваша цель">Цель и экзамен</H><div className="grid grid-cols-2 gap-3">{box('Уровень', s.level, lv.ru)}{box('До экзамена JLPT', Math.max(left, 0), 'дн.')}</div>
        <p className="mt-2 text-xs text-slate-500">Средний результат тестов {s.level}: {avg === null ? 'тестов пока нет' : `${avg}%`}</p><Btn kind="ghost" className="mt-2" onClick={() => scroll('settings')}>Изменить</Btn></Card>
      <Card><H sub="Smart Review">Умное повторение</H><p className="text-sm">Повторено сегодня: {done} / 20</p><div className="mt-2 h-2 overflow-hidden rounded bg-slate-100"><div className="h-2 bg-rose-500" style={{ width: `${Math.min(done / 20, 1) * 100}%` }} /></div><Btn className="mt-3" onClick={() => go('review')}>Начать повторение →</Btn></Card>
      <Card><H sub="Проходная граница — 60%">Расстояние до 60%</H>{avg === null ? <p className="text-sm text-slate-500">Пройдите один тест, чтобы увидеть, сколько осталось до 60%.</p> : <p className="text-sm">Ваш средний результат: <b>{avg}%</b>. {avg >= 60 ? 'Вы выше границы.' : `До границы не хватает ${60 - avg}%.`}</p>}<Btn className="mt-3" onClick={() => go('practice')}>Пройти тест</Btn></Card></div>
    <Card><H sub="Импульс обучения">Статистика</H><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{box('Серия', streakOf(s.days), 'дн.')}{box('Лучшая серия', bestStreakOf(s.days), 'дн.')}{box('Дней занятий', s.days.length, 'всего')}{box('Опыт (XP)', xp, 'с начала занятий')}</div>
      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4"><Btn kind="ghost" onClick={() => go('review.mistakes')}>Ошибки · {s.mistakes.length}</Btn><Btn kind="ghost" onClick={() => go('review.mistakes')}>Слабые места</Btn><Btn kind="ghost" onClick={() => go('practice.run.study')}>Тренировка слабых мест</Btn></div></Card>
    <Card><H sub="Материалы для подготовки">Учебный контент</H><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{SKILLS.filter(k => ['vocab', 'grammar', 'reading', 'listening'].includes(k.id)).map(k => <Btn key={k.id} kind="ghost" onClick={() => go(`learn.skill.${k.id}`)}>{k.ru}</Btn>)}</div></Card>
    <Card className="scroll-mt-20"><div id="settings"><H sub="Сохраняется в браузере">Настройки и цель</H></div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Целевой уровень<select value={s.level} onChange={e => patch({ level: e.target.value as LevelId })} className="mt-1 block w-full rounded-lg border px-3 py-2">{LEVELS.map(l => <option key={l.id} value={l.id}>{l.id} — {l.ru}</option>)}</select></label></div>
      <div className="mt-3 space-y-3 text-sm">
        <button role="switch" aria-checked={s.furigana} onClick={() => patch({ furigana: !s.furigana })} className="flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left"><span><b>Фуригана</b><br /><span className="text-slate-500">Чтение кана над иероглифами в уроках</span></span>
          <span className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${s.furigana ? 'bg-rose-600' : 'bg-slate-300'}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${s.furigana ? 'translate-x-5' : ''}`} /></span></button>
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.compact} onChange={e => patch({ compact: e.target.checked })} /> Компактный вид</label></div></Card>
    <Card><H>История попыток</H>{s.attempts.length === 0 ? <EmptyState title="Попыток пока нет" action={<Btn onClick={() => go('practice')}>Пройти тест</Btn>} />
      : <ul className="space-y-2 text-sm">{s.attempts.map(a => <li key={a.id} className="flex justify-between rounded-lg border p-3"><span>JLPT {a.level} · {a.mode}</span><b>{a.score}/{a.total}</b></li>)}</ul>}</Card>
    <Card><H sub="Расширенный режим">VIP-возможности</H><div className="grid gap-3 md:grid-cols-3">{['Полные экзамены 110+', 'Анализ слабых мест', 'Безлимитный Smart Review'].map(t => <button key={t} onClick={() => go('stub.vip')} className="rounded-xl border border-dashed p-4 text-left text-sm hover:bg-slate-50">🔒 {t}</button>)}</div></Card>
    <Card><H sub="Профиль, прогресс, карточки повторения, ошибки и история попыток">Данные и резервные копии</H>
      <p className="mb-3 text-sm text-slate-600">{sync.status === 'off' ? 'Удалённое хранилище не подключено: данные хранятся на этом устройстве.' : sync.status === 'ok' ? `Синхронизировано: ${new Date(sync.last).toLocaleString('ru-RU')}.` : sync.status === 'syncing' ? 'Идёт синхронизация…' : sync.status === 'pending' ? 'Изменения сохранены на устройстве и ждут отправки на сервер.' : `Ошибка синхронизации: ${sync.error}`}{sync.error && sync.status === 'pending' ? ` ${sync.error}` : ''}</p>
      {sync.status !== 'off' && <Btn kind="ghost" className="mb-3" onClick={syncNow}>Синхронизировать сейчас</Btn>}
      <div className="mb-3 flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-1"><input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} />Объединить с текущими данными</label><label className="flex items-center gap-1"><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />Заменить текущие данные</label></div>
      <JsonBox title="Резервная копия профиля" file="katoba-profile.json" hint="Режим загрузки выбирается выше." getText={exportProfile} onImport={text => { importProfile(text, mode); return mode === 'merge' ? 'Данные объединены с текущими.' : 'Профиль заменён данными из копии.'; }} /></Card>
    <div className="flex flex-wrap gap-2">{s.account ? <Btn kind="ghost" onClick={() => { try { localStorage.removeItem('katoba:auth:token'); } catch { /* storage disabled */ } patch({ account: null }); go('auth'); }}>Выйти из аккаунта</Btn> : <Btn onClick={() => go('auth')}>Войти / Регистрация</Btn>}<Btn kind="ghost" onClick={() => go('tools')}>Инструменты</Btn>
      {ask ? <><span className="self-center text-sm">Удалить весь прогресс?</span><Btn onClick={() => { reset(); setAsk(false); go('home'); }}>Да, удалить</Btn><Btn kind="ghost" onClick={() => setAsk(false)}>Отмена</Btn></> : <Btn kind="ghost" onClick={() => setAsk(true)}>Сбросить прогресс</Btn>}</div>
  </div>;
}
