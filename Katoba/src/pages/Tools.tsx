import { useState } from 'react';
import { TOOLS } from '../data/catalog';
import { useApp } from '../store';
import { Btn, Card, EmptyState, H } from '../components/ui';

export default function Tools({ id }: { id?: string }) {
  const { go } = useApp(); const [text, setText] = useState(''); const [ran, setRan] = useState(false);
  const t = TOOLS.find(x => x.id === id);
  if (!t) return <div><H sub="Утилиты для изучения и жизни в Японии">Инструменты</H><div className="grid gap-3 md:grid-cols-3">{TOOLS.map(x => <button key={x.id} onClick={() => go(`tools.${x.id}`)} className="rounded-2xl border bg-white p-4 text-left shadow-sm hover:border-rose-400"><div className="font-semibold">{x.ru}</div><div className="text-xs text-slate-500">{x.jp}</div></button>)}</div></div>;
  return <div><Btn kind="ghost" onClick={() => go('tools')}>← Все инструменты</Btn>
    <Card className="mt-4"><H sub={t.jp}>{t.ru}</H>
      <textarea value={text} onChange={e => { setText(e.target.value); setRan(false); }} rows={4} placeholder="Введите текст на японском или русском…" className="w-full rounded-xl border p-3" />
      <div className="mt-3"><Btn disabled={!text.trim()} onClick={() => setRan(true)}>Обработать</Btn></div>
      <div className="mt-4">{ran ? <EmptyState icon="🛠️" title="Движок инструмента подключится на следующем этапе" text="Интерфейс и переходы готовы; логика обработки не входит в первый каркас." /> : <EmptyState title="Результат появится здесь" />}</div>
    </Card></div>;
}
