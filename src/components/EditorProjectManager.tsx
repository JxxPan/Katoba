import { useEffect, useMemo, useState } from 'react';

type ProjectFile = { id: string; name: string; path: string; type: string; size: number; dataUrl?: string; text?: string; updatedAt: number };
type ChangeRecord = { id: string; page: string; action: string; target: string; summary: string; at: number };
type Props = {
  embedded?: boolean;
  files: ProjectFile[];
  changes: ChangeRecord[];
  onAddFile: (file: ProjectFile) => void;
  onUpdateFile: (id: string, patch: Partial<ProjectFile>) => void;
  onDeleteFile: (id: string) => void;
  onClearChanges: () => void;
};
const inputClass = 'w-full rounded-lg border px-2 py-1.5 text-xs';
const fmt = (time: number) => new Date(time).toLocaleString();
export type { ProjectFile, ChangeRecord };

export default function EditorProjectManager({ embedded = false, files, changes, onAddFile, onUpdateFile, onDeleteFile, onClearChanges }: Props) {
  const [tab, setTab] = useState<'files'|'changes'>('files');
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newText, setNewText] = useState('');
  const [editingId, setEditingId] = useState<string|null>(null);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const filtered = useMemo(() => files.filter(f => (f.name+' '+f.path+' '+f.type).toLowerCase().includes(query.toLowerCase())), [files, query]);
  const upload = (event: React.ChangeEvent<HTMLInputElement>) => {
    Array.from(event.target.files || []).forEach(file => {
      const isText = file.type.startsWith('text/') || /\.(txt|md|json|css|js|ts|tsx|jsx|html|xml|csv|ya?ml|svg)$/i.test(file.name) || /^(application\/(json|xml|javascript|x-javascript)|image\/svg\+xml)$/.test(file.type);
      const reader = new FileReader();
      reader.onload = () => {
        const data = String(reader.result || '');
        onAddFile({
          id: 'file-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),
          name: file.name, path: 'assets/'+file.name, type: file.type || (isText ? 'text/plain' : 'application/octet-stream'),
          size: file.size, dataUrl: isText ? undefined : data, text: isText ? data : undefined, updatedAt: Date.now(),
        });
      };
      if (isText) reader.readAsText(file);
      else reader.readAsDataURL(file);
    });
    event.target.value = '';
  };
  const createText = () => {
    const name = newName.trim();
    if (!name) { setMessage('Укажите имя файла.'); return; }
    if (files.some(f=>f.name===name)) { setMessage('Файл с таким именем уже существует.'); return; }
    onAddFile({id:'file-'+Date.now().toString(36),name,path:'project/'+name,type:'text/plain',size:new TextEncoder().encode(newText).length,text:newText,updatedAt:Date.now()});
    setNewName(''); setNewText(''); setMessage('Файл добавлен в локальный менеджер проекта.');
  };
  const download = (file: ProjectFile) => {
    const blob = file.dataUrl ? fetchDataUrlBlob(file.dataUrl) : new Blob([file.text||''],{type:file.type||'text/plain'});
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href=url; anchor.download=file.name; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const startEdit = (file: ProjectFile) => { setEditingId(file.id); setDraft(file.text||''); };
  const saveEdit = (file: ProjectFile) => { onUpdateFile(file.id,{text:draft,size:new TextEncoder().encode(draft).length,updatedAt:Date.now()}); setEditingId(null); setMessage('Изменения файла сохранены.'); };
  return <section data-visual-editor className={embedded ? "flex min-h-[280px] max-h-[46vh] w-full flex-col overflow-hidden rounded-xl border bg-white text-slate-900 shadow-sm" : "fixed bottom-32 left-2 z-[103] flex max-h-[48vh] w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border bg-white text-slate-900 shadow-xl sm:bottom-4 sm:left-4 sm:max-h-[78vh] sm:w-[min(92vw,340px)]"}>
    <header className="flex items-center gap-2 bg-slate-900 px-3 py-2 text-sm font-semibold text-white"><span className="mr-auto">Проект · менеджер</span><button onClick={()=>setTab('files')} className={'rounded px-2 py-1 text-xs '+(tab==='files'?'bg-white/20':'')}>Файлы ({files.length})</button><button onClick={()=>setTab('changes')} className={'rounded px-2 py-1 text-xs '+(tab==='changes'?'bg-white/20':'')}>Изменения ({changes.length})</button></header>
    {tab==='files' ? <div className="space-y-3 overflow-y-auto p-3">
      <label className="block text-xs font-medium">Загрузка файлов и ресурсов<input className="mt-1 block w-full text-xs" type="file" multiple onChange={upload}/></label>
      <input className={inputClass} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск по файлам и папкам"/>
      <div className="max-h-52 overflow-y-auto rounded-lg border">
        {filtered.length===0 ? <p className="p-3 text-xs text-slate-500">Файлов пока нет. Добавьте ресурс или создайте текстовый файл.</p> : filtered.map(file=><div key={file.id} className="border-b p-2 last:border-0">
          <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs font-semibold" title={file.path}>{file.name}</span><button className="rounded border px-1.5 py-1 text-[10px]" onClick={()=>download(file)}>Скачать</button><button className="rounded border px-1.5 py-1 text-[10px]" onClick={()=>startEdit(file)} disabled={file.text===undefined}>Править</button><button className="rounded border border-rose-200 px-1.5 py-1 text-[10px] text-rose-700" onClick={()=>{if(window.confirm('Удалить '+file.name+' из менеджера проекта?'))onDeleteFile(file.id);}}>×</button></div>
          <p className="mt-1 truncate text-[10px] text-slate-500">{file.path} · {file.size.toLocaleString()} Б · {fmt(file.updatedAt)}</p>
          {editingId===file.id && <div className="mt-2 space-y-2"><textarea className={inputClass} rows={5} value={draft} onChange={e=>setDraft(e.target.value)}/><div className="flex gap-2"><button className="rounded bg-rose-600 px-2 py-1 text-xs text-white" onClick={()=>saveEdit(file)}>Сохранить</button><button className="rounded border px-2 py-1 text-xs" onClick={()=>setEditingId(null)}>Отмена</button></div></div>}
        </div>)}
      </div>
      <div className="space-y-2 border-t pt-3"><p className="text-xs font-semibold">Создать текстовый файл</p><input className={inputClass} value={newName} onChange={e=>setNewName(e.target.value)} placeholder="например, notes.txt"/><textarea className={inputClass} rows={3} value={newText} onChange={e=>setNewText(e.target.value)} placeholder="Содержимое файла"/><button className="w-full rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white" onClick={createText}>Создать файл</button></div>
      {message && <p className="text-xs text-slate-600">{message}</p>}
      <p className="text-[10px] text-amber-700">Это локальное хранилище редактора браузера, не файловая система репозитория GitHub. Данные не синхронизируются с сервером автоматически.</p>
    </div> : <div className="overflow-y-auto p-3">
      <div className="mb-2 flex items-center justify-between"><p className="text-xs text-slate-500">Журнал действий редактора</p><button className="rounded border px-2 py-1 text-[10px]" onClick={()=>{if(window.confirm('Очистить журнал изменений?'))onClearChanges();}}>Очистить</button></div>
      {changes.length===0 ? <p className="rounded-lg border border-dashed p-4 text-center text-xs text-slate-500">Изменений пока не зарегистрировано.</p> : <ol className="space-y-2">{[...changes].reverse().map(c=><li key={c.id} className="rounded-lg border p-2"><div className="flex items-center justify-between gap-2"><b className="text-xs">{c.action}</b><time className="text-[10px] text-slate-500">{fmt(c.at)}</time></div><p className="mt-1 text-xs">{c.summary}</p><p className="mt-1 text-[10px] text-slate-500">{c.page} · {c.target}</p></li>)}</ol>}
    </div>}
  </section>;
}
function fetchDataUrlBlob(dataUrl: string): Blob {
  const parts=dataUrl.split(','), meta=parts[0]||'', data=parts[1]||'';
  const mime=(meta.match(/:(.*?);/)||[])[1]||'application/octet-stream';
  const binary=atob(data); const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return new Blob([bytes],{type:mime});
}
