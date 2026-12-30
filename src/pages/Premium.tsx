import { useApp } from '../store';
import { Btn, Card, H } from '../components/ui';

const benefits = [
  { title: 'Пробные экзамены JLPT', description: 'Расширенный формат подготовки и больше возможностей для тренировки.' },
  { title: 'Персональная аналитика слабых мест', description: 'Группировка ошибок по JLPT-уровням и разделам, а также средний результат последних 10 попыток.' },
  { title: 'Умное повторение', description: 'Расширенная работа с карточками и повторением изученного.' },
  { title: 'Подробная история обучения', description: 'Архив результатов доступен всем; Premium добавляет аналитическую сводку и динамику последних попыток.' },
  { title: 'Учебный режим без рекламы', description: 'Более спокойная среда для занятий без рекламных слотов.' },
  { title: 'Расширенные объяснения', description: 'Дополнительные советы и разбор причин, почему альтернативные ответы неверны, в сохранённом разборе ошибок.' },
];

export default function Premium() {
  const { s, go } = useApp();
  const active = s.account?.premium === true;
  const until = s.account?.premiumUntil;

  return <div className="space-y-6">
    <Card className="overflow-hidden border-amber-200 bg-gradient-to-br from-amber-50 via-white to-rose-50">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Расширенная подготовка</p><h1 className="mt-2 text-3xl font-extrabold text-slate-900">Katoba <span className="text-amber-600">Premium ✦</span></h1><p className="mt-2 max-w-xl text-sm text-slate-600">Больше инструментов для системной подготовки к JLPT — от пробных экзаменов до анализа прогресса.</p></div>
        <span className={active ? 'rounded-full border border-amber-300 bg-amber-100 px-3 py-1.5 text-sm font-bold text-amber-800' : 'rounded-full border bg-white px-3 py-1.5 text-sm font-semibold text-slate-600'}>{active ? 'Premium активен' : 'Базовый доступ'}</span>
      </div>
      {active && <div className="mt-4 rounded-xl border border-amber-200 bg-white/80 p-3 text-sm text-slate-700">{s.account?.premiumLifetime ? 'Ваш Premium доступ бессрочный.' : until ? `Доступ активен до ${new Date(until * 1000).toLocaleDateString('ru-RU')}.` : 'Ваш Premium статус активен.'}</div>}
      <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={() => go(s.account ? 'profile' : 'auth')}>{s.account ? 'Вернуться в профиль' : 'Войти в аккаунт'} →</Btn><Btn kind="ghost" onClick={() => go('practice')}>К практике</Btn></div>
    </Card>
    <section><H sub="Возможности расширенного доступа">Что входит в Premium</H><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{benefits.map((item, index) => <Card key={item.title} className="border-amber-100"><div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 font-bold text-amber-700">{['試','分析','復','記','✦','解'][index]}</div><h2 className="font-bold">{item.title}</h2><p className="mt-1 text-sm text-slate-600">{item.description}</p></Card>)}</div></section>
    <Card><H sub="Статус доступа">Как активируется Premium</H><p className="text-sm leading-6 text-slate-600">Платёжная интеграция отключена. Premium доступ назначается администратором Katoba; тарифы и онлайн-оплата сейчас недоступны.</p>{!active && <p className="mt-3 text-sm text-slate-600">{s.account ? 'Если Premium должен быть активирован, обратитесь к администратору проекта.' : 'Войдите в аккаунт, чтобы проверить статус доступа.'}</p>}</Card>
  </div>;
}
