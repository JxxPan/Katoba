import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export type AddedElementType =
  | 'rectangle' | 'ellipse' | 'divider' | 'badge'
  | 'text' | 'link' | 'button' | 'checkbox' | 'image' | 'ad-slot';

export type AddedElement = {
  id: string;
  type: AddedElementType;
  label: string;
  text: string;
  href?: string;
  src?: string;
  alt?: string;
  objectFit?: 'cover' | 'contain';
  checked?: boolean;
  disabled?: boolean;
  x: number;
  y: number;
  zIndex: number;
  width: number;
  height: number;
  fill: string;
  color: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  rotation: number;
  opacity: number;
  padding: number;
  margin: number;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right';
  boxShadow: string;
  hiddenMobile: boolean;
  hiddenTablet: boolean;
  hiddenDesktop: boolean;
};

type Props = {
  items: AddedElement[];
  editing: boolean;
  preview: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: (type: AddedElementType) => void;
  onPatch: (id: string, patch: Partial<AddedElement>) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
};

const itemStyle = (item: AddedElement): React.CSSProperties => ({
  position: 'absolute',
  left: item.x,
  top: item.y,
  width: item.width,
  minHeight: item.type === 'divider' ? 0 : item.height,
  height: item.type === 'divider' ? item.borderWidth : item.height,
  zIndex: item.zIndex,
  background: item.fill,
  color: item.color,
  border: item.type === 'divider' ? 'none' : item.borderWidth + 'px solid ' + item.borderColor,
  borderRadius: item.borderRadius,
  transform: 'rotate(' + item.rotation + 'deg)',
  opacity: item.opacity,
  padding: item.padding,
  margin: item.margin,
  fontSize: item.fontSize,
  fontWeight: item.fontWeight,
  lineHeight: item.lineHeight,
  textAlign: item.textAlign,
  boxShadow: item.boxShadow,
  boxSizing: 'border-box',
  overflow: 'hidden',
  display: 'flex',
  alignItems: item.type === 'divider' ? 'center' : 'center',
  justifyContent: item.textAlign === 'center' ? 'center' : item.textAlign === 'right' ? 'flex-end' : 'flex-start',
  cursor: 'move',
});

function ElementView({ item, editing, preview, selected, onSelect, onPatch, onDelete, onDuplicate }: {
  item: AddedElement; editing: boolean; preview: boolean; selected: boolean;
  onSelect: () => void; onPatch: (patch: Partial<AddedElement>) => void; onDelete: () => void; onDuplicate: () => void;
}) {
  const drag = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const elRef = useRef<HTMLDivElement>(null);

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!editing || preview || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button,input,textarea,a,[data-visual-editor]')) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect();
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: item.x, originY: item.y };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture can be unavailable in embedded contexts. */ }
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    const node = elRef.current;
    if (!node) return;
    node.style.left = Math.max(0, active.originX + event.clientX - active.startX) + 'px';
    node.style.top = Math.max(0, active.originY + event.clientY - active.startY) + 'px';
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    drag.current = null;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    onPatch({
      x: Math.max(0, Math.round(active.originX + dx)),
      y: Math.max(0, Math.round(active.originY + dy)),
    });
  };

  const cancelDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    const node = elRef.current;
    if (node) { node.style.left = item.x + 'px'; node.style.top = item.y + 'px'; }
  };

  const style = itemStyle(item);
  if (item.type === 'ellipse') style.borderRadius = '50%';
  if (item.type === 'badge') style.borderRadius = Math.max(item.borderRadius, 999);
  if (item.type === 'divider') style.background = item.fill || item.borderColor;

  return <div ref={elRef} data-katoba-added-element={item.id} className={item.hiddenTablet ? 'katoba-added-hidden-tablet' : undefined} style={{
    ...style,
    outline: editing && !preview && selected ? '2px solid #e11d48' : 'none',
    outlineOffset: 2,
    touchAction: editing && !preview ? 'none' : 'auto',
  }} onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={cancelDrag} onClick={event => {
    if (editing && !preview) { event.preventDefault(); event.stopPropagation(); onSelect(); }
  }}>
    {item.type === 'image' && item.src ? <img src={item.src} alt={item.alt} style={{ width: '100%', height: '100%', objectFit: item.objectFit || 'cover', borderRadius: item.borderRadius }} /> : null}
    {item.type === 'link' ? <a href={item.href || '#'} style={{ color: item.color, textDecoration: 'underline' }}>{item.text}</a> : null}
    {item.type === 'button' ? <button type="button" disabled={item.disabled} onClick={() => { if ((!editing || preview) && item.href) window.location.assign(item.href); }} style={{ background: item.fill, color: item.color, border: item.borderWidth + 'px solid ' + item.borderColor, borderRadius: item.borderRadius, width: '100%', height: '100%', font: 'inherit' }}>{item.text}</button> : null}
    {item.type === 'checkbox' ? <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={!!item.checked} disabled={editing && !preview} onChange={event => onPatch({ checked: event.target.checked })} />{item.text}</label> : null}
    {item.type === 'ad-slot' ? <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', border: '1px dashed currentColor' }}>{item.text || 'Рекламный слот'}</div> : null}
    {['rectangle','ellipse','divider','badge','text'].includes(item.type) ? item.text : null}
    {editing && !preview && selected ? <div data-visual-editor className="absolute -right-1 -top-7 flex gap-1">
      <button type="button" title="Дублировать элемент" aria-label="Дублировать элемент" onClick={event => { event.stopPropagation(); onDuplicate(); }} className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">⧉</button>
      <button type="button" title="На передний план" aria-label="На передний план" onClick={event => { event.stopPropagation(); onPatch({ zIndex: item.zIndex + 1 }); }} className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">↑</button>
      <button type="button" title="На задний план" aria-label="На задний план" onClick={event => { event.stopPropagation(); onPatch({ zIndex: Math.max(0, item.zIndex - 1) }); }} className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">↓</button>
      <button type="button" title="Удалить" aria-label="Удалить элемент" onClick={event => { event.stopPropagation(); onDelete(); }} className="rounded bg-rose-600 px-1.5 py-0.5 text-xs text-white">×</button>
    </div> : null}
  </div>;
}

