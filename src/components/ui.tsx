import { ReactNode } from 'react';
import { STUBS } from '../data/catalog';
import { useApp } from '../store';

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <div className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>;
export const H = ({ children, sub }: { children: ReactNode; sub?: string }) =>
  <div className="mb-4"><h2 className="text-xl font-bold">{children}</h2>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>;
export function Btn({ children, onClick, kind = 'primary', disabled, className = '' }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost'; disabled?: boolean; className?: string }) {
  const c = kind === 'primary' ? 'bg-rose-600 text-white hover:bg-rose-700' : 'border border-slate-300 bg-white hover:bg-slate-50';
  return <button disabled={disabled} onClick={onClick} className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${c} ${className}`}>{children}</button>;
}
export const Chip = ({ children, on, onClick }: { children: ReactNode; on?: boolean; onClick?: () => void }) =>
  <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white hover:bg-slate-50'}`}>{children}</button>;
export function EmptyState({ icon = '', title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">{icon && <div className="text-3xl">{icon}</div>}<p className="mt-2 font-semibold">{title}</p>{text && <p className="mt-1 text-sm text-slate-500">{text}</p>}{action && <div className="mt-4">{action}</div>}</div>;
}
export const Drop = ({ t, children }: { t: string; children: any }) => <details className="group rounded-xl border bg-white shadow-sm"><summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-medium [&::-webkit-details-marker]:hidden"><span>{t}</span><span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">▾</span></summary><div className="border-t px-4 py-3">{children}</div></details>;
export function StubScreen({ k }: { k: string }) {
  const { s, go } = useApp();
  return <Card><H>{STUBS[k] ?? 'Раздел'}</H><EmptyState title="Раздел в разработке" text="Здесь скоро появится содержимое." /><div className="mt-4"><Btn onClick={() => go(s.tab)}>← Назад</Btn></div></Card>;
}
