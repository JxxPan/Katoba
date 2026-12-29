import '../styles/katoba-builder-polish.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EditorElements, { type AddedElement, type AddedElementType } from './EditorElements';
import EditorProjectManager, { type ProjectFile, type ChangeRecord } from './EditorProjectManager';

type ElementKind = 'text' | 'button' | 'checkbox' | 'link' | 'image' | 'other';
type Override = {
  text?: string;
  href?: string;
  targetBlank?: boolean;
  src?: string;
  alt?: string;
  checked?: boolean;
  disabled?: boolean;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderRadius?: string | number;
  fontSize?: string | number;
  padding?: string | number;
  margin?: string | number;
  opacity?: string | number;
  width?: string | number;
  widthPhone?: string;
  widthTablet?: string;
  widthDesktop?: string;
  height?: string | number;
  textDecoration?: string;
  type?: AddedElementType;
  label?: string;
  id?: string;
  hidden?: boolean;
  x?: number; y?: number; zIndex?: number;
  rotation?: number; fill?: string; borderWidth?: number;
  fontWeight?: number; lineHeight?: number; textAlign?: 'left'|'center'|'right';
  boxShadow?: string; hiddenMobile?: boolean; hiddenTablet?: boolean; hiddenDesktop?: boolean;
};
type PageData = Record<string, Override>;
type EditorData = { schema: 1; pages: Record<string, PageData> };
const STORAGE_KEY = 'katoba:visual-editor';
const PROJECT_FILES_KEY = 'katoba:visual-editor:files';
const CHANGE_LOG_KEY = 'katoba:visual-editor:changes';
const emptyData: EditorData = { schema: 1, pages: {} };
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function readData(): EditorData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(emptyData);
    const parsed = JSON.parse(raw);
    if (parsed?.schema !== 1 || !parsed.pages || typeof parsed.pages !== 'object') return clone(emptyData);
    return parsed as EditorData;
  } catch { return clone(emptyData); }
}
function pathKey(el: Element, root: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== root) {
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    const siblings = Array.from(parent.children).filter(x => x.tagName === node!.tagName);
    const idx = siblings.indexOf(node);
    parts.unshift(node.tagName.toLowerCase() + ':nth-of-type(' + (idx + 1) + ')');
    node = parent;
  }
  return parts.join(' > ');
}
function kindOf(el: Element): ElementKind {
  const tag = el.tagName.toLowerCase();
  if (tag === 'button') return 'button';
  if (tag === 'a') return 'link';
  if (tag === 'img') return 'image';
  if (tag === 'input' && (el as HTMLInputElement).type === 'checkbox') return 'checkbox';
  if (el.childElementCount === 0 || ['p','h1','h2','h3','h4','span','label','strong','em','small','li'].includes(tag)) return 'text';
  return 'other';
}
function displayName(el: Element): string {
  const kind = kindOf(el);
  const names: Record<ElementKind,string> = { text:'Текст', button:'Кнопка', checkbox:'Галочка', link:'Ссылка', image:'Изображение', other:'Элемент' };
  const txt = (el.textContent || (el as HTMLImageElement).alt || '').trim().replace(/\s+/g,' ');
  return names[kind] + (txt ? ' · ' + txt.slice(0, 42) : ' · ' + el.tagName.toLowerCase());
}
function isEditorNode(el: Element | null): boolean {
  return !!el?.closest('[data-visual-editor]');
}
function getText(el: Element): string {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.getAttribute('aria-label') || el.parentElement?.textContent?.trim() || '';
  if (el instanceof HTMLImageElement) return el.alt || '';
  return el.textContent?.trim() || '';
}

