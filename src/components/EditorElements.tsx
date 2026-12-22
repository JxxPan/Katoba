import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type AddedElementType =
  | 'rectangle' | 'ellipse' | 'divider' | 'badge'
  | 'text' | 'link' | 'button' | 'checkbox' | 'image' | 'ad-slot';

export type AddedElement = {
  id: string; type: AddedElementType; label: string; text: string;
  href?: string; src?: string; alt?: string; objectFit?: 'cover' | 'contain';
  checked?: boolean; disabled?: boolean;
  x: number; y: number; zIndex: number; width: number; height: number;
  fill: string; color: string; borderColor: string; borderWidth: number;
  borderRadius: number; rotation: number; opacity: number; padding: number; margin: number;
  fontSize: number; fontWeight: number; lineHeight: number;
  textAlign: 'left' | 'center' | 'right'; boxShadow: string;
  hiddenMobile: boolean; hiddenTablet: boolean; hiddenDesktop: boolean;
};

type Guide = { axis: 'x' | 'y'; position: number };
type Props = {
  items: AddedElement[]; editing: boolean; preview: boolean; selectedId: string | null;
  snapToGrid: boolean; gridSize: number; showGuides: boolean;
  onSelect: (id: string) => void; onAdd: (type: AddedElementType) => void;
  onPatch: (id: string, patch: Partial<AddedElement>) => void;
  onDelete: (id: string) => void; onDuplicate: (id: string) => void;
};

const itemStyle = (item: AddedElement): React.CSSProperties => ({
  position: 'absolute', left: item.x, top: item.y, width: item.width,
  minHeight: item.type === 'divider' ? 0 : item.height,
  height: item.type === 'divider' ? Math.max(item.borderWidth, 2) : item.height,
  zIndex: item.zIndex, background: item.fill, color: item.color,
  border: item.type === 'divider' ? 'none' : item.borderWidth + 'px solid ' + item.borderColor,
  borderRadius: item.type === 'ellipse' ? '50%' : item.type === 'badge' ? Math.max(item.borderRadius, 999) : item.borderRadius,
  transform: 'rotate(' + item.rotation + 'deg)', opacity: item.opacity, padding: item.padding,
  margin: item.margin, fontSize: item.fontSize, fontWeight: item.fontWeight, lineHeight: item.lineHeight,
  textAlign: item.textAlign, boxShadow: item.boxShadow, boxSizing: 'border-box',
  overflow: 'hidden', display: 'flex', alignItems: 'center',
  justifyContent: item.textAlign === 'center' ? 'center' : item.textAlign === 'right' ? 'flex-end' : 'flex-start',
  cursor: 'move',
});

type DragState = {
  pointerId: number; mode: 'move' | 'resize'; handle?: string;
  startX: number; startY: number; x: number; y: number; width: number; height: number;
};

function snapValue(value: number, gridSize: number, enabled: boolean) {
  return enabled ? Math.round(value / gridSize) * gridSize : Math.round(value);
}