export default function EditorElements({ items, editing, preview, selectedId, onSelect, onAdd, onPatch, onDelete, onDuplicate }: Props) {
  const target = document.querySelector('main');
  if (!target) return null;
  if (target instanceof HTMLElement && window.getComputedStyle(target).position === 'static') target.style.position = 'relative';
  const responsiveRules = items.map(item => {
    const className = 'katoba-editor-element-' + item.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const rules = [];
    if (item.hiddenMobile) rules.push('@media (max-width: 639px){.' + className + '{display:none!important}}');
    if (item.hiddenDesktop) rules.push('@media (min-width: 640px){.' + className + '{display:none!important}}');
    return rules.join('');
  }).join('');
  if (items.length === 0 && !editing) return null;
  return createPortal(<div data-katoba-elements-layer style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30 }}>
    <style>{responsiveRules}</style>
    {items.map(item => <div key={item.id} className={'katoba-editor-element-' + item.id.replace(/[^a-zA-Z0-9_-]/g, '')} style={{ pointerEvents: 'auto' }}>
      <ElementView item={item} editing={editing} preview={preview} selected={selectedId === item.id}
        onSelect={() => onSelect(item.id)} onPatch={patch => onPatch(item.id, patch)} onDelete={() => onDelete(item.id)} onDuplicate={() => onDuplicate(item.id)} />
    </div>)}
    {editing && !preview ? <div data-visual-editor className="katoba-builder-only fixed bottom-4 left-4 z-[101] flex max-w-[min(90vw,540px)] flex-wrap gap-1.5 rounded-xl border bg-white p-2 text-slate-900 shadow-xl">
      <span className="w-full px-1 text-xs font-semibold">Добавить элемент</span>
      {([
        ['rectangle','Прямоугольник'],['ellipse','Круг / овал'],['divider','Разделитель'],['badge','Плашка / бейдж'],
        ['text','Текст'],['link','Ссылка'],['button','Кнопка'],['checkbox','Галочка'],['image','Картинка'],['ad-slot','Рекламный слот'],
      ] as [AddedElementType,string][]).map(([type,label]) => <button key={type} type="button" onClick={() => onAdd(type)} className="rounded-lg border px-2.5 py-1.5 text-xs hover:bg-slate-50">{label}</button>)}
    </div> : null}
  </div>, target);
}
