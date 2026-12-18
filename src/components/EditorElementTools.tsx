import type { AddedElement } from './EditorElements';

type Props = {
  items: AddedElement[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onPatch: (id: string, patch: Partial<AddedElement>) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
};

const field = 'block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900';
const labelClass = 'block space-y-1 text-xs font-medium text-slate-700';

export default function EditorElementTools({ items, selectedId, onSelect, onPatch, onDelete, onDuplicate }: Props) {
  const selected = items.find(item => item.id === selectedId);
  const update = (patch: Partial<AddedElement>) => {
    if (selected) onPatch(selected.id, patch);
  };
  const nudge = (dx: number, dy: number) => update({ x: Math.max(0, selected!.x + dx), y: Math.max(0, selected!.y + dy) });
  const layer = (direction: -1 | 1) => update({ zIndex: Math.max(0, selected!.zIndex + direction) });

  return <section data-visual-editor className="katoba-builder-only fixed left-4 top-4 z-[102] flex max-h-[78vh] w-[min(92vw,300px)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl">
    <header className="border-b bg-slate-900 px-3 py-2 text-sm font-semibold text-white">Слои и свойства элементов</header>
    <div className="max-h-40 overflow-y-auto border-b p-2">
      {items.length === 0 ? <p className="p-2 text-xs text-slate-500">Добавьте элемент через панель «Добавить элемент».</p> :
        <ol className="space-y-1">
          {[...items].sort((a,b) => b.zIndex-a.zIndex).map(item => <li key={item.id}>
            <button type="button" onClick={() => onSelect(item.id)} className={'w-full truncate rounded-md px-2 py-1.5 text-left text-xs ' + (selectedId===item.id?'bg-rose-100 font-semibold text-rose-800':'hover:bg-slate-100')}>
              <span className="mr-2 text-slate-400">{item.zIndex}</span>{item.label || item.text || item.type}
            </button>
          </li>)}
        </ol>}
    </div>
    {selected ? <div className="space-y-3 overflow-y-auto p-3">
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={()=>nudge(0,-1)} className="rounded border px-2 py-1 text-xs" title="Сдвинуть вверх">↑</button>
        <button type="button" onClick={()=>nudge(0,1)} className="rounded border px-2 py-1 text-xs" title="Сдвинуть вниз">↓</button>
        <button type="button" onClick={()=>nudge(-1,0)} className="rounded border px-2 py-1 text-xs" title="Сдвинуть влево">←</button>
        <button type="button" onClick={()=>nudge(1,0)} className="rounded border px-2 py-1 text-xs" title="Сдвинуть вправо">→</button>
        <button type="button" onClick={()=>layer(1)} className="rounded border px-2 py-1 text-xs">На передний план</button>
        <button type="button" onClick={()=>layer(-1)} className="rounded border px-2 py-1 text-xs">На задний план</button>
        <button type="button" onClick={()=>onDuplicate(selected.id)} className="rounded border px-2 py-1 text-xs">Дублировать</button>
        <button type="button" onClick={()=>onDelete(selected.id)} className="rounded border border-rose-200 px-2 py-1 text-xs text-rose-700">Удалить</button>
      </div>
      <label className={labelClass}>Текст / подпись<textarea className={field} rows={2} value={selected.text} onChange={e=>update({text:e.target.value})}/></label>
      {(selected.type==='link'||selected.type==='button') && <label className={labelClass}>Ссылка / маршрут<input className={field} value={selected.href||''} onChange={e=>update({href:e.target.value})}/></label>}
      {selected.type==='image' && <>
        <label className={labelClass}>URL изображения<input className={field} value={selected.src||''} onChange={e=>update({src:e.target.value})}/></label>
        <label className={labelClass}>Alt-текст<input className={field} value={selected.alt||''} onChange={e=>update({alt:e.target.value})}/></label>
        <label className={labelClass}>Режим изображения<select className={field} value={selected.objectFit||'cover'} onChange={e=>update({objectFit:e.target.value as 'cover'|'contain'})}><option value="cover">Заполнить (cover)</option><option value="contain">Вместить (contain)</option></select></label>
      </>}
      <div className="grid grid-cols-2 gap-2">
        <label className={labelClass}>X<input className={field} type="number" value={selected.x} onChange={e=>update({x:Number(e.target.value)})}/></label>
        <label className={labelClass}>Y<input className={field} type="number" value={selected.y} onChange={e=>update({y:Number(e.target.value)})}/></label>
        <label className={labelClass}>Ширина<input className={field} type="number" min="1" value={selected.width} onChange={e=>update({width:Number(e.target.value)})}/></label>
        <label className={labelClass}>Высота<input className={field} type="number" min="1" value={selected.height} onChange={e=>update({height:Number(e.target.value)})}/></label>
        <label className={labelClass}>Поворот °<input className={field} type="number" value={selected.rotation} onChange={e=>update({rotation:Number(e.target.value)})}/></label>
        <label className={labelClass}>Порядок слоя<input className={field} type="number" min="0" value={selected.zIndex} onChange={e=>update({zIndex:Number(e.target.value)})}/></label>
        <label className={labelClass}>Заливка<input className="h-8 w-full rounded border" type="color" value={selected.fill} onChange={e=>update({fill:e.target.value})}/></label>
        <label className={labelClass}>Цвет текста<input className="h-8 w-full rounded border" type="color" value={selected.color} onChange={e=>update({color:e.target.value})}/></label>
        <label className={labelClass}>Рамка<input className="h-8 w-full rounded border" type="color" value={selected.borderColor} onChange={e=>update({borderColor:e.target.value})}/></label>
        <label className={labelClass}>Толщина рамки<input className={field} type="number" min="0" value={selected.borderWidth} onChange={e=>update({borderWidth:Number(e.target.value)})}/></label>
        <label className={labelClass}>Скругление<input className={field} type="number" min="0" value={selected.borderRadius} onChange={e=>update({borderRadius:Number(e.target.value)})}/></label>
        <label className={labelClass}>Прозрачность<input className={field} type="number" min="0" max="1" step=".05" value={selected.opacity} onChange={e=>update({opacity:Number(e.target.value)})}/></label>
        <label className={labelClass}>Padding<input className={field} type="number" min="0" value={selected.padding} onChange={e=>update({padding:Number(e.target.value)})}/></label>
        <label className={labelClass}>Margin<input className={field} type="number" min="0" value={selected.margin} onChange={e=>update({margin:Number(e.target.value)})}/></label>
        <label className={labelClass}>Размер шрифта<input className={field} type="number" min="8" value={selected.fontSize} onChange={e=>update({fontSize:Number(e.target.value)})}/></label>
        <label className={labelClass}>Вес шрифта<select className={field} value={selected.fontWeight} onChange={e=>update({fontWeight:Number(e.target.value)})}><option value="400">Обычный</option><option value="500">Средний</option><option value="600">Полужирный</option><option value="700">Жирный</option></select></label>
        <label className={labelClass}>Межстрочный интервал<input className={field} type="number" min=".8" max="3" step=".1" value={selected.lineHeight} onChange={e=>update({lineHeight:Number(e.target.value)})}/></label>
        <label className={labelClass}>Выравнивание<select className={field} value={selected.textAlign} onChange={e=>update({textAlign:e.target.value as AddedElement['textAlign']})}><option value="left">Слева</option><option value="center">По центру</option><option value="right">Справа</option></select></label>
        <label className={labelClass}>Тень<input className={field} value={selected.boxShadow} onChange={e=>update({boxShadow:e.target.value})} placeholder="0 4px 12px #0002"/></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={selected.hiddenMobile} onChange={e=>update({hiddenMobile:e.target.checked})}/>Скрыть на мобильном</label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={selected.hiddenTablet} onChange={e=>update({hiddenTablet:e.target.checked})}/>Скрыть на планшете</label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={selected.hiddenDesktop} onChange={e=>update({hiddenDesktop:e.target.checked})}/>Скрыть на ПК</label>
      </div>
    </div> : <p className="p-3 text-xs text-slate-500">Выберите добавленный элемент для изменения свойств.</p>}
  </section>;
}
