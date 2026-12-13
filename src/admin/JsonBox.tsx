import { useState } from 'react';
import { Btn } from '../components/ui';

/** Экспорт и импорт JSON: скачивание файла, показ текста для копирования, загрузка из файла или из вставленного текста. */
export default function JsonBox({ title, file, hint, getText, onImport }: { title: string; file: string; hint?: string; getText: () => string; onImport: (text: string) => string }) {
  const [text, setText] = useState(''); const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  const run = (t: string) => { try { setMsg(onImport(t)); setBad(false); } catch (e: any) { setMsg(e?.message ?? 'Не удалось загрузить данные.'); setBad(true); } };
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([getText()], { type: 'application/json' })); const a = document.createElement('a');
      a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      setMsg('Файл сформирован. Если загрузка не началась, нажмите «Показать JSON» и скопируйте текст.'); setBad(false);
    } catch { setMsg('Не удалось скачать файл. Нажмите «Показать JSON» и скопируйте текст.'); setBad(true); }
  };
  return <div className="space-y-3 rounded-xl border bg-white p-4"><b>{title}</b>{hint && <p className="text-xs text-slate-500">{hint}</p>}
    <div className="flex flex-wrap gap-2"><Btn onClick={download}>Скачать JSON</Btn><Btn kind="ghost" onClick={() => setText(getText())}>Показать JSON</Btn>
      <label className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Загрузить из файла<input type="file" accept=".json,application/json" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) run(await f.text()); e.target.value = ''; }} /></label></div>
    <textarea rows={6} className="block w-full rounded-lg border p-2 font-mono text-xs" placeholder="Здесь отображается JSON; вставьте сюда текст копии и нажмите «Загрузить из текста»" value={text} onChange={e => setText(e.target.value)} />
    <Btn kind="ghost" disabled={!text.trim()} onClick={() => run(text)}>Загрузить из текста</Btn>
    {msg && <p className={`text-sm ${bad ? 'text-rose-600' : 'text-emerald-700'}`}>{msg}</p>}</div>;
}