export default function PageEditor({ pageKey }: { pageKey: string }) {
  const [admin, setAdmin] = useState(false);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [themeDisabled, setThemeDisabled] = useState(() => { try { return localStorage.getItem('katoba:theme:disabled') === '1'; } catch { return false; } });
  const [device, setDevice] = useState<'phone'|'tablet'|'desktop'>('desktop');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [gridSize, setGridSize] = useState(8);
  const [data, setData] = useState<EditorData>(readData);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedLabel, setSelectedLabel] = useState('');
  const [kind, setKind] = useState<ElementKind>('other');
  const [properties, setProperties] = useState<Override>({});
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<EditorData[]>([]);
  const [future, setFuture] = useState<EditorData[]>([]);
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>(() => { try { return JSON.parse(localStorage.getItem(PROJECT_FILES_KEY) || '[]') as ProjectFile[]; } catch { return []; } });
  const [changeRecords, setChangeRecords] = useState<ChangeRecord[]>(() => { try { return JSON.parse(localStorage.getItem(CHANGE_LOG_KEY) || '[]') as ChangeRecord[]; } catch { return []; } });
  const rootRef = useRef<HTMLElement | null>(null);
  const root = useCallback(() => {
    // On the admin route, use the dashboard content as the editing canvas.
    // The outer <main> also contains the sidebar, so placing the element layer there
    // makes absolute-positioned test/design elements overlap navigation at 100% zoom.
    return (document.querySelector('.katoba-admin-main') || document.querySelector('main')) as HTMLElement | null;
  }, []);
  const applying = useRef(false);

  useEffect(() => {
    const check = () => {
      try { setAdmin(sessionStorage.getItem('katoba:admin:open') === '1'); } catch { setAdmin(false); }
    };
    const openFromAdmin = () => {
      let authorized = false;
      try { authorized = sessionStorage.getItem('katoba:admin:open') === '1'; } catch { /* доступ закрыт при ошибке хранилища */ }
      if (authorized) { setAdmin(true); setEditing(true); setPreview(false); }
    };
    window.addEventListener('katoba:open-page-editor', openFromAdmin);
    check();
    window.addEventListener('storage', check);
    const interval = window.setInterval(check, 800);
    return () => { window.removeEventListener('storage', check); window.removeEventListener('katoba:open-page-editor', openFromAdmin); window.clearInterval(interval); };
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('katoba-theme-disabled', themeDisabled); try { localStorage.setItem('katoba:theme:disabled', themeDisabled ? '1' : '0'); } catch { /* Выбор темы остаётся в текущем сеансе. */ } }, [themeDisabled]);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('katoba-builder-active', editing && !preview);
    html.classList.toggle('katoba-student-view', editing && preview);
    const scope = root();
    const editable = scope ? Array.from(scope.querySelectorAll('button,a,input,textarea,select,img,p,h1,h2,h3,h4,h5,h6,span,label,strong,em,small,li,blockquote,section,article')) : [];
    editable.forEach(el => el.classList.add('katoba-editable'));
    return () => { html.classList.remove('katoba-builder-active', 'katoba-student-view'); editable.forEach(el => el.classList.remove('katoba-editable')); };
  }, [editing, preview, root]);
  useEffect(() => { try { setThemeDisabled(localStorage.getItem('katoba:theme:disabled') === '1'); } catch { /* Значение по умолчанию. */ } }, [admin]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { setNotice('Не удалось сохранить изменения в браузере.'); } }, [data]);
  useEffect(() => { try { localStorage.setItem(PROJECT_FILES_KEY, JSON.stringify(projectFiles)); } catch { setNotice('Не удалось сохранить файлы проекта: возможно, превышен лимит хранилища браузера.'); } }, [projectFiles]);
  useEffect(() => { try { localStorage.setItem(CHANGE_LOG_KEY, JSON.stringify(changeRecords.slice(-500))); } catch { /* Журнал может не сохраниться при нехватке места. */ } }, [changeRecords]);

  const pageData = data.pages[pageKey] || {};
  const addedElements = Object.entries(pageData).filter(([key, value]) => key.startsWith('element::') && value.id && value.type).map(([, value]) => value as AddedElement);
  useEffect(() => {
    // Keep viewport sizing on the outer page main; root() is the scoped edit canvas.
    const main = document.querySelector('main') as HTMLElement | null;
    if (!editing || !main) return;
    const properties = ['width', 'max-width', 'margin-inline', 'box-sizing'] as const;
    const previous = properties.map(property => ({
      property, value: main.style.getPropertyValue(property), priority: main.style.getPropertyPriority(property),
    }));
    const applyViewport = () => {
      const narrowViewport = window.innerWidth <= 900;
      let width: string;
      let maxWidth: string;
      let marginInline: string;
      if (device === 'phone') {
        width = 'min(375px, 100%)';
        maxWidth = '375px';
        marginInline = 'auto';
      } else if (device === 'tablet') {
        width = 'min(768px, 100%)';
        maxWidth = '768px';
        marginInline = 'auto';
      } else if (narrowViewport) {
        width = 'calc(100% - 1rem)';
        maxWidth = '100%';
        marginInline = '.5rem';
      } else if (window.innerWidth <= 1360) {
        width = 'calc(100vw - 360px)';
        maxWidth = 'calc(100vw - 360px)';
        marginInline = '1rem 344px';
      } else {
        width = 'calc(100vw - 404px)';
        maxWidth = 'calc(100vw - 404px)';
        marginInline = '1rem 388px';
      }
      main.style.setProperty('width', width, 'important');
      main.style.setProperty('max-width', maxWidth, 'important');
      main.style.setProperty('margin-inline', marginInline, 'important');
      main.style.setProperty('box-sizing', 'border-box', 'important');
    };
    applyViewport();
    window.addEventListener('resize', applyViewport);
    return () => {
      window.removeEventListener('resize', applyViewport);
      previous.forEach(({ property, value, priority }) => {
        if (value) main.style.setProperty(property, value, priority);
        else main.style.removeProperty(property);
      });
    };
  }, [editing, device, root]);
  const savePatch = useCallback((key: string, patch: Partial<Override>) => {
    const fields = Object.keys(patch).join(', ');
    setChangeRecords(records => [...records.slice(-499), { id: 'change-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6), page: pageKey, action: key.startsWith('element::') ? 'Изменение элемента' : 'Изменение страницы', target: key, summary: 'Обновлены свойства: '+fields, at: Date.now() }]);
    setData(prev => {
      setHistory(h => [...h.slice(-49), clone(prev)]);
      setFuture([]);
      const page = { ...(prev.pages[pageKey] || {}) };
      page[key] = { ...(page[key] || {}), ...patch };
      return { ...prev, pages: { ...prev.pages, [pageKey]: page } };
    });
  }, [pageKey]);

  useEffect(() => {
    if (!editing || preview) return;
    const scope = root();
    if (!scope) return;
    rootRef.current = scope;
    const applyAll = () => {
      applying.current = true;
      const overrides = data.pages[pageKey] || {};
      scope.querySelectorAll('*').forEach(el => {
        if (isEditorNode(el)) return;
        const key = pathKey(el, scope);
        const ov = overrides[key];
        if (!ov) return;
        if (ov.text !== undefined && kindOf(el) === 'text') el.textContent = ov.text;
        if (ov.href !== undefined && el instanceof HTMLAnchorElement) { el.href = ov.href; el.target = ov.targetBlank ? '_blank' : '_self'; }
        if (ov.src !== undefined && el instanceof HTMLImageElement) el.src = ov.src;
        if (ov.alt !== undefined && el instanceof HTMLImageElement) el.alt = ov.alt;
        if (ov.checked !== undefined && el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = ov.checked;
        if (ov.disabled !== undefined && (el instanceof HTMLButtonElement || el instanceof HTMLInputElement)) el.disabled = ov.disabled;
        const style = (el as HTMLElement).style;
        if (ov.hidden === true) style.display = 'none';
        else if (ov.hidden === false) style.display = '';
        if (ov.color !== undefined) style.color = ov.color;
        if (ov.backgroundColor !== undefined) style.backgroundColor = ov.backgroundColor;
        if (ov.borderColor !== undefined) style.borderColor = ov.borderColor;
        if (ov.borderRadius !== undefined) style.borderRadius = String(ov.borderRadius);
        if (ov.fontSize !== undefined) style.fontSize = String(ov.fontSize);
        if (ov.padding !== undefined) style.padding = String(ov.padding);
        if (ov.margin !== undefined) style.margin = String(ov.margin);
        if (ov.opacity !== undefined) style.opacity = String(ov.opacity);
        const responsiveWidth = device === 'phone' ? ov.widthPhone : device === 'tablet' ? ov.widthTablet : ov.widthDesktop;
        if (responsiveWidth !== undefined && responsiveWidth !== '') style.width = String(responsiveWidth);
        else if (ov.width !== undefined) style.width = String(ov.width);
        if (ov.height !== undefined) style.height = String(ov.height);
        if (ov.textDecoration !== undefined) style.textDecoration = ov.textDecoration;
        if (ov.x !== undefined || ov.y !== undefined) { style.position = 'relative'; if (ov.x !== undefined) style.left = ov.x + 'px'; if (ov.y !== undefined) style.top = ov.y + 'px'; }
        if (ov.zIndex !== undefined) { style.position = style.position || 'relative'; style.zIndex = String(ov.zIndex); }
        if (ov.rotation !== undefined) style.transform = 'rotate(' + ov.rotation + 'deg)';
        if (ov.fill !== undefined) style.backgroundColor = ov.fill;
        if (ov.borderWidth !== undefined) style.borderWidth = ov.borderWidth + 'px';
        if (ov.fontWeight !== undefined) style.fontWeight = String(ov.fontWeight);
        if (ov.lineHeight !== undefined) style.lineHeight = String(ov.lineHeight);
        if (ov.textAlign !== undefined) style.textAlign = ov.textAlign;
        if (ov.boxShadow !== undefined) style.boxShadow = ov.boxShadow;
        if (ov.hiddenMobile) { el.classList.add('katoba-hidden-mobile'); } else el.classList.remove('katoba-hidden-mobile');
        if (ov.hiddenTablet) { el.classList.add('katoba-hidden-tablet'); } else el.classList.remove('katoba-hidden-tablet');
        if (ov.hiddenDesktop) { el.classList.add('katoba-hidden-desktop'); } else el.classList.remove('katoba-hidden-desktop');
      });
      applying.current = false;
    };
    applyAll();
    const observer = new MutationObserver(() => { if (!applying.current) applyAll(); });
    observer.observe(scope, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [editing, preview, data, pageKey, root, device]);

  useEffect(() => {
    if (!editing || preview) return;
    const scope = root();
    if (!scope) return;
    const handleClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || isEditorNode(target)) return;
      const el = target.closest('button,a,input[type="checkbox"],img,p,h1,h2,h3,h4,h5,h6,span,label,strong,em,small,li,blockquote,div,section,article') as HTMLElement | null;
      if (!el || !scope.contains(el)) return;
      event.preventDefault(); event.stopPropagation();
      const key = pathKey(el, scope);
      setSelected(key); setSelectedLabel(displayName(el)); setKind(kindOf(el));
      setProperties({ ...(data.pages[pageKey]?.[key] || {}) });
    };
    const handleDouble = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || isEditorNode(target)) return;
      const el = target.closest('p,h1,h2,h3,h4,h5,h6,span,label,strong,em,small,li,blockquote,a,button') as HTMLElement | null;
      if (!el || !scope.contains(el) || kindOf(el) === 'other') return;
      event.preventDefault(); event.stopPropagation();
      const key = pathKey(el, scope);
      setSelected(key); setSelectedLabel(displayName(el)); setKind(kindOf(el));
      const current = data.pages[pageKey]?.[key] || {};
      setProperties({ ...current, text: current.text ?? getText(el) });
      el.contentEditable = 'true'; el.focus();
      const finish = () => {
        el.contentEditable = 'false';
        const text = el.textContent || '';
        savePatch(key, { text });
        setProperties(p => ({ ...p, text }));
        el.removeEventListener('blur', finish);
      };
      el.addEventListener('blur', finish);
    };
    scope.addEventListener('click', handleClick, true);
    scope.addEventListener('dblclick', handleDouble, true);
    return () => { scope.removeEventListener('click', handleClick, true); scope.removeEventListener('dblclick', handleDouble, true); };
  }, [editing, preview, data, pageKey, root, savePatch]);

  useEffect(() => {
    if (!editing || preview || !selected) return;
    const scope = root();
    if (!scope) return;
    const el = Array.from(scope.querySelectorAll('*')).find(x => pathKey(x, scope) === selected);
    if (!el) return;
    const style = (el as HTMLElement).style;
    style.outline = '2px solid #e11d48';
    style.outlineOffset = '2px';
    style.cursor = 'pointer';
    return () => { style.outline = ''; style.outlineOffset = ''; style.cursor = ''; };
  }, [editing, preview, selected, data, root]);

  const selectedNode = useMemo(() => {
    const scope = root();
    return selected && scope ? Array.from(scope.querySelectorAll('*')).find(x => pathKey(x, scope) === selected) || null : null;
  }, [selected, pageKey, editing]);
  useEffect(() => {
    if (!editing || preview || !selected || selected.startsWith('element::') || !(selectedNode instanceof HTMLElement)) return;
    const node = selectedNode;
    const start = { x: 0, y: 0, left: Number(properties.x ?? 0), top: Number(properties.y ?? 0) };
    let dragging = false;
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || (event.target as Element | null)?.closest('[data-visual-editor],input,textarea,select')) return;
      dragging = true; start.x = event.clientX; start.y = event.clientY;
      start.left = Number(properties.x ?? 0); start.top = Number(properties.y ?? 0);
      node.style.position = 'relative'; node.style.cursor = 'move';
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      if (!dragging) return;
      node.style.left = (start.left + event.clientX - start.x) + 'px';
      node.style.top = (start.top + event.clientY - start.y) + 'px';
    };
    const up = () => {
      if (!dragging) return;
      dragging = false;
      const x = parseFloat(node.style.left) || 0, y = parseFloat(node.style.top) || 0;
      savePatch(selected, { x, y });
    };
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLElement && event.target.isContentEditable) return;
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const x = Number(properties.x ?? 0) + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0);
      const y = Number(properties.y ?? 0) + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
      node.style.position = 'relative'; node.style.left = x + 'px'; node.style.top = y + 'px';
      setProperties(p => ({ ...p, x, y })); savePatch(selected, { x, y });
    };
    node.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => { node.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key); node.style.cursor = ''; };
  }, [editing, preview, selected, selectedNode, properties.x, properties.y, savePatch]);
  const addElement = (type: AddedElementType) => {
    const id = 'el-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const labels: Record<AddedElementType, string> = {
      rectangle:'Прямоугольник', ellipse:'Овал', divider:'Разделитель', badge:'Бейдж',
      text:'Новый текст', link:'Новая ссылка', button:'Новая кнопка', checkbox:'Новая галочка',
      image:'Новое изображение', 'ad-slot':'Рекламный слот',
    };
    const element: AddedElement = {
      id, type, label: labels[type], text: type==='ad-slot'?'Рекламный слот':labels[type],
      href: type==='link' || type==='button' ? '/' : undefined,
      src: type==='image' ? '' : undefined, alt: type==='image' ? 'Изображение' : undefined,
      checked: false, disabled: false, x: 24, y: 120, zIndex: 1, width: type==='divider'?180:220,
      height: type==='divider'?2:type==='ellipse'?120:72, fill: type==='divider'?'#cbd5e1':type==='badge'?'#ffe4e6':'#ffffff',
      color:'#334155', borderColor:'#cbd5e1', borderWidth:type==='divider'?0:1, borderRadius:type==='badge'?999:12,
      rotation:0, opacity:1, padding:12, margin:0, fontSize:16, fontWeight:500, lineHeight:1.4,
      textAlign:'left', boxShadow:'none', hiddenMobile:false, hiddenTablet:false, hiddenDesktop:false,
    };
    savePatch('element::'+id, element);
    setSelected('element::'+id); setSelectedLabel(labels[type]); setKind('other'); setProperties(element);
  };
  const patchAddedElement = (id: string, patch: Partial<AddedElement>) => {
    savePatch('element::'+id, patch);
    if (selected === 'element::'+id) setProperties(current => ({ ...current, ...patch }));
  };
  const duplicateAddedElement = (id: string) => {
    const source = addedElements.find(item => item.id === id);
    if (!source) return;
    const newId = 'el-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const copy: AddedElement = { ...source, id: newId, label: source.label + ' (копия)', x: source.x + 16, y: source.y + 16, zIndex: source.zIndex + 1 };
    savePatch('element::' + newId, copy);
    setSelected('element::' + newId); setSelectedLabel(copy.label); setProperties(copy);
  };
  const duplicateSelectedNode = () => {
    if (!(selectedNode instanceof HTMLElement) || !selected || selected.startsWith('element::')) return;
    const main = root();
    if (!main) return;
    const rect = selectedNode.getBoundingClientRect();
    const canvas = main.getBoundingClientRect();
    const sourceKind = kindOf(selectedNode);
    const type: AddedElementType = sourceKind === 'text' ? 'text' : sourceKind === 'button' ? 'button' : sourceKind === 'link' ? 'link' : sourceKind === 'checkbox' ? 'checkbox' : sourceKind === 'image' ? 'image' : 'rectangle';
    const style = window.getComputedStyle(selectedNode);
    const id = 'el-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const copy: AddedElement = {
      id, type, label: displayName(selectedNode) + ' (копия)', text: getText(selectedNode) || 'Новый элемент',
      href: selectedNode instanceof HTMLAnchorElement ? selectedNode.getAttribute('href') || '/' : undefined,
      src: selectedNode instanceof HTMLImageElement ? selectedNode.currentSrc || selectedNode.src : undefined,
      alt: selectedNode instanceof HTMLImageElement ? selectedNode.alt : undefined,
      checked: selectedNode instanceof HTMLInputElement && selectedNode.type === 'checkbox' ? selectedNode.checked : false,
      disabled: selectedNode instanceof HTMLButtonElement ? selectedNode.disabled : false,
      x: Math.max(0, Math.round(rect.left - canvas.left + 16)), y: Math.max(0, Math.round(rect.top - canvas.top + 16)),
      zIndex: 1, width: Math.max(24, Math.round(rect.width)), height: Math.max(24, Math.round(rect.height)),
      fill: style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)' ? style.backgroundColor : '#ffffff',
      color: style.color || '#334155', borderColor: style.borderColor || '#cbd5e1',
      borderWidth: Math.max(0, parseFloat(style.borderWidth) || 0), borderRadius: Math.max(0, parseFloat(style.borderRadius) || 0),
      rotation: 0, opacity: parseFloat(style.opacity) || 1, padding: Math.max(0, parseFloat(style.padding) || 0),
      margin: 0, fontSize: Math.max(8, parseFloat(style.fontSize) || 16), fontWeight: Number(style.fontWeight) || 500,
      lineHeight: Number(style.lineHeight) > 3 ? 1.4 : Number(style.lineHeight) || 1.4,
      textAlign: style.textAlign === 'center' || style.textAlign === 'right' ? style.textAlign : 'left',
      boxShadow: style.boxShadow || 'none', hiddenMobile: false, hiddenTablet: false, hiddenDesktop: false,
    };
    savePatch('element::' + id, copy);
    setSelected('element::' + id); setSelectedLabel(copy.label); setKind('other'); setProperties(copy);
  };
  const deleteAddedElement = (id: string) => {
    setChangeRecords(records => [...records.slice(-499), { id: 'change-'+Date.now().toString(36), page: pageKey, action: 'Удаление элемента', target: id, summary: 'Элемент удалён из визуальной композиции.', at: Date.now() }]);
    setData(prev => {
      setHistory(h => [...h.slice(-49), clone(prev)]); setFuture([]);
      const page = { ...(prev.pages[pageKey] || {}) }; delete page['element::'+id];
      return { ...prev, pages: { ...prev.pages, [pageKey]: page } };
    });
    if (selected === 'element::'+id) { setSelected(null); setProperties({}); }
  };
  const resetSelected = () => {
    if (!selected) return;
    if (selected.startsWith('element::')) {
      const current = addedElements.find(item => item.id === selected.slice('element::'.length));
      if (!current) return;
      const defaults: Partial<AddedElement> = {
        x: 24, y: 120, zIndex: 1, rotation: 0,
        width: current.type === 'divider' ? 180 : 220,
        height: current.type === 'divider' ? 2 : current.type === 'ellipse' ? 120 : 72,
        fill: current.type === 'divider' ? '#cbd5e1' : current.type === 'badge' ? '#ffe4e6' : '#ffffff',
        color: '#334155', borderColor: '#cbd5e1', borderWidth: current.type === 'divider' ? 0 : 1,
        borderRadius: current.type === 'badge' ? 999 : 12, opacity: 1, padding: 12, margin: 0,
        fontSize: 16, fontWeight: 500, lineHeight: 1.4, textAlign: 'left', boxShadow: 'none',
        hiddenMobile: false, hiddenTablet: false, hiddenDesktop: false,
      };
      savePatch(selected, defaults);
      setProperties({ ...current, ...defaults });
      setNotice('Оформление элемента сброшено. Содержимое сохранено.');
      return;
    }
    setChangeRecords(records => [...records.slice(-499), {
      id: 'change-' + Date.now().toString(36), page: pageKey, action: 'Сброс оформления',
      target: selected, summary: 'Удалены визуальные переопределения выбранного элемента.', at: Date.now(),
    }]);
    setData(prev => {
      setHistory(h => [...h.slice(-49), clone(prev)]); setFuture([]);
      const page = { ...(prev.pages[pageKey] || {}) };
      delete page[selected];
      return { ...prev, pages: { ...prev.pages, [pageKey]: page } };
    });
    setSelected(null); setProperties({}); setNotice('Оформление элемента возвращено к исходному.');
  };
  const change = (key: keyof Override, value: string | boolean) => {
    if (!selected) return;
    const next = { ...properties, [key]: value };
    setProperties(next);
    savePatch(selected, { [key]: value });
  };
  const undo = () => {
    if (!history.length) return;
    const previous = history[history.length - 1];
    setFuture(f => [clone(data), ...f]); setHistory(h => h.slice(0, -1)); setData(clone(previous));
  };
  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setHistory(h => [...h, clone(data)]); setFuture(f => f.slice(1)); setData(clone(next));
  };
  useEffect(() => {
    if (!editing || preview) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target instanceof HTMLElement && target.isContentEditable;
      if (typing) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; }
      if (event.key === 'Escape') { setSelected(null); setProperties({}); return; }
      if (!selected?.startsWith('element::')) return;
      const elementId = selected.slice('element::'.length);
      if (mod && event.key.toLowerCase() === 'd') { event.preventDefault(); duplicateAddedElement(elementId); return; }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteAddedElement(elementId); return; }
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const x = Number(properties.x ?? 0) + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0);
        const y = Number(properties.y ?? 0) + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
        setProperties(p => ({ ...p, x, y }));
        savePatch(selected, { x, y });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, preview, selected, properties.x, properties.y, undo, redo, duplicateAddedElement, deleteAddedElement, savePatch]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = 'katoba-visual-editor.json'; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const visualEditorCloudKey = () => {
    const safePageKey = pageKey.replace(/[^\w./-]/g, '_').slice(0, 140);
    return 'katoba:repo-file:visual-editor/' + safePageKey + '.json';
  };
    const getAdminToken = () => {
    try { return localStorage.getItem('katoba:auth:token') || ''; } catch { return ''; }
  };
  const saveToCloud = async () => {
    const token = getAdminToken();
    if (!token.trim()) {
      setNotice('Для облачного сохранения войдите под учётной записью администратора.');
      return;
    }
    setNotice('Сохранение визуальных изменений в Cloudflare KV…');
    try {
      const response = await fetch('/api/admin-storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ action: 'write', key: visualEditorCloudKey(), value: data }),
      });
      const result = await response.json() as { saved?: boolean; error?: string };
      if (!response.ok || !result.saved) throw new Error(response.status === 401 ? 'Сессия истекла. Войдите снова.' : result.error || 'Ошибка облака: ' + response.status);
      setNotice('Конструктор сохранён в Cloudflare KV для страницы «' + pageKey + '».');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось сохранить конструктор в облако.');
    }
  };
  const loadFromCloud = async () => {
    const token = getAdminToken();
    if (!token.trim()) {
      setNotice('Для загрузки из облака войдите под учётной записью администратора.');
      return;
    }
    setNotice('Загрузка визуальных изменений из Cloudflare KV…');
    try {
      const response = await fetch('/api/admin-storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ action: 'read', key: visualEditorCloudKey() }),
      });
      const result = await response.json() as { value?: unknown; error?: string };
      if (!response.ok) throw new Error(response.status === 401 ? 'Сессия истекла. Войдите снова.' : result.error || 'Ошибка облака: ' + response.status);
      if (result.value === null || result.value === undefined) {
        setNotice('В облаке пока нет сохранения для страницы «' + pageKey + '».');
        return;
      }
      const snapshot = typeof result.value === 'string' ? JSON.parse(result.value) as EditorData : result.value as EditorData;
      if (!snapshot || snapshot.schema !== 1 || !snapshot.pages || typeof snapshot.pages !== 'object') throw new Error('Сохранение в облаке имеет неподдерживаемый формат.');
      setHistory(h => [...h.slice(-49), clone(data)]); setFuture([]);
      setData(current => ({ ...current, pages: { ...current.pages, [pageKey]: snapshot.pages[pageKey] || {} } }));
      setSelected(null); setProperties({});
      setNotice('Визуальные изменения страницы «' + pageKey + '» загружены из Cloudflare KV.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось загрузить конструктор из облака.');
    }
  };
  const importJson = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed?.schema !== 1 || !parsed.pages) throw new Error('Формат файла не поддерживается.');
        setHistory(h => [...h.slice(-49), clone(data)]); setFuture([]); setData(parsed); setNotice('Переопределения импортированы.');
      } catch { setNotice('Не удалось прочитать JSON-файл конструктора.'); } };
      reader.readAsText(file);
    }; input.click();
  };
  const clearPage = () => {
    if (!window.confirm('Удалить все визуальные переопределения текущей страницы?')) return;
    setHistory(h => [...h.slice(-49), clone(data)]); setFuture([]);
    setData(prev => { const pages = { ...prev.pages }; delete pages[pageKey]; return { ...prev, pages }; });
    setSelected(null); setProperties({});
  };

  if (!admin) return null;
  return <div data-visual-editor className="katoba-builder-shell fixed inset-0 z-[100] font-sans">
    {!editing ? <button onClick={() => { setEditing(true); setPreview(false); }} className="pointer-events-auto fixed right-3 top-3 z-[110] rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white shadow-xl hover:bg-rose-700 sm:right-4 sm:top-4 sm:px-4 sm:py-3 sm:text-sm">Редактировать страницу</button> :
    <div className="katoba-builder-inspector fixed inset-y-0 right-0 flex h-screen max-h-screen w-[min(28vw,360px)] min-w-[300px] flex-col overflow-hidden border-l bg-[var(--katoba-card,#fff)] text-[var(--katoba-ink,#0f172a)] shadow-2xl">
      <div className="katoba-builder-toolbar flex items-center gap-2 border-b bg-slate-900 px-3 py-3 text-white">
        <b className="mr-auto text-sm">Конструктор · {pageKey}</b>
        <button title="Отмена" onClick={undo} disabled={!history.length} className="rounded px-2 py-1 hover:bg-white/10 disabled:opacity-30">↶</button>
        <button title="Повтор" onClick={redo} disabled={!future.length} className="rounded px-2 py-1 hover:bg-white/10 disabled:opacity-30">↷</button>
        <label className="flex items-center gap-1 text-[10px] text-white/80" title="Отключить оформление Katoba"><input type="checkbox" checked={themeDisabled} onChange={e => setThemeDisabled(e.target.checked)} /> Без темы</label>
        <button onClick={() => setPreview(v => !v)} className="rounded-lg bg-white/10 px-2 py-1 text-xs">{preview ? 'Редактор' : 'Глазами ученика'}</button>
        <button onClick={() => { setEditing(false); setPreview(false); setSelected(null); }} className="rounded px-2 py-1 hover:bg-white/10">✕</button>
      </div>
      {!preview && <>
        <div className="katoba-builder-devicebar flex flex-wrap gap-1 border-b p-2">
          {(['phone','tablet','desktop'] as const).map(d => <button key={d} onClick={() => setDevice(d)} className={'flex-1 rounded-lg px-2 py-1.5 text-xs ' + (device===d?'bg-rose-100 text-rose-700':'bg-slate-50')}>{d==='phone'?'Телефон 375px':d==='tablet'?'Планшет 768px':'Десктоп'}</button>)}
          <div className="flex w-full flex-wrap items-center gap-3 border-t pt-2 text-xs text-slate-700">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={snapToGrid} onChange={e=>setSnapToGrid(e.target.checked)} /> Привязка к сетке</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={showGuides} onChange={e=>setShowGuides(e.target.checked)} /> Направляющие</label>
            <label className="ml-auto flex items-center gap-1.5">Сетка
              <select value={gridSize} onChange={e=>setGridSize(Number(e.target.value))} className="rounded border px-1.5 py-1 text-xs"><option value={4}>4 px</option><option value={8}>8 px</option><option value={10}>10 px</option><option value={16}>16 px</option><option value={20}>20 px</option></select>
            </label>
          </div>
        </div>
        <div className="katoba-builder-inspector-content space-y-3 overflow-y-auto p-3">          <section className="rounded-xl border bg-white p-3 text-slate-900">
            <p className="mb-2 text-xs font-semibold">Добавить элемент</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                ['rectangle','Прямоугольник'],['ellipse','Круг / овал'],['divider','Разделитель'],['badge','Плашка / бейдж'],
                ['text','Текст'],['link','Ссылка'],['button','Кнопка'],['checkbox','Галочка'],['image','Картинка'],['ad-slot','Рекламный слот'],
              ] as [AddedElementType,string][]).map(([type,label]) => <button key={type} type="button" onClick={() => addElement(type)} className="rounded-lg border px-2 py-2 text-xs hover:bg-rose-50">{label}</button>)}
            </div>
          </section>
          <section className="rounded-xl border bg-white p-3 text-slate-900">
            <p className="mb-2 text-xs font-semibold">Слои добавленных элементов</p>
            {addedElements.length ? <ol className="space-y-1">{[...addedElements].sort((a,b)=>b.zIndex-a.zIndex).map(item=><li key={item.id}><button type="button" onClick={()=>{setSelected('element::'+item.id);setSelectedLabel(item.label);setProperties(item);setKind('other')}} className={'w-full rounded-lg px-2 py-1.5 text-left text-xs '+(selected==='element::'+item.id?'bg-rose-100 text-rose-800':'hover:bg-slate-50')}>{item.zIndex} · {item.label}</button></li>)}</ol> : <p className="text-xs text-slate-500">Добавленных элементов пока нет.</p>}
          </section>

          <p className="text-xs text-slate-500">Нажмите на элемент страницы для выбора. Двойной щелчок по тексту — редактирование на месте.</p>
          {selected ? <div className="space-y-3">
            <div className="rounded-lg bg-rose-50 p-2 text-sm font-semibold text-rose-800">{selectedLabel}</div>
            <div className="grid grid-cols-3 gap-1">
              <button onClick={()=>selected && savePatch(selected,{zIndex:(properties.zIndex ?? 0)+1})} className="rounded border px-2 py-1 text-xs">Слой вверх</button>
              <button onClick={()=>selected && savePatch(selected,{zIndex:Math.max(0,(properties.zIndex ?? 1)-1)})} className="rounded border px-2 py-1 text-xs">Слой вниз</button>
              <button onClick={resetSelected} className="rounded border px-2 py-1 text-xs">Сброс</button>
              {!selected.startsWith('element::') && <><button onClick={duplicateSelectedNode} className="rounded border px-2 py-1 text-xs">Дублировать</button><button onClick={()=>selected && savePatch(selected,{hidden:true})} className="rounded border border-rose-200 px-2 py-1 text-xs text-rose-700">Скрыть</button></>}
            </div>
            {(kind==='text'||kind==='button'||kind==='link'||kind==='checkbox'||selected.startsWith('element::')) && <label className="block text-xs font-medium">Текст / подпись<textarea value={properties.text ?? ''} onChange={e=>change('text',e.target.value)} rows={3} className="mt-1 block w-full rounded-lg border p-2 text-sm" /></label>}
            {kind==='button' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={properties.disabled ?? (selectedNode instanceof HTMLButtonElement ? selectedNode.disabled : false)} onChange={e=>change('disabled',e.target.checked)} /> Кнопка отключена</label>}
            {kind==='link' && <>
              <label className="block text-xs font-medium">Адрес / маршрут<input value={properties.href ?? (selectedNode instanceof HTMLAnchorElement ? selectedNode.getAttribute('href') || '' : '')} onChange={e=>change('href',e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-sm" /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={properties.targetBlank ?? (selectedNode instanceof HTMLAnchorElement ? selectedNode.target==='_blank' : false)} onChange={e=>change('targetBlank',e.target.checked)} /> Открывать в новой вкладке</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(properties.textDecoration ?? '')==='underline'} onChange={e=>change('textDecoration',e.target.checked?'underline':'none')} /> Подчёркивание</label>
            </>}
            {kind==='checkbox' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={properties.checked ?? (selectedNode instanceof HTMLInputElement ? selectedNode.checked : false)} onChange={e=>change('checked',e.target.checked)} /> Включён по умолчанию</label>}
            {kind==='image' && <>
              <label className="block text-xs font-medium">URL изображения<input value={properties.src ?? (selectedNode instanceof HTMLImageElement ? selectedNode.getAttribute('src') || '' : '')} onChange={e=>change('src',e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-sm" /></label>
              <label className="block text-xs font-medium">Alt-текст<input value={properties.alt ?? (selectedNode instanceof HTMLImageElement ? selectedNode.alt : '')} onChange={e=>change('alt',e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-sm" /></label>
            </>}
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-medium">Сдвиг X (px)<input type="number" value={properties.x ?? 0} onChange={e=>change('x',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Сдвиг Y (px)<input type="number" value={properties.y ?? 0} onChange={e=>change('y',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Ширина (px / % / auto)<input value={properties.width ?? (selectedNode instanceof HTMLElement ? selectedNode.style.width || 'auto' : 'auto')} onChange={e=>change('width',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
              {!selected?.startsWith('element::') && <>
                <label className="text-xs font-medium">Ширина на телефоне<input value={properties.widthPhone ?? ''} placeholder="По умолчанию" onChange={e=>change('widthPhone',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Ширина на планшете<input value={properties.widthTablet ?? ''} placeholder="По умолчанию" onChange={e=>change('widthTablet',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Ширина на ПК<input value={properties.widthDesktop ?? ''} placeholder="По умолчанию" onChange={e=>change('widthDesktop',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
              </>}
              <label className="text-xs font-medium">Высота (px / % / auto)<input value={properties.height ?? (selectedNode instanceof HTMLElement ? selectedNode.style.height || 'auto' : 'auto')} onChange={e=>change('height',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Цвет текста<input type="color" value={properties.color || '#334155'} onChange={e=>change('color',e.target.value)} className="mt-1 h-9 w-full rounded border" /></label>
              <label className="text-xs font-medium">Цвет фона<input type="color" value={properties.backgroundColor || '#ffffff'} onChange={e=>change('backgroundColor',e.target.value)} className="mt-1 h-9 w-full rounded border" /></label>
              {selected.startsWith('element::') && <label className="text-xs font-medium">Заливка фигуры<input type="color" value={typeof properties.fill==='string' ? properties.fill : '#ffffff'} onChange={e=>change('fill',e.target.value)} className="mt-1 h-9 w-full rounded border" /></label>}
              <label className="text-xs font-medium">Цвет рамки<input type="color" value={properties.borderColor || '#e2e8f0'} onChange={e=>change('borderColor',e.target.value)} className="mt-1 h-9 w-full rounded border" /></label>
              <label className="text-xs font-medium">Скругление (px)<input type="number" min="0" value={parseInt(String(properties.borderRadius || '0'),10)} onChange={e=>change('borderRadius',e.target.value+'px')} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Размер шрифта (px)<input type="number" min="8" value={parseInt(String(properties.fontSize || '16'),10)} onChange={e=>change('fontSize',e.target.value+'px')} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Прозрачность (0–1)<input type="number" min="0" max="1" step=".05" value={properties.opacity ?? '1'} onChange={e=>change('opacity',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Внутренний отступ (px)<input type="number" min="0" value={parseInt(String(properties.padding || '0'),10)} onChange={e=>change('padding',e.target.value+'px')} className="mt-1 block w-full rounded border p-2" /></label>
              <label className="text-xs font-medium">Внешний отступ (px)<input type="number" min="0" value={parseInt(String(properties.margin || '0'),10)} onChange={e=>change('margin',e.target.value+'px')} className="mt-1 block w-full rounded border p-2" /></label>
              {kind==='image' && <>
                <label className="text-xs font-medium">Ширина<input value={properties.width || 'auto'} onChange={e=>change('width',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Высота<input value={properties.height || 'auto'} onChange={e=>change('height',e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
              </>}
            </div>
            <div className="grid grid-cols-2 gap-2 border-t pt-3">
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={properties.hiddenMobile ?? false} onChange={e=>change('hiddenMobile',e.target.checked)} /> Скрыть на телефоне</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={properties.hiddenTablet ?? false} onChange={e=>change('hiddenTablet',e.target.checked)} /> Скрыть на планшете</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={properties.hiddenDesktop ?? false} onChange={e=>change('hiddenDesktop',e.target.checked)} /> Скрыть на ПК</label>
            </div>
            {selected.startsWith('element::') && <>
              <div className="grid grid-cols-2 gap-2 border-t pt-3">
                <label className="text-xs font-medium">Поворот (°)<input type="number" value={properties.rotation ?? 0} onChange={e=>change('rotation',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Порядок слоя<input type="number" min="0" value={properties.zIndex ?? 1} onChange={e=>change('zIndex',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Ширина (px)<input type="number" min="1" value={properties.width ?? 220} onChange={e=>change('width',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Высота (px)<input type="number" min="1" value={properties.height ?? 72} onChange={e=>change('height',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Толщина рамки<input type="number" min="0" value={properties.borderWidth ?? 1} onChange={e=>change('borderWidth',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Вес шрифта<select value={properties.fontWeight ?? 500} onChange={e=>change('fontWeight',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2"><option value="400">Обычный</option><option value="500">Средний</option><option value="600">Полужирный</option><option value="700">Жирный</option></select></label>
                <label className="text-xs font-medium">Межстрочный интервал<input type="number" min="0.8" max="3" step="0.1" value={properties.lineHeight ?? 1.4} onChange={e=>change('lineHeight',Number(e.target.value) as unknown as string)} className="mt-1 block w-full rounded border p-2" /></label>
                <label className="text-xs font-medium">Выравнивание<select value={properties.textAlign ?? 'left'} onChange={e=>change('textAlign',e.target.value)} className="mt-1 block w-full rounded border p-2"><option value="left">Слева</option><option value="center">По центру</option><option value="right">Справа</option></select></label>
                <label className="text-xs font-medium">Тень<input value={properties.boxShadow ?? 'none'} onChange={e=>change('boxShadow',e.target.value)} className="mt-1 block w-full rounded border p-2" placeholder="0 4px 12px #0002" /></label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={properties.hiddenMobile ?? false} onChange={e=>change('hiddenMobile',e.target.checked)} /> Скрыть на мобильном</label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={properties.hiddenDesktop ?? false} onChange={e=>change('hiddenDesktop',e.target.checked)} /> Скрыть на ПК</label>
              </div>
            </>}
            <button onClick={()=>{setSelected(null);setProperties({});}} className="w-full rounded-lg border px-3 py-2 text-sm">Снять выделение</button>
          </div> : <div className="rounded-lg border border-dashed p-5 text-center text-sm text-slate-500">Элемент не выбран</div>}
          <div className="border-t pt-3">
            <p className="mb-2 text-xs font-semibold">Данные страницы</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={exportJson} className="rounded-lg border px-3 py-2 text-xs">Экспорт JSON</button>
              <button onClick={importJson} className="rounded-lg border px-3 py-2 text-xs">Импорт JSON</button>
              <button onClick={()=>void saveToCloud()} className="rounded-lg border px-3 py-2 text-xs">Сохранить в облако</button>
              <button onClick={()=>void loadFromCloud()} className="rounded-lg border px-3 py-2 text-xs">Загрузить из облака</button>
              <button onClick={clearPage} className="rounded-lg border border-rose-200 px-3 py-2 text-xs text-rose-700">Очистить страницу</button>
            </div>
            {notice && <p className="mt-2 text-xs text-slate-600">{notice}</p>}
          </div>
          <EditorProjectManager embedded files={projectFiles} changes={changeRecords} onAddFile={file=>setProjectFiles(current=>[...current,file])} onUpdateFile={(id,patch)=>setProjectFiles(current=>current.map(file=>file.id===id?{...file,...patch}:file))} onDeleteFile={id=>setProjectFiles(current=>current.filter(file=>file.id!==id))} onClearChanges={()=>setChangeRecords([])} />
        </div>
      </>}
      {preview && <div className="p-3 text-xs text-slate-500">Предпросмотр ученика включён: рамки и инструменты выбора скрыты. Нажмите «Редактор», чтобы вернуться.</div>}
    </div>}
        {editing && <EditorElements items={addedElements} editing={editing} preview={preview} selectedId={selected?.startsWith('element::') ? selected.slice('element::'.length) : null} snapToGrid={snapToGrid} gridSize={gridSize} showGuides={showGuides} onSelect={id => { setSelected('element::'+id); const item = addedElements.find(x=>x.id===id); if (item) { setProperties(item); setSelectedLabel(item.label); } }} onAdd={addElement} onPatch={patchAddedElement} onDelete={deleteAddedElement} onDuplicate={duplicateAddedElement} />}

  </div>;
}