function ElementView({ item, items, editing, preview, selected, snapToGrid, gridSize, showGuides, onSelect, onPatch, onGuidesChange, onDelete, onDuplicate }: {
  item: AddedElement; items: AddedElement[]; editing: boolean; preview: boolean; selected: boolean;
  snapToGrid: boolean; gridSize: number; showGuides: boolean;
  onSelect: () => void; onPatch: (patch: Partial<AddedElement>) => void;
  onGuidesChange: (guides: Guide[]) => void; onDelete: () => void; onDuplicate: () => void;
}) {
  const drag = useRef<DragState | null>(null);
  const elRef = useRef<HTMLDivElement>(null);

  const getAlignedPosition = (x: number, y: number, width: number, height: number) => {
    let nextX = snapValue(x, gridSize, snapToGrid);
    let nextY = snapValue(y, gridSize, snapToGrid);
    const guides: Guide[] = [];
    if (showGuides) {
      const threshold = 6;
      const ownX = [nextX, nextX + width / 2, nextX + width];
      const ownY = [nextY, nextY + height / 2, nextY + height];
      let bestX = threshold + 1, bestY = threshold + 1;
      items.forEach(other => {
        if (other.id === item.id) return;
        const otherX = [other.x, other.x + other.width / 2, other.x + other.width];
        const otherY = [other.y, other.y + other.height / 2, other.y + other.height];
        ownX.forEach((value, index) => otherX.forEach(target => {
          const delta = target - value;
          if (Math.abs(delta) < bestX) { bestX = Math.abs(delta); nextX += delta; }
        }));
        ownY.forEach(value => otherY.forEach(target => {
          const delta = target - value;
          if (Math.abs(delta) < bestY) { bestY = Math.abs(delta); nextY += delta; }
        }));
      });
      if (bestX <= threshold) {
        const aligned = [nextX, nextX + width / 2, nextX + width];
        const peers = items.filter(other => other.id !== item.id);
        const match = peers.flatMap(other => [other.x, other.x + other.width / 2, other.x + other.width])
          .find(target => aligned.some(value => Math.abs(value - target) <= threshold));
        if (match !== undefined) guides.push({ axis: 'x', position: match });
      }
      if (bestY <= threshold) {
        const peers = items.filter(other => other.id !== item.id);
        const match = peers.flatMap(other => [other.y, other.y + other.height / 2, other.y + other.height])
          .find(target => [nextY, nextY + height / 2, nextY + height].some(value => Math.abs(value - target) <= threshold));
        if (match !== undefined) guides.push({ axis: 'y', position: match });
      }
    }
    return { x: Math.max(0, Math.round(nextX)), y: Math.max(0, Math.round(nextY)), guides };
  };

  const begin = (event: React.PointerEvent<HTMLDivElement>, mode: 'move' | 'resize', handle?: string) => {
    if (!editing || preview || event.button !== 0) return;
    if (mode === 'move' && (event.target as HTMLElement).closest('button,input,textarea,a,[data-visual-editor]')) return;
    event.preventDefault(); event.stopPropagation(); onSelect();
    drag.current = { pointerId: event.pointerId, mode, handle, startX: event.clientX, startY: event.clientY,
      x: item.x, y: item.y, width: item.width, height: item.height };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer capture may be unavailable */ }
  };

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    const dx = event.clientX - active.startX, dy = event.clientY - active.startY;
    const node = elRef.current;
    if (!node) return;
    if (active.mode === 'move') {
      const position = getAlignedPosition(active.x + dx, active.y + dy, active.width, active.height);
      node.style.left = position.x + 'px'; node.style.top = position.y + 'px';
      onGuidesChange(position.guides);
      return;
    }
    const handle = active.handle || 'se';
    let x = active.x, y = active.y, width = active.width, height = active.height;
    if (handle.includes('e')) width = Math.max(16, active.width + dx);
    if (handle.includes('s')) height = Math.max(12, active.height + dy);
    if (handle.includes('w')) { width = Math.max(16, active.width - dx); x = active.x + active.width - width; }
    if (handle.includes('n')) { height = Math.max(12, active.height - dy); y = active.y + active.height - height; }
    width = Math.max(16, snapValue(width, gridSize, snapToGrid));
    height = Math.max(12, snapValue(height, gridSize, snapToGrid));
    if (handle.includes('w')) x = active.x + active.width - width;
    if (handle.includes('n')) y = active.y + active.height - height;
    node.style.left = x + 'px'; node.style.top = y + 'px';
    node.style.width = width + 'px'; node.style.height = height + 'px';
    onGuidesChange([]);
  };

  const finish = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.startX, dy = event.clientY - active.startY;
    drag.current = null; onGuidesChange([]);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    if (active.mode === 'move') {
      const position = getAlignedPosition(active.x + dx, active.y + dy, active.width, active.height);
      onPatch({ x: position.x, y: position.y });
      return;
    }
    const handle = active.handle || 'se';
    let width = active.width, height = active.height, x = active.x, y = active.y;
    if (handle.includes('e')) width = Math.max(16, active.width + dx);
    if (handle.includes('s')) height = Math.max(12, active.height + dy);
    if (handle.includes('w')) { width = Math.max(16, active.width - dx); x = active.x + active.width - width; }
    if (handle.includes('n')) { height = Math.max(12, active.height - dy); y = active.y + active.height - height; }
    width = Math.max(16, snapValue(width, gridSize, snapToGrid));
    height = Math.max(12, snapValue(height, gridSize, snapToGrid));
    if (handle.includes('w')) x = active.x + active.width - width;
    if (handle.includes('n')) y = active.y + active.height - height;
    onPatch({ x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width, height });
  };

  const cancel = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null; onGuidesChange([]);
    const node = elRef.current;
    if (node) { node.style.left = item.x + 'px'; node.style.top = item.y + 'px'; node.style.width = item.width + 'px'; node.style.height = item.height + 'px'; }
  };

  const handles = ['nw','n','ne','e','se','s','sw','w'];
  const handleStyle = (handle: string): React.CSSProperties => ({
    position: 'absolute', width: 9, height: 9, borderRadius: 3, background: '#fff',
    border: '1.5px solid #b83a2d', zIndex: 5, touchAction: 'none',
    left: handle.includes('w') ? -5 : handle.includes('e') ? 'calc(100% - 4px)' : 'calc(50% - 4px)',
    top: handle.includes('n') ? -5 : handle.includes('s') ? 'calc(100% - 4px)' : 'calc(50% - 4px)',
    cursor: handle === 'n' || handle === 's' ? 'ns-resize' : handle === 'e' || handle === 'w' ? 'ew-resize' : handle === 'ne' || handle === 'sw' ? 'nesw-resize' : 'nwse-resize',
  });
  const style = itemStyle(item);
  if (item.type === 'divider') style.background = item.fill || item.borderColor;
  if (editing && !preview && selected) style.overflow = 'visible';

  return <div ref={elRef} data-katoba-added-element={item.id} className={item.hiddenTablet ? 'katoba-added-hidden-tablet' : undefined}
    style={{ ...style, outline: editing && !preview && selected ? '2px solid #b83a2d' : 'none', outlineOffset: 2,
      touchAction: editing && !preview ? 'none' : 'auto' }}
    onPointerDown={event => begin(event, 'move')} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel}
    onClick={event => { if (editing && !preview) { event.preventDefault(); event.stopPropagation(); onSelect(); } }}>
    {item.type === 'image' && item.src ? <img src={item.src} alt={item.alt} style={{ width: '100%', height: '100%', objectFit: item.objectFit || 'cover', borderRadius: item.borderRadius }} /> : null}
    {item.type === 'link' ? <a href={item.href || '#'} style={{ color: item.color, textDecoration: 'underline' }}>{item.text}</a> : null}
    {item.type === 'button' ? <button type="button" disabled={item.disabled} onClick={() => { if ((!editing || preview) && item.href) window.location.assign(item.href); }} style={{ background: item.fill, color: item.color, border: item.borderWidth + 'px solid ' + item.borderColor, borderRadius: item.borderRadius, width: '100%', height: '100%', font: 'inherit' }}>{item.text}</button> : null}
    {item.type === 'checkbox' ? <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={!!item.checked} disabled={editing && !preview} onChange={event => onPatch({ checked: event.target.checked })} />{item.text}</label> : null}
    {item.type === 'ad-slot' ? <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', border: '1px dashed currentColor' }}>{item.text || 'Рекламный слот'}</div> : null}
    {['rectangle','ellipse','divider','badge','text'].includes(item.type) ? item.text : null}
    {editing && !preview && selected ? <>
      <div data-visual-editor style={{ position: 'absolute', right: -2, top: -30, display: 'flex', gap: 4, zIndex: 8 }}>
        <button type="button" title="Дублировать элемент" aria-label="Дублировать элемент" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onDuplicate(); }} className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">⧉</button>
        <button type="button" title="На передний план" aria-label="На передний план" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onPatch({ zIndex: item.zIndex + 1 }); }} className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">↑</button>
        <button type="button" title="На задний план" aria-label="На задний план" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onPatch({ zIndex: Math.max(0, item.zIndex - 1) }); }} className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">↓</button>
        <button type="button" title="Удалить" aria-label="Удалить элемент" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onDelete(); }} className="rounded bg-rose-600 px-1.5 py-0.5 text-xs text-white">×</button>
      </div>
      {handles.map(handle => <div key={handle} role="presentation" aria-label={'Изменить размер ' + handle}
        onPointerDown={event => begin(event, 'resize', handle)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel}
        style={handleStyle(handle)} />)}
    </> : null}
  </div>;
}

