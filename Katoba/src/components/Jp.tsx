import { useApp } from '../store';

const RUNS = /[\u4e00-\u9fff々〆]+|[^\u4e00-\u9fff々〆]+/g; const KANJI = /[\u4e00-\u9fff々〆]/;

/** Раскладывает чтение по иероглифам: опорой служат соседние кана-фрагменты. null — если разложить не удалось. */
export function alignRuby(jp: string, reading: string): [string, string][] | null {
  const r = reading.replace(/\s+/g, ''); const runs = jp.match(RUNS) ?? []; const out: [string, string][] = []; let pos = 0;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (!KANJI.test(run[0])) { const lit = run.replace(/\s+/g, ''); if (!r.startsWith(lit, pos)) return null; out.push([run, '']); pos += lit.length; continue; }
    const next = (runs[i + 1] ?? '').replace(/\s+/g, ''); let end = r.length;
    if (next) { end = r.indexOf(next, pos + 1); if (end < 0) return null; }
    out.push([run, r.slice(pos, end)]); pos = end;
  }
  return pos === r.length ? out : null;
}

/** Японский текст с фуриганой над иероглифами (если включена в профиле). */
export default function Jp({ jp, reading }: { jp: string; reading?: string }) {
  const { s } = useApp();
  if (!s.furigana || !reading || !KANJI.test(jp)) return <>{jp}</>;
  const parts = alignRuby(jp, reading);
  if (!parts) return <>{jp}<span className="block text-xs text-slate-500">{reading}</span></>;
  return <>{parts.map(([t, r], i) => (r ? <ruby key={i}>{t}<rt>{r}</rt></ruby> : <span key={i}>{t}</span>))}</>;
}
