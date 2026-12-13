import { ReactNode, useState } from 'react';
import { Btn } from '../components/ui';

/** Описание поля формы. Форма строится по схеме и умеет редактировать любую вложенность: списки, пары, объекты, наборы из четырёх строк. */
export interface Field {
  k: string; t: string;
  type: 'text' | 'area' | 'number' | 'select' | 'bool' | 'lines' | 'tags' | 'list' | 'pairs' | 'fixed4' | 'multi' | 'obj';
  opts?: [string, string][]; of?: Field[]; num?: boolean; hint?: string; ro?: boolean; wrong4?: boolean;
}

export function blank(fields: Field[]): any {
  const o: any = {};
  fields.forEach(f => {
    o[f.k] = f.type === 'number' ? null : f.type === 'bool' ? false : ['lines', 'tags', 'list', 'pairs', 'multi'].includes(f.type) ? [] : f.type === 'fixed4' ? ['', '', '', '']
      : f.type === 'obj' ? blank(f.of ?? []) : f.type === 'select' && f.opts && f.opts.length ? (f.num ? Number(f.opts[0][0]) : f.opts[0][0]) : '';
  });
  return o;
}

/** Кнопка с двойным подтверждением: подтверждение показывается в самой странице, без системных окон. */
export function Confirm({ label, sure = 'Да, удалить', onYes, primary }: { label: string; sure?: string; onYes: () => void; primary?: boolean }) {
  const [ask, setAsk] = useState(false);
  return ask
    ? <span className="inline-flex flex-wrap gap-1"><Btn onClick={() => { setAsk(false); onYes(); }}>{sure}</Btn><Btn kind="ghost" onClick={() => setAsk(false)}>Отмена</Btn></span>
    : <Btn kind={primary ? 'primary' : 'ghost'} onClick={() => setAsk(true)}>{label}</Btn>;
}

const inp = 'mt-1 block w-full rounded-lg border px-3 py-2 text-sm';
const PREF = ['title', 'p', 'jp', 'kana', 'k', 'who', 'ru', 'level'];
const head = (it: any, f: Field) => {
  const keys = (f.of ?? []).map(x => x.k); const v = PREF.filter(k => keys.includes(k)).map(k => String(it?.[k] ?? '').trim()).filter(Boolean).slice(0, 2).join(' · ');
  return v ? v.slice(0, 56) : 'новая запись';
};

function FieldView({ f, v, set, root }: { f: Field; v: any; set: (x: any) => void; root: any }) {
  const lab = (c: ReactNode) => <label className="block text-sm"><span className="text-slate-600">{f.t}</span>{c}{f.hint && <span className="block text-xs text-slate-400">{f.hint}</span>}</label>;
  switch (f.type) {
    case 'text': return lab(<input className={inp} value={v ?? ''} disabled={f.ro} onChange={e => set(e.target.value)} />);
    case 'area': return lab(<textarea rows={3} className={inp} value={v ?? ''} onChange={e => set(e.target.value)} />);
    case 'number': return lab(<input type="number" className={inp} value={v ?? ''} onChange={e => set(e.target.value === '' ? null : Number(e.target.value))} />);
    case 'select': return lab(<select className={inp} value={String(v ?? '')} onChange={e => set(f.num ? Number(e.target.value) : e.target.value)}>{(f.opts ?? []).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>);
    case 'bool': return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!v} onChange={e => set(e.target.checked)} />{f.t}{f.hint && <span className="text-xs text-slate-400"> — {f.hint}</span>}</label>;
    case 'lines': return lab(<textarea rows={4} className={inp} value={(v ?? []).join('\n')} onChange={e => set(e.target.value.split('\n'))} onBlur={() => set((v ?? []).filter((x: string) => x.trim()))} />);
    case 'tags': return lab(<input className={inp} value={(v ?? []).join('; ')} onChange={e => set(e.target.value.split(';').map((x: string) => x.replace(/^\s+/, '')))} onBlur={() => set((v ?? []).map((x: string) => x.trim()).filter(Boolean))} />);
    case 'multi': return <div className="text-sm"><p className="text-slate-600">{f.t}</p><div className="mt-1 flex flex-wrap gap-3">{(f.opts ?? []).map(([a, b]) => <label key={a} className="flex items-center gap-1"><input type="checkbox" checked={(v ?? []).includes(a)} onChange={e => set(e.target.checked ? [...(v ?? []), a] : (v ?? []).filter((x: string) => x !== a))} />{b}</label>)}</div></div>;
    case 'fixed4': return <div className="space-y-2"><p className="text-sm text-slate-600">{f.t}</p>{[0, 1, 2, 3].map(i => {
      const off = !!f.wrong4 && root.correct === i;
      return <label key={i} className="block text-sm"><span className="text-slate-500">{f.wrong4 ? `Почему не подходит вариант ${i + 1}` : `Вариант ${i + 1}`}</span>
        <input className={inp} value={(v ?? [])[i] ?? ''} disabled={off} placeholder={off ? 'Это верный вариант' : ''} onChange={e => { const a = [...(v ?? ['', '', '', ''])]; a[i] = e.target.value; set(a); }} /></label>; })}</div>;
    case 'pairs': { const a: string[][] = v ?? [];
      return <div className="space-y-2"><p className="text-sm font-semibold">{f.t} ({a.length})</p>
        {a.map((r, i) => <div key={i} className="flex gap-2"><input className={inp} value={r[0]} onChange={e => set(a.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} /><input className={inp} value={r[1]} onChange={e => set(a.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} /><Btn kind="ghost" onClick={() => set(a.filter((_, j) => j !== i))}>Удалить</Btn></div>)}
        <Btn kind="ghost" onClick={() => set([...a, ['', '']])}>Добавить строку</Btn></div>; }
    case 'obj': return <fieldset className="space-y-3 rounded-xl border p-3"><legend className="px-1 text-sm font-semibold">{f.t}</legend><Fields fields={f.of ?? []} value={v ?? blank(f.of ?? [])} onChange={set} root={root} /></fieldset>;
    case 'list': { const a: any[] = v ?? [];
      const mv = (i: number, d: number) => { const b = [...a]; const [x] = b.splice(i, 1); b.splice(i + d, 0, x); set(b); };
      return <div className="space-y-2"><p className="text-sm font-semibold">{f.t} ({a.length})</p>
        {a.map((it, i) => <details key={i} className="rounded-xl border bg-slate-50"><summary className="cursor-pointer px-3 py-2 text-sm">{i + 1}. {head(it, f)}</summary>
          <div className="space-y-3 border-t p-3"><Fields fields={f.of ?? []} value={it} root={it} onChange={x => set(a.map((y, j) => (j === i ? x : y)))} />
            <div className="flex flex-wrap gap-2"><Btn kind="ghost" disabled={i === 0} onClick={() => mv(i, -1)}>Выше</Btn><Btn kind="ghost" disabled={i === a.length - 1} onClick={() => mv(i, 1)}>Ниже</Btn><Confirm label="Удалить запись" onYes={() => set(a.filter((_, j) => j !== i))} /></div></div></details>)}
        <Btn kind="ghost" onClick={() => set([...a, blank(f.of ?? [])])}>Добавить: {f.t.toLowerCase()}</Btn></div>; }
  }
}

export function Fields({ fields, value, onChange, root }: { fields: Field[]; value: any; onChange: (v: any) => void; root?: any }) {
  const r = root ?? value;
  return <div className="space-y-3">{fields.map(f => <FieldView key={f.k} f={f} v={value?.[f.k]} root={r} set={x => onChange({ ...value, [f.k]: x })} />)}</div>;
}