export default function EditorElements({ items, editing, preview, selectedId, snapToGrid, gridSize, showGuides, onSelect, onAdd, onPatch, onDelete, onDuplicate }: Props) {
  const target = document.querySelector('main');
  const [guides, setGuides] = useState<Guide[]>([]);
  useEffect(() => { if (!editing || preview) setGuides([]); }, [editing, preview]);
  if (!target) return null;
  if (target instanceof HTMLElement && window.getComputedStyle(target).position === 'static') target.style.position = 'relative';
  const responsiveRules = items.map(item => {
    const className = 'katoba-editor-element-' + item.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const rules = [];
    if (item.hiddenMobile) rules.push('@media (max-width: 639px){.' + className + '{display:none!important}}');
    if (item.hiddenTablet) rules.push('@media (min-width: 640px) and (max-width: 1023px){.' + className + '{display:none!important}}');
    if (item.hiddenDesktop) rules.push('@media (min-width: 1024px){.' + className + '{display:none!important}}');
    return rules.join('');
  }).join('');
  if (items.length === 0 && !editing) return null;
  return createPortal(<div data-katoba-elements-layer style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30 }}>
    <style>{responsiveRules}</style>
    {editing && !preview && guides.map((guide, index) => <div key={index} aria-hidden="true" style={{
      position: 'absolute', pointerEvents: 'none', zIndex: 9999,
      ...(guide.axis === 'x' ? { left: guide.position, top: 0, bottom: 0, width: 1, borderLeft: '1px dashed #e11d48' } :
        { top: guide.position, left: 0, right: 0, height: 1, borderTop: '1px dashed #e11d48' }),
    }} />)}
    {items.map(item => <div key={item.id} className={'katoba-editor-element-' + item.id.replace(/[^a-zA-Z0-9_-]/g, '')} style={{ pointerEvents: 'auto' }}>
      <ElementView item={item} items={items} editing={editing} preview={preview} selected={selectedId === item.id}
        snapToGrid={snapToGrid} gridSize={gridSize} showGuides={showGuides}
        onSelect={() => onSelect(item.id)} onPatch={patch => onPatch(item.id, patch)}
        onGuidesChange={setGuides} onDelete={() => onDelete(item.id)} onDuplicate={() => onDuplicate(item.id)} />
    </div>)}
  </div>, target);
}
