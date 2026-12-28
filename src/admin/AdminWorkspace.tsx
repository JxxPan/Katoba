import { useEffect, useMemo, useState } from 'react';

type Change = { id: string; createdAt: string; author: string; section: string; description: string; snapshot: string; status: 'draft' | 'published' };
type Note = { id: string; page: string; text: string; tags: string[]; done: boolean; updatedAt: string };
type UserRole = 'ученик' | 'редактор' | 'администратор' | 'владелец';
type UserAccess = { id: string; name: string; email: string; role: UserRole; created_at?: string; premium?: boolean; premium_until?: number | null; premium_lifetime?: number };
type PermissionOverride = { allow: string[]; deny: string[] };
const PERMISSIONS = [
  { id: 'admin_panel_access', title: 'Доступ в админ-панель', description: 'Разрешает вход и просмотр административного интерфейса Katoba. Отдельные действия внутри панели регулируются другими правами.' },
  { id: 'manage_users', title: 'Просмотр аккаунтов', description: 'Просматривать список пользователей и данные аккаунта в админ-разделе.' },
  { id: 'manage_roles', title: 'Назначение ролей', description: 'Менять стандартную роль пользователя. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_permissions', title: 'Управление индивидуальными правами', description: 'Просматривать права пользователей. Изменение набора прав остается только у владельца.' },
  { id: 'delete_users', title: 'Удаление аккаунтов', description: 'Удалять пользовательские аккаунты из D1. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_premium', title: 'Управление Premium', description: 'Выдавать, продлевать и отзывать Premium.' },
  { id: 'reset_sessions', title: 'Сброс сессий', description: 'Завершать активные сессии пользователей.' },
  { id: 'view_audit', title: 'Просмотр журнала действий', description: 'Читать журнал административных операций.' },
  { id: 'manage_content', title: 'Чтение материалов', description: 'Загружать опубликованные учебные материалы из Cloudflare KV.' },
  { id: 'publish_content', title: 'Публикация материалов', description: 'Публиковать валидированный учебный контент в Cloudflare KV.' },
  { id: 'manage_announcements', title: 'Управление объявлениями', description: 'Создавать, изменять, отключать и удалять объявления сайта.' },
  { id: 'manage_storage', title: 'Административное хранилище', description: 'Читать и записывать данные рабочего пространства и резервные копии в Cloudflare KV.' },
] as const;
type AuditEntry = { id: string; actor_email: string; action: string; target_id: string; target_email: string; old_role: string | null; new_role: string | null; created_at: string };
type FileEntry = { path: string; content: string };
const CHANGES_KEY = 'katoba:admin:changes';
const NOTES_KEY = 'katoba:admin:notes';
const USERS_KEY = 'katoba:admin:users';
const CACHE_KEY = 'katoba:admin:cloud-cache';
const BACKUP_VERSION = 1;
const backupKeys = [CHANGES_KEY, NOTES_KEY, USERS_KEY, CACHE_KEY] as const;

const safeRead = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };
const saveLocal = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* браузерное хранилище недоступно */ } };
const files = Object.entries(import.meta.glob('/src/**/*.{ts,tsx,css,json,md}', { query: '?raw', import: 'default', eager: true }))
  .map(([path, content]) => ({ path: path.replace(/^\//, ''), content: String(content) }))
  .sort((a, b) => a.path.localeCompare(b.path));
const fieldClass = 'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-100';
const buttonClass = 'rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50';

async function cloudRequest(action: 'read' | 'write', key: string, value?: unknown) {
  let token = '';
  try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
  if (!token) throw new Error('Войдите под администраторским аккаунтом.');
  const response = await fetch('/api/admin-storage', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, key, value }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Ошибка облака: ${response.status}`);
  return result as { value?: unknown };
}

export default function AdminWorkspace({ pageKey, initialTab = 'files' }: { pageKey: string; initialTab?: 'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications' }) {
  const [tab, setTab] = useState<'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications'>(initialTab);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(files[0]?.path ?? '');
  const [draft, setDraft] = useState(files[0]?.content ?? '');
  const [status, setStatus] = useState('Локальные данные доступны.');
  const [changes, setChanges] = useState<Change[]>(() => safeRead(CHANGES_KEY, []));
  const [notes, setNotes] = useState<Note[]>(() => safeRead(NOTES_KEY, []));
  const [users, setUsers] = useState<UserAccess[]>([]);
  const [roleFilter, setRoleFilter] = useState<UserRole | 'все'>('все');
  const [usersStatus, setUsersStatus] = useState('Откройте вкладку, чтобы загрузить список аккаунтов с сервера.');
  const [usersLoading, setUsersLoading] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [editingPermissionsUserId, setEditingPermissionsUserId] = useState<string | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<PermissionOverride>({allow:[],deny:[]});
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsStatus, setPermissionsStatus] = useState('Выберите пользователя для просмотра индивидуальных прав.');
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditStatus, setAuditStatus] = useState('Откройте вкладку для просмотра истории действий.');
  const [auditLoading, setAuditLoading] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [announcementStatus, setAnnouncementStatus] = useState('Объявление можно опубликовать для всех посетителей сайта.');
  const [announcementLoading, setAnnouncementLoading] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteFilter, setNoteFilter] = useState('');
  const [selectedChange, setSelectedChange] = useState<string | null>(null);
  const filteredFiles = useMemo(() => files.filter(f => f.path.toLowerCase().includes(query.toLowerCase())), [query]);
  const activeFile = files.find(f => f.path === selected);
  const sourceContent = activeFile?.content ?? '';
  const draftChanged = draft !== sourceContent;
  const draftCount = changes.filter(c => c.status === 'draft').length;
  const pendingNotes = notes.filter(n => !n.done).length;
  const exportBackup = () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* экспортируем доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'katoba-admin-backup.json';
    anchor.style.display = 'none'; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    // Some mobile browsers start the download asynchronously; revoke only after it has consumed the Blob URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Резервная копия скачана.');
  };
  const importBackup = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Формат резервной копии не поддерживается.');
          for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
          if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
          for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
          if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) {
            for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
          }
          setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
          setStatus('Резервная копия восстановлена локально.');
        } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить резервную копию.'); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const saveCloudBackup = async () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* сохранены доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    try { await cloudRequest('write', 'katoba:admin:backup:latest', payload); setStatus('Резервная копия сохранена в Cloudflare KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось сохранить облачную копию.'); }
  };
  const restoreCloudBackup = async () => {
    if (!window.confirm('Восстановить локальные данные администратора из последней облачной резервной копии? Текущие локальные данные будут заменены.')) return;
    try {
      const result = await cloudRequest('read', 'katoba:admin:backup:latest');
      const parsed = result.value as any;
      if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Облачная копия отсутствует или имеет неподдерживаемый формат.');
      for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
      if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
      for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
      if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
      setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
      setStatus(`Облачная копия восстановлена локально. Создана: ${parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('ru-RU') : 'дата неизвестна'}.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить облачную копию.'); }
  };

  const loadUsers = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Для просмотра аккаунтов войдите в Katoba под администраторским аккаунтом.'); setUsers([]); return; }
    setUsersLoading(true); setUsersStatus('Загружаем аккаунты из D1…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-users-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(Array.isArray(result.users) ? result.users : []);
      setIsOwner(result.isOwner === true);
      setUsersStatus(`Загружено аккаунтов: ${Array.isArray(result.users) ? result.users.length : 0}. Роли хранятся на сервере.`);
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось загрузить пользователей.'); setUsers([]); }
    finally { setUsersLoading(false); }
  };
  const loadAudit = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setAuditStatus('Требуется активная сессия администратора.'); setAuditEntries([]); return; }
    setAuditLoading(true); setAuditStatus('Загружаем журнал действий…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-audit-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setAuditEntries(Array.isArray(result.entries) ? result.entries : []);
      setAuditStatus(`Записей в журнале: ${Array.isArray(result.entries) ? result.entries.length : 0} (последние 300).`);
    } catch (e) { setAuditStatus(e instanceof Error ? e.message : 'Не удалось получить журнал.'); setAuditEntries([]); }
    finally { setAuditLoading(false); }
  };
  const announcementRequest = async (action: 'admin-announcement-get' | 'admin-announcement-save' | 'admin-announcement-clear', data?: { title: string; message: string; active: boolean }) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...(data ?? {}) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const loadAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Загружаем объявление из KV…');
    try {
      const result = await announcementRequest('admin-announcement-get');
      const item = result.announcement;
      setAnnouncementTitle(typeof item?.title === 'string' ? item.title : '');
      setAnnouncementMessage(typeof item?.message === 'string' ? item.message : '');
      setAnnouncementActive(item?.active === true);
      setAnnouncementStatus(item ? `Объявление сохранено ${new Date(item.updatedAt).toLocaleString('ru-RU')}.` : 'В облаке пока нет объявления.');
    } catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось загрузить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const saveAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Сохраняем оповещение…');
    try { const result = await announcementRequest('admin-announcement-save', { title: announcementTitle, message: announcementMessage, active: announcementActive }); setAnnouncementStatus(announcementActive ? 'Объявление опубликовано для посетителей сайта.' : 'Объявление сохранено, но отключено.'); setAnnouncementTitle(result.announcement.title); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось сохранить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const clearAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Удаляем оповещение из облака…');
    try { await announcementRequest('admin-announcement-clear'); setAnnouncementTitle(''); setAnnouncementMessage(''); setAnnouncementActive(false); setAnnouncementStatus('Объявление удалено.'); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось удалить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  useEffect(() => { if (initialTab === 'users') void loadUsers(); else if (initialTab === 'audit') void loadAudit(); else if (initialTab === 'notifications') void loadAnnouncement(); }, [initialTab]);
  const changeUserRole = async (userId: string, role: UserRole) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-role', userId, role }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, role } : u)); setUsersStatus('Роль обновлена в базе аккаунтов.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось обновить роль.'); }
  };
  const permissionRequest = async (action: 'admin-user-permissions-get' | 'admin-user-permissions-set', data: {userId:string;allow?:string[];deny?:string[]}) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...data})});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const openUserPermissions = async (userId:string) => {
    setPermissionsLoading(true); setPermissionsStatus('Загружаем индивидуальные права…'); setEditingPermissionsUserId(userId);
    try {
      const result = await permissionRequest('admin-user-permissions-get',{userId});
      setPermissionDraft({allow:Array.isArray(result.permissions?.allow)?result.permissions.allow:[],deny:Array.isArray(result.permissions?.deny)?result.permissions.deny:[]});
      setPermissionsStatus(`Роль: ${result.role}. Права роли применяются по умолчанию; индивидуальные разрешения/запреты имеют приоритет.`);
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось загрузить права.'); setEditingPermissionsUserId(null); }
    finally { setPermissionsLoading(false); }
  };
  const saveUserPermissions = async () => {
    if (!editingPermissionsUserId) return;
    setPermissionsLoading(true); setPermissionsStatus('Сохраняем индивидуальные права…');
    try {
      await permissionRequest('admin-user-permissions-set',{userId:editingPermissionsUserId,allow:permissionDraft.allow,deny:permissionDraft.deny});
      const saved = await permissionRequest('admin-user-permissions-get',{userId:editingPermissionsUserId});
      const actualAllow: string[] = Array.isArray(saved.permissions?.allow) ? saved.permissions.allow as string[] : [];
      const actualDeny: string[] = Array.isArray(saved.permissions?.deny) ? saved.permissions.deny as string[] : [];
      const matches = permissionDraft.allow.every(id=>actualAllow.includes(id)) && actualAllow.every(id=>permissionDraft.allow.includes(id)) && permissionDraft.deny.every(id=>actualDeny.includes(id)) && actualDeny.every(id=>permissionDraft.deny.includes(id));
      if (!matches) throw new Error('Сервер подтвердил сохранение, но повторное чтение прав не совпало. Повторите попытку.');
      setPermissionsStatus('Сохранено и проверено повторным чтением с сервера.');
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось сохранить права.'); }
    finally { setPermissionsLoading(false); }
  };
  const togglePermission = (id:string, mode:'allow'|'deny', checked:boolean) => {
    setPermissionDraft(current => {
      const other = mode === 'allow' ? 'deny' : 'allow';
      return {...current,[mode]:checked ? [...current[mode].filter(x=>x!==id),id] : current[mode].filter(x=>x!==id),[other]:current[other].filter(x=>x!==id)};
    });
  };
  const deleteUser = async (user:UserAccess) => {
    if (!window.confirm(`Удалить аккаунт ${user.name} (${user.email})? Это действие необратимо. Удаление владельца запрещено.`)) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Удаляем аккаунт…');
    try {
      const response = await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action:'admin-user-delete',userId:user.id,confirm:true})});
      const result = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(current=>current.filter(x=>x.id!==user.id));
      if(editingPermissionsUserId===user.id) setEditingPermissionsUserId(null);
      setUsersStatus('Аккаунт удалён. Операция записана в журнал действий.');
    } catch(e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось удалить аккаунт.'); }
  };
  const resetUserSessions = async (userId: string) => {
    if (!window.confirm('Завершить все активные сессии выбранного пользователя? Ему потребуется войти снова.')) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Завершаем активные сессии пользователя…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-sessions-reset', userId }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsersStatus('Все активные сессии пользователя завершены. Действие записано в журнал.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось завершить сессии пользователя.'); }
  };
  const changePremium = async (userId: string, premiumAction: 'grant' | 'lifetime' | 'revoke') => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Обновляем статус Premium на сервере…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-premium-set', userId, premiumAction, days: 30 }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, premium: result.premium === true, premium_until: result.premiumUntil ?? null, premium_lifetime: result.premiumLifetime ? 1 : 0 } : u));
      setUsersStatus(premiumAction === 'grant' ? 'Premium выдан на 30 дней.' : premiumAction === 'lifetime' ? 'Бессрочный Premium выдан.' : 'Premium отозван.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось изменить Premium.'); }
  };
  const setChangesPersist = (next: Change[]) => { setChanges(next); saveLocal(CHANGES_KEY, next); };
  const setNotesPersist = (next: Note[]) => { setNotes(next); saveLocal(NOTES_KEY, next); };
  const setUsersPersist = (next: UserAccess[]) => { setUsers(next); saveLocal(USERS_KEY, next); };
  const addChange = (section: string, description: string, snapshot: string) => {
    const item: Change = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), author: 'Администратор', section, description, snapshot, status: 'draft' };
    setChangesPersist([item, ...changes]); setStatus('Изменение сохранено локально — не выложено в облако.');
  };
  const saveFileDraft = () => { saveLocal(`katoba:file-draft:${selected}`, draft); addChange('Файлы', `Черновик ${selected}`, draft); };
  const publishChanges = async (ids: string[]) => {
    try {
      const chosen = changes.filter(c => ids.includes(c.id) && c.status === 'draft');
      await cloudRequest('write', 'katoba:admin:changes', chosen);
      const next = changes.map(c => ids.includes(c.id) ? { ...c, status: 'published' as const } : c);
      setChangesPersist(next); saveLocal(CACHE_KEY, { key: 'katoba:admin:changes', value: chosen, savedAt: new Date().toISOString() });
      setStatus(`В облако выложено изменений: ${chosen.length}.`);
    } catch (e) { setStatus(e instanceof Error ? `${e.message} Локальный кэш сохранён.` : 'Не удалось опубликовать. Локальный кэш сохранён.'); }
  };
  const syncFile = async () => {
    try { await cloudRequest('write', `katoba:repo-file:${selected}`, draft); saveLocal(CACHE_KEY, { key: selected, value: draft, savedAt: new Date().toISOString() }); setStatus('Файл сохранён в KV. Репозиторий Git не изменён.'); }
    catch (e) { setStatus(e instanceof Error ? `${e.message} Кэш локальный.` : 'Ошибка записи; кэш локальный.'); saveLocal(`katoba:file-draft:${selected}`, draft); }
  };
  const loadCloudFile = async () => {
    try { const result = await cloudRequest('read', `katoba:repo-file:${selected}`); if (typeof result.value === 'string') setDraft(result.value); setStatus('Содержимое получено из KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Ошибка чтения из облака.'); }
  };
  const addNote = () => { if (!noteText.trim()) return; setNotesPersist([{ id: crypto.randomUUID(), page: pageKey, text: noteText.trim(), tags: noteTags.split(',').map(t => t.trim()).filter(Boolean), done: false, updatedAt: new Date().toISOString() }, ...notes]); setNoteText(''); setNoteTags(''); setStatus('Заметка сохранена локально.'); };
  return <section className="space-y-4 rounded-3xl border border-stone-200 bg-stone-50/70 p-3 text-stone-900 shadow-sm sm:p-5">
    <div className="katoba-admin-workspace-head"><div className="katoba-admin-workspace-title"><span className="katoba-admin-eyebrow">KATOBA / SYSTEM</span><h2>Рабочая область администратора</h2><p>Инструменты управления, содержимым и системными данными.</p></div><div className="katoba-admin-workspace-actions"><button className={buttonClass} onClick={exportBackup}>↓ Резервная копия</button><button className={buttonClass} onClick={importBackup}>↑ Восстановить</button><button className={buttonClass} onClick={() => void saveCloudBackup()}>☁ Сохранить в облако</button><button className={buttonClass} onClick={() => void restoreCloudBackup()}>↻ Восстановить из облака</button></div></div><nav className="katoba-admin-workspace-tabs" aria-label="Разделы рабочей области">{(['files','users','changes','notes','audit','notifications'] as const).map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); if (t === 'users') void loadUsers(); if (t === 'audit') void loadAudit(); if (t === 'notifications') void loadAnnouncement(); }}>{({files:'Файлы',users:'Пользователи',changes:'Изменения',notes:'Заметки',audit:'Журнал действий',notifications:'Оповещения'})[t]}</button>)}</nav>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"><p className="text-xs text-slate-500">Файлов проекта</p><b className="text-lg">{files.length}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Черновиков</p><b className="text-lg">{draftCount}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Заметок в работе</p><b className="text-lg">{pendingNotes}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Аккаунтов из D1</p><b className="text-lg">{users.length}</b></div></div>
    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" role="status" aria-live="polite">{status}</div>
    {tab === 'files' && <div className="grid gap-3 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]">
      <div className="space-y-2"><input className={fieldClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по пути файла"/><div className="max-h-[28rem] overflow-auto rounded-lg border">{filteredFiles.map(f => <button key={f.path} className={`block w-full border-b px-3 py-2 text-left text-xs hover:bg-slate-50 ${selected === f.path ? 'bg-rose-50 font-semibold' : ''}`} onClick={() => { setSelected(f.path); setDraft(safeRead(`katoba:file-draft:${f.path}`, f.content)); }}>{f.path}</button>)}</div></div>
      <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><b className="mr-auto text-sm">{selected}</b><span className={draftChanged ? 'rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800' : 'rounded-md bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800'}>{draftChanged ? 'Есть отличия от исходника' : 'Исходник без изменений'}</span><button className={buttonClass} onClick={() => setDraft(activeFile?.content ?? '')}>Сбросить</button><button className={buttonClass} onClick={() => { void navigator.clipboard.writeText(draft).then(() => setStatus('Содержимое скопировано.')).catch(() => setStatus('Не удалось скопировать.')); }}>Копировать</button><button className={buttonClass} onClick={saveFileDraft}>Сохранить черновик</button><button className={buttonClass} onClick={() => void loadCloudFile()}>Загрузить из облака</button><button className={buttonClass} onClick={() => void syncFile()}>Записать черновик в KV</button></div><textarea className={`${fieldClass} min-h-[28rem] font-mono text-xs`} spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)}/><p className="text-xs text-slate-500">Строк: {draft.split('\n').length}. Редактор показывает исходники из src, но не изменяет файлы репозитория. «Сохранить черновик» хранит локальную копию в браузере; «Записать черновик в KV» сохраняет её в Cloudflare KV и не создаёт Git-коммит.</p></div>
    </div>}
    {tab === 'users' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><input className={fieldClass} placeholder="Поиск ID, имени или email" value={query} onChange={(e) => { setQuery(e.target.value); }}/><select className={fieldClass} value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value as UserRole | 'все'); }}><option value="все">Все роли</option><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option><option value="владелец">Владелец</option></select><button className={buttonClass} onClick={() => void loadUsers()} disabled={usersLoading}>{usersLoading ? 'Загрузка…' : 'Обновить список'}</button></div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{usersStatus}</p>
      <section className="grid gap-3 md:grid-cols-3" aria-label="Описание ролей Katoba">
        
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Ученик</h3><p className="mt-1 text-xs text-slate-600">Учится на курсах, проходит уроки и практику, использует профиль и личный прогресс. По умолчанию не имеет административных разрешений.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Редактор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию может читать опубликованные учебные материалы и публиковать контент. Не управляет пользователями, ролями, Premium, сессиями, объявлениями или журналом.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Администратор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию управляет аккаунтами, Premium, сессиями, журналом, контентом и объявлениями. Назначение ролей, редактирование индивидуальных прав и удаление аккаунтов остаются только у владельца Katoba.</p></article>
      </section>
      <p className="text-xs text-slate-500">Индивидуальные права позволяют точечно добавить разрешение или явно запретить его для выбранного аккаунта. Запрет имеет приоритет над ролью. Сервер проверяет права для каждой защищённой операции.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Аккаунт</th><th className="p-2">Email</th><th className="p-2">Роль</th><th className="p-2">Premium</th><th className="p-2">Создан</th><th className="p-2">Доступ</th></tr></thead><tbody>{users.filter(u => (roleFilter === 'все' || u.role === roleFilter) && `${u.id} ${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase())).map(u => <tr key={u.id} className="border-t"><td className="p-2"><b>{u.name}</b><span className="block text-xs text-slate-500">{u.id}</span></td><td className="p-2">{u.email}</td><td className="p-2">{u.role === 'владелец' ? <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">Владелец · защищённая роль</span> : <select className="rounded border p-1" value={u.role} onChange={e => void changeUserRole(u.id, e.target.value as UserRole)}><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option></select>}</td><td className="p-2"><div className="min-w-[13rem] space-y-1.5"><span className={u.premium ? 'inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800' : 'inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600'}>{u.premium ? (u.premium_lifetime ? '✦ Бессрочный' : u.premium_until ? '✦ До ' + new Date(u.premium_until * 1000).toLocaleDateString('ru-RU') : '✦ Активен') : 'Не активен'}</span><div className="flex flex-wrap gap-1"><button import { useEffect, useMemo, useState } from 'react';

type Change = { id: string; createdAt: string; author: string; section: string; description: string; snapshot: string; status: 'draft' | 'published' };
type Note = { id: string; page: string; text: string; tags: string[]; done: boolean; updatedAt: string };
type UserRole = 'ученик' | 'редактор' | 'администратор' | 'владелец';
type UserAccess = { id: string; name: string; email: string; role: UserRole; created_at?: string; premium?: boolean; premium_until?: number | null; premium_lifetime?: number };
type PermissionOverride = { allow: string[]; deny: string[] };
const PERMISSIONS = [
  { id: 'admin_panel_access', title: 'Доступ в админ-панель', description: 'Разрешает вход и просмотр административного интерфейса Katoba. Отдельные действия внутри панели регулируются другими правами.' },
  { id: 'manage_users', title: 'Просмотр аккаунтов', description: 'Просматривать список пользователей и данные аккаунта в админ-разделе.' },
  { id: 'manage_roles', title: 'Назначение ролей', description: 'Менять стандартную роль пользователя. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_permissions', title: 'Управление индивидуальными правами', description: 'Просматривать права пользователей. Изменение набора прав остается только у владельца.' },
  { id: 'delete_users', title: 'Удаление аккаунтов', description: 'Удалять пользовательские аккаунты из D1. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_premium', title: 'Управление Premium', description: 'Выдавать, продлевать и отзывать Premium.' },
  { id: 'reset_sessions', title: 'Сброс сессий', description: 'Завершать активные сессии пользователей.' },
  { id: 'view_audit', title: 'Просмотр журнала действий', description: 'Читать журнал административных операций.' },
  { id: 'manage_content', title: 'Чтение материалов', description: 'Загружать опубликованные учебные материалы из Cloudflare KV.' },
  { id: 'publish_content', title: 'Публикация материалов', description: 'Публиковать валидированный учебный контент в Cloudflare KV.' },
  { id: 'manage_announcements', title: 'Управление объявлениями', description: 'Создавать, изменять, отключать и удалять объявления сайта.' },
  { id: 'manage_storage', title: 'Административное хранилище', description: 'Читать и записывать данные рабочего пространства и резервные копии в Cloudflare KV.' },
] as const;
type AuditEntry = { id: string; actor_email: string; action: string; target_id: string; target_email: string; old_role: string | null; new_role: string | null; created_at: string };
type FileEntry = { path: string; content: string };
const CHANGES_KEY = 'katoba:admin:changes';
const NOTES_KEY = 'katoba:admin:notes';
const USERS_KEY = 'katoba:admin:users';
const CACHE_KEY = 'katoba:admin:cloud-cache';
const BACKUP_VERSION = 1;
const backupKeys = [CHANGES_KEY, NOTES_KEY, USERS_KEY, CACHE_KEY] as const;

const safeRead = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };
const saveLocal = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* браузерное хранилище недоступно */ } };
const files = Object.entries(import.meta.glob('/src/**/*.{ts,tsx,css,json,md}', { query: '?raw', import: 'default', eager: true }))
  .map(([path, content]) => ({ path: path.replace(/^\//, ''), content: String(content) }))
  .sort((a, b) => a.path.localeCompare(b.path));
const fieldClass = 'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-100';
const buttonClass = 'rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50';

async function cloudRequest(action: 'read' | 'write', key: string, value?: unknown) {
  let token = '';
  try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
  if (!token) throw new Error('Войдите под администраторским аккаунтом.');
  const response = await fetch('/api/admin-storage', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, key, value }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Ошибка облака: ${response.status}`);
  return result as { value?: unknown };
}

export default function AdminWorkspace({ pageKey, initialTab = 'files' }: { pageKey: string; initialTab?: 'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications' }) {
  const [tab, setTab] = useState<'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications'>(initialTab);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(files[0]?.path ?? '');
  const [draft, setDraft] = useState(files[0]?.content ?? '');
  const [status, setStatus] = useState('Локальные данные доступны.');
  const [changes, setChanges] = useState<Change[]>(() => safeRead(CHANGES_KEY, []));
  const [notes, setNotes] = useState<Note[]>(() => safeRead(NOTES_KEY, []));
  const [users, setUsers] = useState<UserAccess[]>([]);
  const [roleFilter, setRoleFilter] = useState<UserRole | 'все'>('все');
  const [usersStatus, setUsersStatus] = useState('Откройте вкладку, чтобы загрузить список аккаунтов с сервера.');
  const [usersLoading, setUsersLoading] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [editingPermissionsUserId, setEditingPermissionsUserId] = useState<string | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<PermissionOverride>({allow:[],deny:[]});
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsStatus, setPermissionsStatus] = useState('Выберите пользователя для просмотра индивидуальных прав.');
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditStatus, setAuditStatus] = useState('Откройте вкладку для просмотра истории действий.');
  const [auditLoading, setAuditLoading] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [announcementStatus, setAnnouncementStatus] = useState('Объявление можно опубликовать для всех посетителей сайта.');
  const [announcementLoading, setAnnouncementLoading] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteFilter, setNoteFilter] = useState('');
  const [selectedChange, setSelectedChange] = useState<string | null>(null);
  const filteredFiles = useMemo(() => files.filter(f => f.path.toLowerCase().includes(query.toLowerCase())), [query]);
  const activeFile = files.find(f => f.path === selected);
  const sourceContent = activeFile?.content ?? '';
  const draftChanged = draft !== sourceContent;
  const draftCount = changes.filter(c => c.status === 'draft').length;
  const pendingNotes = notes.filter(n => !n.done).length;
  const exportBackup = () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* экспортируем доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'katoba-admin-backup.json';
    anchor.style.display = 'none'; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    // Some mobile browsers start the download asynchronously; revoke only after it has consumed the Blob URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Резервная копия скачана.');
  };
  const importBackup = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Формат резервной копии не поддерживается.');
          for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
          if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
          for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
          if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) {
            for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
          }
          setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
          setStatus('Резервная копия восстановлена локально.');
        } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить резервную копию.'); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const saveCloudBackup = async () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* сохранены доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    try { await cloudRequest('write', 'katoba:admin:backup:latest', payload); setStatus('Резервная копия сохранена в Cloudflare KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось сохранить облачную копию.'); }
  };
  const restoreCloudBackup = async () => {
    if (!window.confirm('Восстановить локальные данные администратора из последней облачной резервной копии? Текущие локальные данные будут заменены.')) return;
    try {
      const result = await cloudRequest('read', 'katoba:admin:backup:latest');
      const parsed = result.value as any;
      if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Облачная копия отсутствует или имеет неподдерживаемый формат.');
      for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
      if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
      for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
      if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
      setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
      setStatus(`Облачная копия восстановлена локально. Создана: ${parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('ru-RU') : 'дата неизвестна'}.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить облачную копию.'); }
  };

  const loadUsers = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Для просмотра аккаунтов войдите в Katoba под администраторским аккаунтом.'); setUsers([]); return; }
    setUsersLoading(true); setUsersStatus('Загружаем аккаунты из D1…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-users-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(Array.isArray(result.users) ? result.users : []);
      setIsOwner(result.isOwner === true);
      setUsersStatus(`Загружено аккаунтов: ${Array.isArray(result.users) ? result.users.length : 0}. Роли хранятся на сервере.`);
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось загрузить пользователей.'); setUsers([]); }
    finally { setUsersLoading(false); }
  };
  const loadAudit = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setAuditStatus('Требуется активная сессия администратора.'); setAuditEntries([]); return; }
    setAuditLoading(true); setAuditStatus('Загружаем журнал действий…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-audit-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setAuditEntries(Array.isArray(result.entries) ? result.entries : []);
      setAuditStatus(`Записей в журнале: ${Array.isArray(result.entries) ? result.entries.length : 0} (последние 300).`);
    } catch (e) { setAuditStatus(e instanceof Error ? e.message : 'Не удалось получить журнал.'); setAuditEntries([]); }
    finally { setAuditLoading(false); }
  };
  const announcementRequest = async (action: 'admin-announcement-get' | 'admin-announcement-save' | 'admin-announcement-clear', data?: { title: string; message: string; active: boolean }) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...(data ?? {}) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const loadAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Загружаем объявление из KV…');
    try {
      const result = await announcementRequest('admin-announcement-get');
      const item = result.announcement;
      setAnnouncementTitle(typeof item?.title === 'string' ? item.title : '');
      setAnnouncementMessage(typeof item?.message === 'string' ? item.message : '');
      setAnnouncementActive(item?.active === true);
      setAnnouncementStatus(item ? `Объявление сохранено ${new Date(item.updatedAt).toLocaleString('ru-RU')}.` : 'В облаке пока нет объявления.');
    } catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось загрузить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const saveAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Сохраняем оповещение…');
    try { const result = await announcementRequest('admin-announcement-save', { title: announcementTitle, message: announcementMessage, active: announcementActive }); setAnnouncementStatus(announcementActive ? 'Объявление опубликовано для посетителей сайта.' : 'Объявление сохранено, но отключено.'); setAnnouncementTitle(result.announcement.title); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось сохранить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const clearAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Удаляем оповещение из облака…');
    try { await announcementRequest('admin-announcement-clear'); setAnnouncementTitle(''); setAnnouncementMessage(''); setAnnouncementActive(false); setAnnouncementStatus('Объявление удалено.'); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось удалить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  useEffect(() => { if (initialTab === 'users') void loadUsers(); else if (initialTab === 'audit') void loadAudit(); else if (initialTab === 'notifications') void loadAnnouncement(); }, [initialTab]);
  const changeUserRole = async (userId: string, role: UserRole) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-role', userId, role }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, role } : u)); setUsersStatus('Роль обновлена в базе аккаунтов.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось обновить роль.'); }
  };
  const permissionRequest = async (action: 'admin-user-permissions-get' | 'admin-user-permissions-set', data: {userId:string;allow?:string[];deny?:string[]}) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...data})});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const openUserPermissions = async (userId:string) => {
    setPermissionsLoading(true); setPermissionsStatus('Загружаем индивидуальные права…'); setEditingPermissionsUserId(userId);
    try {
      const result = await permissionRequest('admin-user-permissions-get',{userId});
      setPermissionDraft({allow:Array.isArray(result.permissions?.allow)?result.permissions.allow:[],deny:Array.isArray(result.permissions?.deny)?result.permissions.deny:[]});
      setPermissionsStatus(`Роль: ${result.role}. Права роли применяются по умолчанию; индивидуальные разрешения/запреты имеют приоритет.`);
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось загрузить права.'); setEditingPermissionsUserId(null); }
    finally { setPermissionsLoading(false); }
  };
  const saveUserPermissions = async () => {
    if (!editingPermissionsUserId) return;
    setPermissionsLoading(true); setPermissionsStatus('Сохраняем индивидуальные права…');
    try {
      await permissionRequest('admin-user-permissions-set',{userId:editingPermissionsUserId,allow:permissionDraft.allow,deny:permissionDraft.deny});
      const saved = await permissionRequest('admin-user-permissions-get',{userId:editingPermissionsUserId});
      const actualAllow: string[] = Array.isArray(saved.permissions?.allow) ? saved.permissions.allow as string[] : [];
      const actualDeny: string[] = Array.isArray(saved.permissions?.deny) ? saved.permissions.deny as string[] : [];
      const matches = permissionDraft.allow.every(id=>actualAllow.includes(id)) && actualAllow.every(id=>permissionDraft.allow.includes(id)) && permissionDraft.deny.every(id=>actualDeny.includes(id)) && actualDeny.every(id=>permissionDraft.deny.includes(id));
      if (!matches) throw new Error('Сервер подтвердил сохранение, но повторное чтение прав не совпало. Повторите попытку.');
      setPermissionsStatus('Сохранено и проверено повторным чтением с сервера.');
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось сохранить права.'); }
    finally { setPermissionsLoading(false); }
  };
  const togglePermission = (id:string, mode:'allow'|'deny', checked:boolean) => {
    setPermissionDraft(current => {
      const other = mode === 'allow' ? 'deny' : 'allow';
      return {...current,[mode]:checked ? [...current[mode].filter(x=>x!==id),id] : current[mode].filter(x=>x!==id),[other]:current[other].filter(x=>x!==id)};
    });
  };
  const deleteUser = async (user:UserAccess) => {
    if (!window.confirm(`Удалить аккаунт ${user.name} (${user.email})? Это действие необратимо. Удаление владельца запрещено.`)) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Удаляем аккаунт…');
    try {
      const response = await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action:'admin-user-delete',userId:user.id,confirm:true})});
      const result = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(current=>current.filter(x=>x.id!==user.id));
      if(editingPermissionsUserId===user.id) setEditingPermissionsUserId(null);
      setUsersStatus('Аккаунт удалён. Операция записана в журнал действий.');
    } catch(e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось удалить аккаунт.'); }
  };
  const resetUserSessions = async (userId: string) => {
    if (!window.confirm('Завершить все активные сессии выбранного пользователя? Ему потребуется войти снова.')) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Завершаем активные сессии пользователя…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-sessions-reset', userId }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsersStatus('Все активные сессии пользователя завершены. Действие записано в журнал.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось завершить сессии пользователя.'); }
  };
  const changePremium = async (userId: string, premiumAction: 'grant' | 'lifetime' | 'revoke') => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Обновляем статус Premium на сервере…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-premium-set', userId, premiumAction, days: 30 }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, premium: result.premium === true, premium_until: result.premiumUntil ?? null, premium_lifetime: result.premiumLifetime ? 1 : 0 } : u));
      setUsersStatus(premiumAction === 'grant' ? 'Premium выдан на 30 дней.' : premiumAction === 'lifetime' ? 'Бессрочный Premium выдан.' : 'Premium отозван.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось изменить Premium.'); }
  };
  const setChangesPersist = (next: Change[]) => { setChanges(next); saveLocal(CHANGES_KEY, next); };
  const setNotesPersist = (next: Note[]) => { setNotes(next); saveLocal(NOTES_KEY, next); };
  const setUsersPersist = (next: UserAccess[]) => { setUsers(next); saveLocal(USERS_KEY, next); };
  const addChange = (section: string, description: string, snapshot: string) => {
    const item: Change = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), author: 'Администратор', section, description, snapshot, status: 'draft' };
    setChangesPersist([item, ...changes]); setStatus('Изменение сохранено локально — не выложено в облако.');
  };
  const saveFileDraft = () => { saveLocal(`katoba:file-draft:${selected}`, draft); addChange('Файлы', `Черновик ${selected}`, draft); };
  const publishChanges = async (ids: string[]) => {
    try {
      const chosen = changes.filter(c => ids.includes(c.id) && c.status === 'draft');
      await cloudRequest('write', 'katoba:admin:changes', chosen);
      const next = changes.map(c => ids.includes(c.id) ? { ...c, status: 'published' as const } : c);
      setChangesPersist(next); saveLocal(CACHE_KEY, { key: 'katoba:admin:changes', value: chosen, savedAt: new Date().toISOString() });
      setStatus(`В облако выложено изменений: ${chosen.length}.`);
    } catch (e) { setStatus(e instanceof Error ? `${e.message} Локальный кэш сохранён.` : 'Не удалось опубликовать. Локальный кэш сохранён.'); }
  };
  const syncFile = async () => {
    try { await cloudRequest('write', `katoba:repo-file:${selected}`, draft); saveLocal(CACHE_KEY, { key: selected, value: draft, savedAt: new Date().toISOString() }); setStatus('Файл сохранён в KV. Репозиторий Git не изменён.'); }
    catch (e) { setStatus(e instanceof Error ? `${e.message} Кэш локальный.` : 'Ошибка записи; кэш локальный.'); saveLocal(`katoba:file-draft:${selected}`, draft); }
  };
  const loadCloudFile = async () => {
    try { const result = await cloudRequest('read', `katoba:repo-file:${selected}`); if (typeof result.value === 'string') setDraft(result.value); setStatus('Содержимое получено из KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Ошибка чтения из облака.'); }
  };
  const addNote = () => { if (!noteText.trim()) return; setNotesPersist([{ id: crypto.randomUUID(), page: pageKey, text: noteText.trim(), tags: noteTags.split(',').map(t => t.trim()).filter(Boolean), done: false, updatedAt: new Date().toISOString() }, ...notes]); setNoteText(''); setNoteTags(''); setStatus('Заметка сохранена локально.'); };
  return <section className="space-y-4 rounded-3xl border border-stone-200 bg-stone-50/70 p-3 text-stone-900 shadow-sm sm:p-5">
    <div className="katoba-admin-workspace-head"><div className="katoba-admin-workspace-title"><span className="katoba-admin-eyebrow">KATOBA / SYSTEM</span><h2>Рабочая область администратора</h2><p>Инструменты управления, содержимым и системными данными.</p></div><div className="katoba-admin-workspace-actions"><button className={buttonClass} onClick={exportBackup}>↓ Резервная копия</button><button className={buttonClass} onClick={importBackup}>↑ Восстановить</button><button className={buttonClass} onClick={() => void saveCloudBackup()}>☁ Сохранить в облако</button><button className={buttonClass} onClick={() => void restoreCloudBackup()}>↻ Восстановить из облака</button></div></div><nav className="katoba-admin-workspace-tabs" aria-label="Разделы рабочей области">{(['files','users','changes','notes','audit','notifications'] as const).map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); if (t === 'users') void loadUsers(); if (t === 'audit') void loadAudit(); if (t === 'notifications') void loadAnnouncement(); }}>{({files:'Файлы',users:'Пользователи',changes:'Изменения',notes:'Заметки',audit:'Журнал действий',notifications:'Оповещения'})[t]}</button>)}</nav>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"><p className="text-xs text-slate-500">Файлов проекта</p><b className="text-lg">{files.length}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Черновиков</p><b className="text-lg">{draftCount}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Заметок в работе</p><b className="text-lg">{pendingNotes}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Аккаунтов из D1</p><b className="text-lg">{users.length}</b></div></div>
    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" role="status" aria-live="polite">{status}</div>
    {tab === 'files' && <div className="grid gap-3 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]">
      <div className="space-y-2"><input className={fieldClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по пути файла"/><div className="max-h-[28rem] overflow-auto rounded-lg border">{filteredFiles.map(f => <button key={f.path} className={`block w-full border-b px-3 py-2 text-left text-xs hover:bg-slate-50 ${selected === f.path ? 'bg-rose-50 font-semibold' : ''}`} onClick={() => { setSelected(f.path); setDraft(safeRead(`katoba:file-draft:${f.path}`, f.content)); }}>{f.path}</button>)}</div></div>
      <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><b className="mr-auto text-sm">{selected}</b><span className={draftChanged ? 'rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800' : 'rounded-md bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800'}>{draftChanged ? 'Есть отличия от исходника' : 'Исходник без изменений'}</span><button className={buttonClass} onClick={() => setDraft(activeFile?.content ?? '')}>Сбросить</button><button className={buttonClass} onClick={() => { void navigator.clipboard.writeText(draft).then(() => setStatus('Содержимое скопировано.')).catch(() => setStatus('Не удалось скопировать.')); }}>Копировать</button><button className={buttonClass} onClick={saveFileDraft}>Сохранить черновик</button><button className={buttonClass} onClick={() => void loadCloudFile()}>Загрузить из облака</button><button className={buttonClass} onClick={() => void syncFile()}>Записать черновик в KV</button></div><textarea className={`${fieldClass} min-h-[28rem] font-mono text-xs`} spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)}/><p className="text-xs text-slate-500">Строк: {draft.split('\n').length}. Редактор показывает исходники из src, но не изменяет файлы репозитория. «Сохранить черновик» хранит локальную копию в браузере; «Записать черновик в KV» сохраняет её в Cloudflare KV и не создаёт Git-коммит.</p></div>
    </div>}
    {tab === 'users' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><input className={fieldClass} placeholder="Поиск ID, имени или email" value={query} onChange={(e) => { setQuery(e.target.value); }}/><select className={fieldClass} value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value as UserRole | 'все'); }}><option value="все">Все роли</option><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option><option value="владелец">Владелец</option></select><button className={buttonClass} onClick={() => void loadUsers()} disabled={usersLoading}>{usersLoading ? 'Загрузка…' : 'Обновить список'}</button></div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{usersStatus}</p>
      <section className="grid gap-3 md:grid-cols-3" aria-label="Описание ролей Katoba">
        
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Ученик</h3><p className="mt-1 text-xs text-slate-600">Учится на курсах, проходит уроки и практику, использует профиль и личный прогресс. По умолчанию не имеет административных разрешений.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Редактор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию может читать опубликованные учебные материалы и публиковать контент. Не управляет пользователями, ролями, Premium, сессиями, объявлениями или журналом.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Администратор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию управляет аккаунтами, Premium, сессиями, журналом, контентом и объявлениями. Назначение ролей, редактирование индивидуальных прав и удаление аккаунтов остаются только у владельца Katoba.</p></article>
      </section>
      <p className="text-xs text-slate-500">Индивидуальные права позволяют точечно добавить разрешение или явно запретить его для выбранного аккаунта. Запрет имеет приоритет над ролью. Сервер проверяет права для каждой защищённой операции.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Аккаунт</th><th className="p-2">Email</th><th className="p-2">Роль</th><th className="p-2">Premium</th><th className="p-2">Создан</th><th className="p-2">Доступ</th></tr></thead><tbody>{users.filter(u => (roleFilter === 'все' || u.role === roleFilter) && `${u.id} ${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase())).map(u => <tr key={u.id} className="border-t"><td className="p-2"><b>{u.name}</b><span className="block text-xs text-slate-500">{u.id}</span></td><td className="p-2">{u.email}</td><td className="p-2">{u.role === 'владелец' ? <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">Владелец · защищённая роль</span> : <select className="rounded border p-1" value={u.role} onChange={e => void changeUserRole(u.id, e.target.value as UserRole)}><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option></select>}</td><td className="p-2"><div className="min-w-[13rem] space-y-1.5"><span className={u.premium ? 'inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800' : 'inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600'}>{u.premium ? (u.premium_lifetime ? '✦ Бессрочный' : u.premium_until ? '✦ До ' + new Date(u.premium_until * 1000).toLocaleDateString('ru-RU') : '✦ Активен') : 'Не активен'}</span><div className="flex flex-wrap gap-1"><button disabled={u.role === 'владелец' && !isOwner} className="rounded border px-1.5 py-1 text-[11px] font-semibold hover:bg-amber-50 disabled:opacity-40" onClick={() => void changePremium(u.id, 'grant')}>+30 дней</button><button import { useEffect, useMemo, useState } from 'react';

type Change = { id: string; createdAt: string; author: string; section: string; description: string; snapshot: string; status: 'draft' | 'published' };
type Note = { id: string; page: string; text: string; tags: string[]; done: boolean; updatedAt: string };
type UserRole = 'ученик' | 'редактор' | 'администратор' | 'владелец';
type UserAccess = { id: string; name: string; email: string; role: UserRole; created_at?: string; premium?: boolean; premium_until?: number | null; premium_lifetime?: number };
type PermissionOverride = { allow: string[]; deny: string[] };
const PERMISSIONS = [
  { id: 'admin_panel_access', title: 'Доступ в админ-панель', description: 'Разрешает вход и просмотр административного интерфейса Katoba. Отдельные действия внутри панели регулируются другими правами.' },
  { id: 'manage_users', title: 'Просмотр аккаунтов', description: 'Просматривать список пользователей и данные аккаунта в админ-разделе.' },
  { id: 'manage_roles', title: 'Назначение ролей', description: 'Менять стандартную роль пользователя. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_permissions', title: 'Управление индивидуальными правами', description: 'Просматривать права пользователей. Изменение набора прав остается только у владельца.' },
  { id: 'delete_users', title: 'Удаление аккаунтов', description: 'Удалять пользовательские аккаунты из D1. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_premium', title: 'Управление Premium', description: 'Выдавать, продлевать и отзывать Premium.' },
  { id: 'reset_sessions', title: 'Сброс сессий', description: 'Завершать активные сессии пользователей.' },
  { id: 'view_audit', title: 'Просмотр журнала действий', description: 'Читать журнал административных операций.' },
  { id: 'manage_content', title: 'Чтение материалов', description: 'Загружать опубликованные учебные материалы из Cloudflare KV.' },
  { id: 'publish_content', title: 'Публикация материалов', description: 'Публиковать валидированный учебный контент в Cloudflare KV.' },
  { id: 'manage_announcements', title: 'Управление объявлениями', description: 'Создавать, изменять, отключать и удалять объявления сайта.' },
  { id: 'manage_storage', title: 'Административное хранилище', description: 'Читать и записывать данные рабочего пространства и резервные копии в Cloudflare KV.' },
] as const;
type AuditEntry = { id: string; actor_email: string; action: string; target_id: string; target_email: string; old_role: string | null; new_role: string | null; created_at: string };
type FileEntry = { path: string; content: string };
const CHANGES_KEY = 'katoba:admin:changes';
const NOTES_KEY = 'katoba:admin:notes';
const USERS_KEY = 'katoba:admin:users';
const CACHE_KEY = 'katoba:admin:cloud-cache';
const BACKUP_VERSION = 1;
const backupKeys = [CHANGES_KEY, NOTES_KEY, USERS_KEY, CACHE_KEY] as const;

const safeRead = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };
const saveLocal = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* браузерное хранилище недоступно */ } };
const files = Object.entries(import.meta.glob('/src/**/*.{ts,tsx,css,json,md}', { query: '?raw', import: 'default', eager: true }))
  .map(([path, content]) => ({ path: path.replace(/^\//, ''), content: String(content) }))
  .sort((a, b) => a.path.localeCompare(b.path));
const fieldClass = 'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-100';
const buttonClass = 'rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50';

async function cloudRequest(action: 'read' | 'write', key: string, value?: unknown) {
  let token = '';
  try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
  if (!token) throw new Error('Войдите под администраторским аккаунтом.');
  const response = await fetch('/api/admin-storage', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, key, value }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Ошибка облака: ${response.status}`);
  return result as { value?: unknown };
}

export default function AdminWorkspace({ pageKey, initialTab = 'files' }: { pageKey: string; initialTab?: 'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications' }) {
  const [tab, setTab] = useState<'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications'>(initialTab);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(files[0]?.path ?? '');
  const [draft, setDraft] = useState(files[0]?.content ?? '');
  const [status, setStatus] = useState('Локальные данные доступны.');
  const [changes, setChanges] = useState<Change[]>(() => safeRead(CHANGES_KEY, []));
  const [notes, setNotes] = useState<Note[]>(() => safeRead(NOTES_KEY, []));
  const [users, setUsers] = useState<UserAccess[]>([]);
  const [roleFilter, setRoleFilter] = useState<UserRole | 'все'>('все');
  const [usersStatus, setUsersStatus] = useState('Откройте вкладку, чтобы загрузить список аккаунтов с сервера.');
  const [usersLoading, setUsersLoading] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [editingPermissionsUserId, setEditingPermissionsUserId] = useState<string | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<PermissionOverride>({allow:[],deny:[]});
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsStatus, setPermissionsStatus] = useState('Выберите пользователя для просмотра индивидуальных прав.');
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditStatus, setAuditStatus] = useState('Откройте вкладку для просмотра истории действий.');
  const [auditLoading, setAuditLoading] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [announcementStatus, setAnnouncementStatus] = useState('Объявление можно опубликовать для всех посетителей сайта.');
  const [announcementLoading, setAnnouncementLoading] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteFilter, setNoteFilter] = useState('');
  const [selectedChange, setSelectedChange] = useState<string | null>(null);
  const filteredFiles = useMemo(() => files.filter(f => f.path.toLowerCase().includes(query.toLowerCase())), [query]);
  const activeFile = files.find(f => f.path === selected);
  const sourceContent = activeFile?.content ?? '';
  const draftChanged = draft !== sourceContent;
  const draftCount = changes.filter(c => c.status === 'draft').length;
  const pendingNotes = notes.filter(n => !n.done).length;
  const exportBackup = () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* экспортируем доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'katoba-admin-backup.json';
    anchor.style.display = 'none'; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    // Some mobile browsers start the download asynchronously; revoke only after it has consumed the Blob URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Резервная копия скачана.');
  };
  const importBackup = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Формат резервной копии не поддерживается.');
          for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
          if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
          for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
          if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) {
            for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
          }
          setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
          setStatus('Резервная копия восстановлена локально.');
        } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить резервную копию.'); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const saveCloudBackup = async () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* сохранены доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    try { await cloudRequest('write', 'katoba:admin:backup:latest', payload); setStatus('Резервная копия сохранена в Cloudflare KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось сохранить облачную копию.'); }
  };
  const restoreCloudBackup = async () => {
    if (!window.confirm('Восстановить локальные данные администратора из последней облачной резервной копии? Текущие локальные данные будут заменены.')) return;
    try {
      const result = await cloudRequest('read', 'katoba:admin:backup:latest');
      const parsed = result.value as any;
      if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Облачная копия отсутствует или имеет неподдерживаемый формат.');
      for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
      if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
      for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
      if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
      setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
      setStatus(`Облачная копия восстановлена локально. Создана: ${parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('ru-RU') : 'дата неизвестна'}.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить облачную копию.'); }
  };

  const loadUsers = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Для просмотра аккаунтов войдите в Katoba под администраторским аккаунтом.'); setUsers([]); return; }
    setUsersLoading(true); setUsersStatus('Загружаем аккаунты из D1…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-users-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(Array.isArray(result.users) ? result.users : []);
      setIsOwner(result.isOwner === true);
      setUsersStatus(`Загружено аккаунтов: ${Array.isArray(result.users) ? result.users.length : 0}. Роли хранятся на сервере.`);
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось загрузить пользователей.'); setUsers([]); }
    finally { setUsersLoading(false); }
  };
  const loadAudit = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setAuditStatus('Требуется активная сессия администратора.'); setAuditEntries([]); return; }
    setAuditLoading(true); setAuditStatus('Загружаем журнал действий…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-audit-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setAuditEntries(Array.isArray(result.entries) ? result.entries : []);
      setAuditStatus(`Записей в журнале: ${Array.isArray(result.entries) ? result.entries.length : 0} (последние 300).`);
    } catch (e) { setAuditStatus(e instanceof Error ? e.message : 'Не удалось получить журнал.'); setAuditEntries([]); }
    finally { setAuditLoading(false); }
  };
  const announcementRequest = async (action: 'admin-announcement-get' | 'admin-announcement-save' | 'admin-announcement-clear', data?: { title: string; message: string; active: boolean }) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...(data ?? {}) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const loadAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Загружаем объявление из KV…');
    try {
      const result = await announcementRequest('admin-announcement-get');
      const item = result.announcement;
      setAnnouncementTitle(typeof item?.title === 'string' ? item.title : '');
      setAnnouncementMessage(typeof item?.message === 'string' ? item.message : '');
      setAnnouncementActive(item?.active === true);
      setAnnouncementStatus(item ? `Объявление сохранено ${new Date(item.updatedAt).toLocaleString('ru-RU')}.` : 'В облаке пока нет объявления.');
    } catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось загрузить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const saveAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Сохраняем оповещение…');
    try { const result = await announcementRequest('admin-announcement-save', { title: announcementTitle, message: announcementMessage, active: announcementActive }); setAnnouncementStatus(announcementActive ? 'Объявление опубликовано для посетителей сайта.' : 'Объявление сохранено, но отключено.'); setAnnouncementTitle(result.announcement.title); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось сохранить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const clearAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Удаляем оповещение из облака…');
    try { await announcementRequest('admin-announcement-clear'); setAnnouncementTitle(''); setAnnouncementMessage(''); setAnnouncementActive(false); setAnnouncementStatus('Объявление удалено.'); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось удалить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  useEffect(() => { if (initialTab === 'users') void loadUsers(); else if (initialTab === 'audit') void loadAudit(); else if (initialTab === 'notifications') void loadAnnouncement(); }, [initialTab]);
  const changeUserRole = async (userId: string, role: UserRole) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-role', userId, role }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, role } : u)); setUsersStatus('Роль обновлена в базе аккаунтов.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось обновить роль.'); }
  };
  const permissionRequest = async (action: 'admin-user-permissions-get' | 'admin-user-permissions-set', data: {userId:string;allow?:string[];deny?:string[]}) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...data})});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const openUserPermissions = async (userId:string) => {
    setPermissionsLoading(true); setPermissionsStatus('Загружаем индивидуальные права…'); setEditingPermissionsUserId(userId);
    try {
      const result = await permissionRequest('admin-user-permissions-get',{userId});
      setPermissionDraft({allow:Array.isArray(result.permissions?.allow)?result.permissions.allow:[],deny:Array.isArray(result.permissions?.deny)?result.permissions.deny:[]});
      setPermissionsStatus(`Роль: ${result.role}. Права роли применяются по умолчанию; индивидуальные разрешения/запреты имеют приоритет.`);
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось загрузить права.'); setEditingPermissionsUserId(null); }
    finally { setPermissionsLoading(false); }
  };
  const saveUserPermissions = async () => {
    if (!editingPermissionsUserId) return;
    setPermissionsLoading(true); setPermissionsStatus('Сохраняем индивидуальные права…');
    try {
      await permissionRequest('admin-user-permissions-set',{userId:editingPermissionsUserId,allow:permissionDraft.allow,deny:permissionDraft.deny});
      const saved = await permissionRequest('admin-user-permissions-get',{userId:editingPermissionsUserId});
      const actualAllow: string[] = Array.isArray(saved.permissions?.allow) ? saved.permissions.allow as string[] : [];
      const actualDeny: string[] = Array.isArray(saved.permissions?.deny) ? saved.permissions.deny as string[] : [];
      const matches = permissionDraft.allow.every(id=>actualAllow.includes(id)) && actualAllow.every(id=>permissionDraft.allow.includes(id)) && permissionDraft.deny.every(id=>actualDeny.includes(id)) && actualDeny.every(id=>permissionDraft.deny.includes(id));
      if (!matches) throw new Error('Сервер подтвердил сохранение, но повторное чтение прав не совпало. Повторите попытку.');
      setPermissionsStatus('Сохранено и проверено повторным чтением с сервера.');
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось сохранить права.'); }
    finally { setPermissionsLoading(false); }
  };
  const togglePermission = (id:string, mode:'allow'|'deny', checked:boolean) => {
    setPermissionDraft(current => {
      const other = mode === 'allow' ? 'deny' : 'allow';
      return {...current,[mode]:checked ? [...current[mode].filter(x=>x!==id),id] : current[mode].filter(x=>x!==id),[other]:current[other].filter(x=>x!==id)};
    });
  };
  const deleteUser = async (user:UserAccess) => {
    if (!window.confirm(`Удалить аккаунт ${user.name} (${user.email})? Это действие необратимо. Удаление владельца запрещено.`)) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Удаляем аккаунт…');
    try {
      const response = await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action:'admin-user-delete',userId:user.id,confirm:true})});
      const result = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(current=>current.filter(x=>x.id!==user.id));
      if(editingPermissionsUserId===user.id) setEditingPermissionsUserId(null);
      setUsersStatus('Аккаунт удалён. Операция записана в журнал действий.');
    } catch(e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось удалить аккаунт.'); }
  };
  const resetUserSessions = async (userId: string) => {
    if (!window.confirm('Завершить все активные сессии выбранного пользователя? Ему потребуется войти снова.')) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Завершаем активные сессии пользователя…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-sessions-reset', userId }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsersStatus('Все активные сессии пользователя завершены. Действие записано в журнал.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось завершить сессии пользователя.'); }
  };
  const changePremium = async (userId: string, premiumAction: 'grant' | 'lifetime' | 'revoke') => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Обновляем статус Premium на сервере…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-premium-set', userId, premiumAction, days: 30 }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, premium: result.premium === true, premium_until: result.premiumUntil ?? null, premium_lifetime: result.premiumLifetime ? 1 : 0 } : u));
      setUsersStatus(premiumAction === 'grant' ? 'Premium выдан на 30 дней.' : premiumAction === 'lifetime' ? 'Бессрочный Premium выдан.' : 'Premium отозван.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось изменить Premium.'); }
  };
  const setChangesPersist = (next: Change[]) => { setChanges(next); saveLocal(CHANGES_KEY, next); };
  const setNotesPersist = (next: Note[]) => { setNotes(next); saveLocal(NOTES_KEY, next); };
  const setUsersPersist = (next: UserAccess[]) => { setUsers(next); saveLocal(USERS_KEY, next); };
  const addChange = (section: string, description: string, snapshot: string) => {
    const item: Change = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), author: 'Администратор', section, description, snapshot, status: 'draft' };
    setChangesPersist([item, ...changes]); setStatus('Изменение сохранено локально — не выложено в облако.');
  };
  const saveFileDraft = () => { saveLocal(`katoba:file-draft:${selected}`, draft); addChange('Файлы', `Черновик ${selected}`, draft); };
  const publishChanges = async (ids: string[]) => {
    try {
      const chosen = changes.filter(c => ids.includes(c.id) && c.status === 'draft');
      await cloudRequest('write', 'katoba:admin:changes', chosen);
      const next = changes.map(c => ids.includes(c.id) ? { ...c, status: 'published' as const } : c);
      setChangesPersist(next); saveLocal(CACHE_KEY, { key: 'katoba:admin:changes', value: chosen, savedAt: new Date().toISOString() });
      setStatus(`В облако выложено изменений: ${chosen.length}.`);
    } catch (e) { setStatus(e instanceof Error ? `${e.message} Локальный кэш сохранён.` : 'Не удалось опубликовать. Локальный кэш сохранён.'); }
  };
  const syncFile = async () => {
    try { await cloudRequest('write', `katoba:repo-file:${selected}`, draft); saveLocal(CACHE_KEY, { key: selected, value: draft, savedAt: new Date().toISOString() }); setStatus('Файл сохранён в KV. Репозиторий Git не изменён.'); }
    catch (e) { setStatus(e instanceof Error ? `${e.message} Кэш локальный.` : 'Ошибка записи; кэш локальный.'); saveLocal(`katoba:file-draft:${selected}`, draft); }
  };
  const loadCloudFile = async () => {
    try { const result = await cloudRequest('read', `katoba:repo-file:${selected}`); if (typeof result.value === 'string') setDraft(result.value); setStatus('Содержимое получено из KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Ошибка чтения из облака.'); }
  };
  const addNote = () => { if (!noteText.trim()) return; setNotesPersist([{ id: crypto.randomUUID(), page: pageKey, text: noteText.trim(), tags: noteTags.split(',').map(t => t.trim()).filter(Boolean), done: false, updatedAt: new Date().toISOString() }, ...notes]); setNoteText(''); setNoteTags(''); setStatus('Заметка сохранена локально.'); };
  return <section className="space-y-4 rounded-3xl border border-stone-200 bg-stone-50/70 p-3 text-stone-900 shadow-sm sm:p-5">
    <div className="katoba-admin-workspace-head"><div className="katoba-admin-workspace-title"><span className="katoba-admin-eyebrow">KATOBA / SYSTEM</span><h2>Рабочая область администратора</h2><p>Инструменты управления, содержимым и системными данными.</p></div><div className="katoba-admin-workspace-actions"><button className={buttonClass} onClick={exportBackup}>↓ Резервная копия</button><button className={buttonClass} onClick={importBackup}>↑ Восстановить</button><button className={buttonClass} onClick={() => void saveCloudBackup()}>☁ Сохранить в облако</button><button className={buttonClass} onClick={() => void restoreCloudBackup()}>↻ Восстановить из облака</button></div></div><nav className="katoba-admin-workspace-tabs" aria-label="Разделы рабочей области">{(['files','users','changes','notes','audit','notifications'] as const).map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); if (t === 'users') void loadUsers(); if (t === 'audit') void loadAudit(); if (t === 'notifications') void loadAnnouncement(); }}>{({files:'Файлы',users:'Пользователи',changes:'Изменения',notes:'Заметки',audit:'Журнал действий',notifications:'Оповещения'})[t]}</button>)}</nav>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"><p className="text-xs text-slate-500">Файлов проекта</p><b className="text-lg">{files.length}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Черновиков</p><b className="text-lg">{draftCount}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Заметок в работе</p><b className="text-lg">{pendingNotes}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Аккаунтов из D1</p><b className="text-lg">{users.length}</b></div></div>
    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" role="status" aria-live="polite">{status}</div>
    {tab === 'files' && <div className="grid gap-3 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]">
      <div className="space-y-2"><input className={fieldClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по пути файла"/><div className="max-h-[28rem] overflow-auto rounded-lg border">{filteredFiles.map(f => <button key={f.path} className={`block w-full border-b px-3 py-2 text-left text-xs hover:bg-slate-50 ${selected === f.path ? 'bg-rose-50 font-semibold' : ''}`} onClick={() => { setSelected(f.path); setDraft(safeRead(`katoba:file-draft:${f.path}`, f.content)); }}>{f.path}</button>)}</div></div>
      <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><b className="mr-auto text-sm">{selected}</b><span className={draftChanged ? 'rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800' : 'rounded-md bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800'}>{draftChanged ? 'Есть отличия от исходника' : 'Исходник без изменений'}</span><button className={buttonClass} onClick={() => setDraft(activeFile?.content ?? '')}>Сбросить</button><button className={buttonClass} onClick={() => { void navigator.clipboard.writeText(draft).then(() => setStatus('Содержимое скопировано.')).catch(() => setStatus('Не удалось скопировать.')); }}>Копировать</button><button className={buttonClass} onClick={saveFileDraft}>Сохранить черновик</button><button className={buttonClass} onClick={() => void loadCloudFile()}>Загрузить из облака</button><button className={buttonClass} onClick={() => void syncFile()}>Записать черновик в KV</button></div><textarea className={`${fieldClass} min-h-[28rem] font-mono text-xs`} spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)}/><p className="text-xs text-slate-500">Строк: {draft.split('\n').length}. Редактор показывает исходники из src, но не изменяет файлы репозитория. «Сохранить черновик» хранит локальную копию в браузере; «Записать черновик в KV» сохраняет её в Cloudflare KV и не создаёт Git-коммит.</p></div>
    </div>}
    {tab === 'users' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><input className={fieldClass} placeholder="Поиск ID, имени или email" value={query} onChange={(e) => { setQuery(e.target.value); }}/><select className={fieldClass} value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value as UserRole | 'все'); }}><option value="все">Все роли</option><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option><option value="владелец">Владелец</option></select><button className={buttonClass} onClick={() => void loadUsers()} disabled={usersLoading}>{usersLoading ? 'Загрузка…' : 'Обновить список'}</button></div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{usersStatus}</p>
      <section className="grid gap-3 md:grid-cols-3" aria-label="Описание ролей Katoba">
        
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Ученик</h3><p className="mt-1 text-xs text-slate-600">Учится на курсах, проходит уроки и практику, использует профиль и личный прогресс. По умолчанию не имеет административных разрешений.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Редактор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию может читать опубликованные учебные материалы и публиковать контент. Не управляет пользователями, ролями, Premium, сессиями, объявлениями или журналом.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Администратор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию управляет аккаунтами, Premium, сессиями, журналом, контентом и объявлениями. Назначение ролей, редактирование индивидуальных прав и удаление аккаунтов остаются только у владельца Katoba.</p></article>
      </section>
      <p className="text-xs text-slate-500">Индивидуальные права позволяют точечно добавить разрешение или явно запретить его для выбранного аккаунта. Запрет имеет приоритет над ролью. Сервер проверяет права для каждой защищённой операции.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Аккаунт</th><th className="p-2">Email</th><th className="p-2">Роль</th><th className="p-2">Premium</th><th className="p-2">Создан</th><th className="p-2">Доступ</th></tr></thead><tbody>{users.filter(u => (roleFilter === 'все' || u.role === roleFilter) && `${u.id} ${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase())).map(u => <tr key={u.id} className="border-t"><td className="p-2"><b>{u.name}</b><span className="block text-xs text-slate-500">{u.id}</span></td><td className="p-2">{u.email}</td><td className="p-2">{u.role === 'владелец' ? <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">Владелец · защищённая роль</span> : <select className="rounded border p-1" value={u.role} onChange={e => void changeUserRole(u.id, e.target.value as UserRole)}><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option></select>}</td><td className="p-2"><div className="min-w-[13rem] space-y-1.5"><span className={u.premium ? 'inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800' : 'inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600'}>{u.premium ? (u.premium_lifetime ? '✦ Бессрочный' : u.premium_until ? '✦ До ' + new Date(u.premium_until * 1000).toLocaleDateString('ru-RU') : '✦ Активен') : 'Не активен'}</span><div className="flex flex-wrap gap-1"><button import { useEffect, useMemo, useState } from 'react';

type Change = { id: string; createdAt: string; author: string; section: string; description: string; snapshot: string; status: 'draft' | 'published' };
type Note = { id: string; page: string; text: string; tags: string[]; done: boolean; updatedAt: string };
type UserRole = 'ученик' | 'редактор' | 'администратор' | 'владелец';
type UserAccess = { id: string; name: string; email: string; role: UserRole; created_at?: string; premium?: boolean; premium_until?: number | null; premium_lifetime?: number };
type PermissionOverride = { allow: string[]; deny: string[] };
const PERMISSIONS = [
  { id: 'admin_panel_access', title: 'Доступ в админ-панель', description: 'Разрешает вход и просмотр административного интерфейса Katoba. Отдельные действия внутри панели регулируются другими правами.' },
  { id: 'manage_users', title: 'Просмотр аккаунтов', description: 'Просматривать список пользователей и данные аккаунта в админ-разделе.' },
  { id: 'manage_roles', title: 'Назначение ролей', description: 'Менять стандартную роль пользователя. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_permissions', title: 'Управление индивидуальными правами', description: 'Просматривать права пользователей. Изменение набора прав остается только у владельца.' },
  { id: 'delete_users', title: 'Удаление аккаунтов', description: 'Удалять пользовательские аккаунты из D1. Доступно только владельцу Katoba.', ownerOnly: true },
  { id: 'manage_premium', title: 'Управление Premium', description: 'Выдавать, продлевать и отзывать Premium.' },
  { id: 'reset_sessions', title: 'Сброс сессий', description: 'Завершать активные сессии пользователей.' },
  { id: 'view_audit', title: 'Просмотр журнала действий', description: 'Читать журнал административных операций.' },
  { id: 'manage_content', title: 'Чтение материалов', description: 'Загружать опубликованные учебные материалы из Cloudflare KV.' },
  { id: 'publish_content', title: 'Публикация материалов', description: 'Публиковать валидированный учебный контент в Cloudflare KV.' },
  { id: 'manage_announcements', title: 'Управление объявлениями', description: 'Создавать, изменять, отключать и удалять объявления сайта.' },
  { id: 'manage_storage', title: 'Административное хранилище', description: 'Читать и записывать данные рабочего пространства и резервные копии в Cloudflare KV.' },
] as const;
type AuditEntry = { id: string; actor_email: string; action: string; target_id: string; target_email: string; old_role: string | null; new_role: string | null; created_at: string };
type FileEntry = { path: string; content: string };
const CHANGES_KEY = 'katoba:admin:changes';
const NOTES_KEY = 'katoba:admin:notes';
const USERS_KEY = 'katoba:admin:users';
const CACHE_KEY = 'katoba:admin:cloud-cache';
const BACKUP_VERSION = 1;
const backupKeys = [CHANGES_KEY, NOTES_KEY, USERS_KEY, CACHE_KEY] as const;

const safeRead = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };
const saveLocal = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* браузерное хранилище недоступно */ } };
const files = Object.entries(import.meta.glob('/src/**/*.{ts,tsx,css,json,md}', { query: '?raw', import: 'default', eager: true }))
  .map(([path, content]) => ({ path: path.replace(/^\//, ''), content: String(content) }))
  .sort((a, b) => a.path.localeCompare(b.path));
const fieldClass = 'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-100';
const buttonClass = 'rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50';

async function cloudRequest(action: 'read' | 'write', key: string, value?: unknown) {
  let token = '';
  try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
  if (!token) throw new Error('Войдите под администраторским аккаунтом.');
  const response = await fetch('/api/admin-storage', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, key, value }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Ошибка облака: ${response.status}`);
  return result as { value?: unknown };
}

export default function AdminWorkspace({ pageKey, initialTab = 'files' }: { pageKey: string; initialTab?: 'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications' }) {
  const [tab, setTab] = useState<'files' | 'users' | 'changes' | 'notes' | 'audit' | 'notifications'>(initialTab);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(files[0]?.path ?? '');
  const [draft, setDraft] = useState(files[0]?.content ?? '');
  const [status, setStatus] = useState('Локальные данные доступны.');
  const [changes, setChanges] = useState<Change[]>(() => safeRead(CHANGES_KEY, []));
  const [notes, setNotes] = useState<Note[]>(() => safeRead(NOTES_KEY, []));
  const [users, setUsers] = useState<UserAccess[]>([]);
  const [roleFilter, setRoleFilter] = useState<UserRole | 'все'>('все');
  const [usersStatus, setUsersStatus] = useState('Откройте вкладку, чтобы загрузить список аккаунтов с сервера.');
  const [usersLoading, setUsersLoading] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [editingPermissionsUserId, setEditingPermissionsUserId] = useState<string | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<PermissionOverride>({allow:[],deny:[]});
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsStatus, setPermissionsStatus] = useState('Выберите пользователя для просмотра индивидуальных прав.');
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditStatus, setAuditStatus] = useState('Откройте вкладку для просмотра истории действий.');
  const [auditLoading, setAuditLoading] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [announcementStatus, setAnnouncementStatus] = useState('Объявление можно опубликовать для всех посетителей сайта.');
  const [announcementLoading, setAnnouncementLoading] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteFilter, setNoteFilter] = useState('');
  const [selectedChange, setSelectedChange] = useState<string | null>(null);
  const filteredFiles = useMemo(() => files.filter(f => f.path.toLowerCase().includes(query.toLowerCase())), [query]);
  const activeFile = files.find(f => f.path === selected);
  const sourceContent = activeFile?.content ?? '';
  const draftChanged = draft !== sourceContent;
  const draftCount = changes.filter(c => c.status === 'draft').length;
  const pendingNotes = notes.filter(n => !n.done).length;
  const exportBackup = () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* экспортируем доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'katoba-admin-backup.json';
    anchor.style.display = 'none'; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    // Some mobile browsers start the download asynchronously; revoke only after it has consumed the Blob URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Резервная копия скачана.');
  };
  const importBackup = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Формат резервной копии не поддерживается.');
          for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
          if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
          for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
          if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) {
            for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
          }
          setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
          setStatus('Резервная копия восстановлена локально.');
        } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить резервную копию.'); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const saveCloudBackup = async () => {
    const fileDrafts: Record<string, string> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith('katoba:file-draft:')) { const value = localStorage.getItem(key); if (value !== null) fileDrafts[key] = value; } } } catch { /* сохранены доступные локальные данные */ }
    fileDrafts[`katoba:file-draft:${selected}`] = draft;
    const payload = { app: 'Katoba admin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: Object.fromEntries(backupKeys.map(key => [key, safeRead(key, key === CACHE_KEY ? {} : [])])), fileDrafts };
    try { await cloudRequest('write', 'katoba:admin:backup:latest', payload); setStatus('Резервная копия сохранена в Cloudflare KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось сохранить облачную копию.'); }
  };
  const restoreCloudBackup = async () => {
    if (!window.confirm('Восстановить локальные данные администратора из последней облачной резервной копии? Текущие локальные данные будут заменены.')) return;
    try {
      const result = await cloudRequest('read', 'katoba:admin:backup:latest');
      const parsed = result.value as any;
      if (parsed?.app !== 'Katoba admin' || parsed?.version !== BACKUP_VERSION || !parsed.data || typeof parsed.data !== 'object') throw new Error('Облачная копия отсутствует или имеет неподдерживаемый формат.');
      for (const key of [CHANGES_KEY, NOTES_KEY, USERS_KEY]) if (key in parsed.data && !Array.isArray(parsed.data[key])) throw new Error('В копии повреждён список данных: ' + key);
      if (CACHE_KEY in parsed.data && (!parsed.data[CACHE_KEY] || typeof parsed.data[CACHE_KEY] !== 'object' || Array.isArray(parsed.data[CACHE_KEY]))) throw new Error('В копии повреждён кэш.');
      for (const key of backupKeys) if (key in parsed.data) saveLocal(key, parsed.data[key]);
      if (parsed.fileDrafts && typeof parsed.fileDrafts === 'object' && !Array.isArray(parsed.fileDrafts)) for (const [key, value] of Object.entries(parsed.fileDrafts)) if (key.startsWith('katoba:file-draft:') && typeof value === 'string') saveLocal(key, value);
      setChanges(safeRead(CHANGES_KEY, [])); setNotes(safeRead(NOTES_KEY, [])); setUsers(safeRead(USERS_KEY, []));
      setStatus(`Облачная копия восстановлена локально. Создана: ${parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('ru-RU') : 'дата неизвестна'}.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Не удалось восстановить облачную копию.'); }
  };

  const loadUsers = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Для просмотра аккаунтов войдите в Katoba под администраторским аккаунтом.'); setUsers([]); return; }
    setUsersLoading(true); setUsersStatus('Загружаем аккаунты из D1…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-users-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(Array.isArray(result.users) ? result.users : []);
      setIsOwner(result.isOwner === true);
      setUsersStatus(`Загружено аккаунтов: ${Array.isArray(result.users) ? result.users.length : 0}. Роли хранятся на сервере.`);
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось загрузить пользователей.'); setUsers([]); }
    finally { setUsersLoading(false); }
  };
  const loadAudit = async () => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setAuditStatus('Требуется активная сессия администратора.'); setAuditEntries([]); return; }
    setAuditLoading(true); setAuditStatus('Загружаем журнал действий…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-audit-list' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setAuditEntries(Array.isArray(result.entries) ? result.entries : []);
      setAuditStatus(`Записей в журнале: ${Array.isArray(result.entries) ? result.entries.length : 0} (последние 300).`);
    } catch (e) { setAuditStatus(e instanceof Error ? e.message : 'Не удалось получить журнал.'); setAuditEntries([]); }
    finally { setAuditLoading(false); }
  };
  const announcementRequest = async (action: 'admin-announcement-get' | 'admin-announcement-save' | 'admin-announcement-clear', data?: { title: string; message: string; active: boolean }) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...(data ?? {}) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const loadAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Загружаем объявление из KV…');
    try {
      const result = await announcementRequest('admin-announcement-get');
      const item = result.announcement;
      setAnnouncementTitle(typeof item?.title === 'string' ? item.title : '');
      setAnnouncementMessage(typeof item?.message === 'string' ? item.message : '');
      setAnnouncementActive(item?.active === true);
      setAnnouncementStatus(item ? `Объявление сохранено ${new Date(item.updatedAt).toLocaleString('ru-RU')}.` : 'В облаке пока нет объявления.');
    } catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось загрузить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const saveAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Сохраняем оповещение…');
    try { const result = await announcementRequest('admin-announcement-save', { title: announcementTitle, message: announcementMessage, active: announcementActive }); setAnnouncementStatus(announcementActive ? 'Объявление опубликовано для посетителей сайта.' : 'Объявление сохранено, но отключено.'); setAnnouncementTitle(result.announcement.title); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось сохранить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  const clearAnnouncement = async () => {
    setAnnouncementLoading(true); setAnnouncementStatus('Удаляем оповещение из облака…');
    try { await announcementRequest('admin-announcement-clear'); setAnnouncementTitle(''); setAnnouncementMessage(''); setAnnouncementActive(false); setAnnouncementStatus('Объявление удалено.'); }
    catch (e) { setAnnouncementStatus(e instanceof Error ? e.message : 'Не удалось удалить объявление.'); }
    finally { setAnnouncementLoading(false); }
  };
  useEffect(() => { if (initialTab === 'users') void loadUsers(); else if (initialTab === 'audit') void loadAudit(); else if (initialTab === 'notifications') void loadAnnouncement(); }, [initialTab]);
  const changeUserRole = async (userId: string, role: UserRole) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-role', userId, role }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, role } : u)); setUsersStatus('Роль обновлена в базе аккаунтов.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось обновить роль.'); }
  };
  const permissionRequest = async (action: 'admin-user-permissions-get' | 'admin-user-permissions-set', data: {userId:string;allow?:string[];deny?:string[]}) => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) throw new Error('Войдите под администраторским аккаунтом.');
    const response = await fetch('/api/auth', {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...data})});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
    return result;
  };
  const openUserPermissions = async (userId:string) => {
    setPermissionsLoading(true); setPermissionsStatus('Загружаем индивидуальные права…'); setEditingPermissionsUserId(userId);
    try {
      const result = await permissionRequest('admin-user-permissions-get',{userId});
      setPermissionDraft({allow:Array.isArray(result.permissions?.allow)?result.permissions.allow:[],deny:Array.isArray(result.permissions?.deny)?result.permissions.deny:[]});
      setPermissionsStatus(`Роль: ${result.role}. Права роли применяются по умолчанию; индивидуальные разрешения/запреты имеют приоритет.`);
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось загрузить права.'); setEditingPermissionsUserId(null); }
    finally { setPermissionsLoading(false); }
  };
  const saveUserPermissions = async () => {
    if (!editingPermissionsUserId) return;
    setPermissionsLoading(true); setPermissionsStatus('Сохраняем индивидуальные права…');
    try {
      await permissionRequest('admin-user-permissions-set',{userId:editingPermissionsUserId,allow:permissionDraft.allow,deny:permissionDraft.deny});
      const saved = await permissionRequest('admin-user-permissions-get',{userId:editingPermissionsUserId});
      const actualAllow: string[] = Array.isArray(saved.permissions?.allow) ? saved.permissions.allow as string[] : [];
      const actualDeny: string[] = Array.isArray(saved.permissions?.deny) ? saved.permissions.deny as string[] : [];
      const matches = permissionDraft.allow.every(id=>actualAllow.includes(id)) && actualAllow.every(id=>permissionDraft.allow.includes(id)) && permissionDraft.deny.every(id=>actualDeny.includes(id)) && actualDeny.every(id=>permissionDraft.deny.includes(id));
      if (!matches) throw new Error('Сервер подтвердил сохранение, но повторное чтение прав не совпало. Повторите попытку.');
      setPermissionsStatus('Сохранено и проверено повторным чтением с сервера.');
    } catch(e) { setPermissionsStatus(e instanceof Error ? e.message : 'Не удалось сохранить права.'); }
    finally { setPermissionsLoading(false); }
  };
  const togglePermission = (id:string, mode:'allow'|'deny', checked:boolean) => {
    setPermissionDraft(current => {
      const other = mode === 'allow' ? 'deny' : 'allow';
      return {...current,[mode]:checked ? [...current[mode].filter(x=>x!==id),id] : current[mode].filter(x=>x!==id),[other]:current[other].filter(x=>x!==id)};
    });
  };
  const deleteUser = async (user:UserAccess) => {
    if (!window.confirm(`Удалить аккаунт ${user.name} (${user.email})? Это действие необратимо. Удаление владельца запрещено.`)) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Удаляем аккаунт…');
    try {
      const response = await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action:'admin-user-delete',userId:user.id,confirm:true})});
      const result = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(current=>current.filter(x=>x.id!==user.id));
      if(editingPermissionsUserId===user.id) setEditingPermissionsUserId(null);
      setUsersStatus('Аккаунт удалён. Операция записана в журнал действий.');
    } catch(e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось удалить аккаунт.'); }
  };
  const resetUserSessions = async (userId: string) => {
    if (!window.confirm('Завершить все активные сессии выбранного пользователя? Ему потребуется войти снова.')) return;
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Завершаем активные сессии пользователя…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-user-sessions-reset', userId }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsersStatus('Все активные сессии пользователя завершены. Действие записано в журнал.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось завершить сессии пользователя.'); }
  };
  const changePremium = async (userId: string, premiumAction: 'grant' | 'lifetime' | 'revoke') => {
    let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
    if (!token) { setUsersStatus('Войдите под администраторским аккаунтом.'); return; }
    setUsersStatus('Обновляем статус Premium на сервере…');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'admin-premium-set', userId, premiumAction, days: 30 }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Ошибка сервера: ${response.status}`);
      setUsers(users.map(u => u.id === userId ? { ...u, premium: result.premium === true, premium_until: result.premiumUntil ?? null, premium_lifetime: result.premiumLifetime ? 1 : 0 } : u));
      setUsersStatus(premiumAction === 'grant' ? 'Premium выдан на 30 дней.' : premiumAction === 'lifetime' ? 'Бессрочный Premium выдан.' : 'Premium отозван.');
    } catch (e) { setUsersStatus(e instanceof Error ? e.message : 'Не удалось изменить Premium.'); }
  };
  const setChangesPersist = (next: Change[]) => { setChanges(next); saveLocal(CHANGES_KEY, next); };
  const setNotesPersist = (next: Note[]) => { setNotes(next); saveLocal(NOTES_KEY, next); };
  const setUsersPersist = (next: UserAccess[]) => { setUsers(next); saveLocal(USERS_KEY, next); };
  const addChange = (section: string, description: string, snapshot: string) => {
    const item: Change = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), author: 'Администратор', section, description, snapshot, status: 'draft' };
    setChangesPersist([item, ...changes]); setStatus('Изменение сохранено локально — не выложено в облако.');
  };
  const saveFileDraft = () => { saveLocal(`katoba:file-draft:${selected}`, draft); addChange('Файлы', `Черновик ${selected}`, draft); };
  const publishChanges = async (ids: string[]) => {
    try {
      const chosen = changes.filter(c => ids.includes(c.id) && c.status === 'draft');
      await cloudRequest('write', 'katoba:admin:changes', chosen);
      const next = changes.map(c => ids.includes(c.id) ? { ...c, status: 'published' as const } : c);
      setChangesPersist(next); saveLocal(CACHE_KEY, { key: 'katoba:admin:changes', value: chosen, savedAt: new Date().toISOString() });
      setStatus(`В облако выложено изменений: ${chosen.length}.`);
    } catch (e) { setStatus(e instanceof Error ? `${e.message} Локальный кэш сохранён.` : 'Не удалось опубликовать. Локальный кэш сохранён.'); }
  };
  const syncFile = async () => {
    try { await cloudRequest('write', `katoba:repo-file:${selected}`, draft); saveLocal(CACHE_KEY, { key: selected, value: draft, savedAt: new Date().toISOString() }); setStatus('Файл сохранён в KV. Репозиторий Git не изменён.'); }
    catch (e) { setStatus(e instanceof Error ? `${e.message} Кэш локальный.` : 'Ошибка записи; кэш локальный.'); saveLocal(`katoba:file-draft:${selected}`, draft); }
  };
  const loadCloudFile = async () => {
    try { const result = await cloudRequest('read', `katoba:repo-file:${selected}`); if (typeof result.value === 'string') setDraft(result.value); setStatus('Содержимое получено из KV.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : 'Ошибка чтения из облака.'); }
  };
  const addNote = () => { if (!noteText.trim()) return; setNotesPersist([{ id: crypto.randomUUID(), page: pageKey, text: noteText.trim(), tags: noteTags.split(',').map(t => t.trim()).filter(Boolean), done: false, updatedAt: new Date().toISOString() }, ...notes]); setNoteText(''); setNoteTags(''); setStatus('Заметка сохранена локально.'); };
  return <section className="space-y-4 rounded-3xl border border-stone-200 bg-stone-50/70 p-3 text-stone-900 shadow-sm sm:p-5">
    <div className="katoba-admin-workspace-head"><div className="katoba-admin-workspace-title"><span className="katoba-admin-eyebrow">KATOBA / SYSTEM</span><h2>Рабочая область администратора</h2><p>Инструменты управления, содержимым и системными данными.</p></div><div className="katoba-admin-workspace-actions"><button className={buttonClass} onClick={exportBackup}>↓ Резервная копия</button><button className={buttonClass} onClick={importBackup}>↑ Восстановить</button><button className={buttonClass} onClick={() => void saveCloudBackup()}>☁ Сохранить в облако</button><button className={buttonClass} onClick={() => void restoreCloudBackup()}>↻ Восстановить из облака</button></div></div><nav className="katoba-admin-workspace-tabs" aria-label="Разделы рабочей области">{(['files','users','changes','notes','audit','notifications'] as const).map(t => <button key={t} aria-current={tab === t ? 'page' : undefined} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); if (t === 'users') void loadUsers(); if (t === 'audit') void loadAudit(); if (t === 'notifications') void loadAnnouncement(); }}>{({files:'Файлы',users:'Пользователи',changes:'Изменения',notes:'Заметки',audit:'Журнал действий',notifications:'Оповещения'})[t]}</button>)}</nav>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"><p className="text-xs text-slate-500">Файлов проекта</p><b className="text-lg">{files.length}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Черновиков</p><b className="text-lg">{draftCount}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Заметок в работе</p><b className="text-lg">{pendingNotes}</b></div><div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">Аккаунтов из D1</p><b className="text-lg">{users.length}</b></div></div>
    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" role="status" aria-live="polite">{status}</div>
    {tab === 'files' && <div className="grid gap-3 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]">
      <div className="space-y-2"><input className={fieldClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по пути файла"/><div className="max-h-[28rem] overflow-auto rounded-lg border">{filteredFiles.map(f => <button key={f.path} className={`block w-full border-b px-3 py-2 text-left text-xs hover:bg-slate-50 ${selected === f.path ? 'bg-rose-50 font-semibold' : ''}`} onClick={() => { setSelected(f.path); setDraft(safeRead(`katoba:file-draft:${f.path}`, f.content)); }}>{f.path}</button>)}</div></div>
      <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><b className="mr-auto text-sm">{selected}</b><span className={draftChanged ? 'rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800' : 'rounded-md bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800'}>{draftChanged ? 'Есть отличия от исходника' : 'Исходник без изменений'}</span><button className={buttonClass} onClick={() => setDraft(activeFile?.content ?? '')}>Сбросить</button><button className={buttonClass} onClick={() => { void navigator.clipboard.writeText(draft).then(() => setStatus('Содержимое скопировано.')).catch(() => setStatus('Не удалось скопировать.')); }}>Копировать</button><button className={buttonClass} onClick={saveFileDraft}>Сохранить черновик</button><button className={buttonClass} onClick={() => void loadCloudFile()}>Загрузить из облака</button><button className={buttonClass} onClick={() => void syncFile()}>Записать черновик в KV</button></div><textarea className={`${fieldClass} min-h-[28rem] font-mono text-xs`} spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)}/><p className="text-xs text-slate-500">Строк: {draft.split('\n').length}. Редактор показывает исходники из src, но не изменяет файлы репозитория. «Сохранить черновик» хранит локальную копию в браузере; «Записать черновик в KV» сохраняет её в Cloudflare KV и не создаёт Git-коммит.</p></div>
    </div>}
    {tab === 'users' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><input className={fieldClass} placeholder="Поиск ID, имени или email" value={query} onChange={(e) => { setQuery(e.target.value); }}/><select className={fieldClass} value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value as UserRole | 'все'); }}><option value="все">Все роли</option><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option><option value="владелец">Владелец</option></select><button className={buttonClass} onClick={() => void loadUsers()} disabled={usersLoading}>{usersLoading ? 'Загрузка…' : 'Обновить список'}</button></div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{usersStatus}</p>
      <section className="grid gap-3 md:grid-cols-3" aria-label="Описание ролей Katoba">
        
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Ученик</h3><p className="mt-1 text-xs text-slate-600">Учится на курсах, проходит уроки и практику, использует профиль и личный прогресс. По умолчанию не имеет административных разрешений.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Редактор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию может читать опубликованные учебные материалы и публиковать контент. Не управляет пользователями, ролями, Premium, сессиями, объявлениями или журналом.</p></article>
        <article className="rounded-xl border bg-white p-3"><h3 className="font-semibold">Администратор</h3><p className="mt-1 text-xs text-slate-600">По умолчанию управляет аккаунтами, Premium, сессиями, журналом, контентом и объявлениями. Назначение ролей, редактирование индивидуальных прав и удаление аккаунтов остаются только у владельца Katoba.</p></article>
      </section>
      <p className="text-xs text-slate-500">Индивидуальные права позволяют точечно добавить разрешение или явно запретить его для выбранного аккаунта. Запрет имеет приоритет над ролью. Сервер проверяет права для каждой защищённой операции.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Аккаунт</th><th className="p-2">Email</th><th className="p-2">Роль</th><th className="p-2">Premium</th><th className="p-2">Создан</th><th className="p-2">Доступ</th></tr></thead><tbody>{users.filter(u => (roleFilter === 'все' || u.role === roleFilter) && `${u.id} ${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase())).map(u => <tr key={u.id} className="border-t"><td className="p-2"><b>{u.name}</b><span className="block text-xs text-slate-500">{u.id}</span></td><td className="p-2">{u.email}</td><td className="p-2">{u.role === 'владелец' ? <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">Владелец · защищённая роль</span> : <select className="rounded border p-1" value={u.role} onChange={e => void changeUserRole(u.id, e.target.value as UserRole)}><option value="ученик">Ученик</option><option value="редактор">Редактор</option><option value="администратор">Администратор</option></select>}</td><td className="p-2"><div className="min-w-[13rem] space-y-1.5"><span className={u.premium ? 'inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800' : 'inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600'}>{u.premium ? (u.premium_lifetime ? '✦ Бессрочный' : u.premium_until ? '✦ До ' + new Date(u.premium_until * 1000).toLocaleDateString('ru-RU') : '✦ Активен') : 'Не активен'}</span><div className="flex flex-wrap gap-1"><button disabled={u.role === 'владелец' && !isOwner} className="rounded border px-1.5 py-1 text-[11px] font-semibold hover:bg-amber-50 disabled:opacity-40" onClick={() => void changePremium(u.id, 'grant')}>+30 дней</button><button disabled={u.role === 'владелец' && !isOwner} className="rounded border px-1.5 py-1 text-[11px] font-semibold hover:bg-amber-50 disabled:opacity-40" onClick={() => void changePremium(u.id, 'lifetime')}>Навсегда</button><button className="rounded border px-1.5 py-1 text-[11px] font-semibold hover:bg-rose-50" disabled={!u.premium || (u.role === 'владелец' && !isOwner)} onClick={() => void changePremium(u.id, 'revoke')}>Отозвать</button><button className="rounded border px-1.5 py-1 text-[11px] font-semibold hover:bg-rose-50 disabled:opacity-40" disabled={u.role === 'владелец'} onClick={() => void resetUserSessions(u.id)}>Завершить сессии</button></div></div></td><td className="p-2">{u.created_at ? new Date(u.created_at).toLocaleDateString('ru-RU') : '—'}</td><td className="p-2"><div className="flex min-w-[9rem] flex-col gap-1">{u.role === 'владелец' ? <span className="text-xs font-medium text-slate-500">Права и удаление защищены</span> : <><button className={buttonClass} onClick={()=>void openUserPermissions(u.id)} disabled={permissionsLoading}>Права</button><button className={buttonClass+' border-rose-200 text-rose-700 hover:bg-rose-50'} onClick={()=>void deleteUser(u)}>Удалить</button></>}</div></td></tr>)}</tbody></table>{!usersLoading && users.length === 0 && <p className="p-4 text-sm text-slate-500">Список пуст или нет прав доступа.</p>}</div>
      {editingPermissionsUserId && <section className="space-y-3 rounded-2xl border border-rose-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">Индивидуальные права: {users.find(u=>u.id===editingPermissionsUserId)?.name || editingPermissionsUserId}</h3><button className={buttonClass} onClick={()=>{setEditingPermissionsUserId(null);setPermissionDraft({allow:[],deny:[]});}}>Закрыть</button></div>
        <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" role="status">{permissionsStatus}</p>
        <div className="space-y-2">{PERMISSIONS.map(permission=><div key={permission.id} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
          <div><p className="text-sm font-semibold">{permission.title}</p><p className="text-xs text-slate-500">{permission.description}</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={permissionDraft.allow.includes(permission.id)} disabled={permissionsLoading || 'ownerOnly' in permission && permission.ownerOnly === true} onChange={e=>togglePermission(permission.id,'allow',e.target.checked)}/>Разрешить</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={permissionDraft.deny.includes(permission.id)} disabled={permissionsLoading || 'ownerOnly' in permission && permission.ownerOnly === true} onChange={e=>togglePermission(permission.id,'deny',e.target.checked)}/>Запретить</label>
        </div>)}</div>
        <div className="flex flex-wrap gap-2"><button className={buttonClass} onClick={()=>setPermissionDraft({allow:[],deny:[]})} disabled={permissionsLoading}>Сбросить индивидуальные права</button><button className={buttonClass+' border-rose-300 bg-rose-50 text-rose-800'} onClick={()=>void saveUserPermissions()} disabled={permissionsLoading}>{permissionsLoading?'Сохранение…':'Сохранить права пользователя'}</button></div>
        <p className="text-xs text-slate-500">Пустые списки означают: использовать только права роли. Изменять индивидуальные права может владелец Katoba.</p>
      </section>}
    </div>}
    {tab === 'changes' && <div className="space-y-2"><div className="flex flex-wrap gap-2"><button className={buttonClass} onClick={() => void publishChanges(changes.filter(c => c.status === 'draft').map(c => c.id))}>Загрузить все черновики в облако</button><button className={buttonClass} onClick={() => selectedChange && void publishChanges([selectedChange])}>Опубликовать выбранное</button></div>{changes.map(c => <article key={c.id} className="rounded-lg border p-3"><div className="flex flex-wrap gap-2"><button className="font-semibold" onClick={() => setSelectedChange(c.id)}>{c.description}</button><span className="ml-auto text-xs">{c.status === 'draft' ? 'Не выложено в облако' : 'Выложено в облако'}</span></div><p className="text-xs text-slate-500">{new Date(c.createdAt).toLocaleString('ru-RU')} · {c.author} · {c.section}</p>{selectedChange === c.id && <><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{c.snapshot}</pre><button className={buttonClass} onClick={() => { if (c.section === 'Файлы') { setSelected(c.description.replace('Черновик ','')); setDraft(c.snapshot); setTab('files'); } setStatus('Снимок показан в редакторе; откат применяется после сохранения файла.'); }}>Восстановить снимок</button></>}</article>)}</div>}
    {tab === 'notifications' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">Объявление для посетителей Katoba</h3><button className={buttonClass} onClick={() => void loadAnnouncement()} disabled={announcementLoading}>{announcementLoading ? 'Загрузка…' : 'Загрузить из облака'}</button></div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{announcementStatus}</p>
      <label className="block text-sm font-medium">Заголовок<input className={fieldClass + ' mt-1'} maxLength={120} value={announcementTitle} onChange={e => setAnnouncementTitle(e.target.value)} placeholder="Например: Новые материалы N4" /></label>
      <label className="block text-sm font-medium">Текст объявления<textarea className={fieldClass + ' mt-1 min-h-36'} maxLength={2000} value={announcementMessage} onChange={e => setAnnouncementMessage(e.target.value)} placeholder="Сообщение, которое увидят посетители сайта" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={announcementActive} onChange={e => setAnnouncementActive(e.target.checked)} />Опубликовать сразу</label>
      <div className="flex flex-wrap gap-2"><button className={buttonClass} onClick={() => void saveAnnouncement()} disabled={announcementLoading || !announcementTitle.trim() || !announcementMessage.trim()}>{announcementLoading ? 'Сохранение…' : announcementActive ? 'Опубликовать объявление' : 'Сохранить отключённое'}</button><button className={buttonClass} onClick={() => void clearAnnouncement()} disabled={announcementLoading}>Удалить из облака</button></div>
      <p className="text-xs text-slate-500">Оповещение хранится в Cloudflare KV, отображается в верхней части сайта и может быть скрыто посетителем. Изменения фиксируются в журнале администратора.</p>
    </div>}
    {tab === 'audit' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">История административных действий</h3><button className={buttonClass} onClick={() => void loadAudit()} disabled={auditLoading}>{auditLoading ? 'Загрузка…' : 'Обновить журнал'}</button></div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{auditStatus}</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Дата</th><th className="p-2">Администратор</th><th className="p-2">Действие</th><th className="p-2">Аккаунт</th><th className="p-2">Изменение роли</th></tr></thead><tbody>{auditEntries.map(entry => <tr key={entry.id} className="border-t"><td className="p-2 whitespace-nowrap">{new Date(entry.created_at).toLocaleString('ru-RU')}</td><td className="p-2">{entry.actor_email}</td><td className="p-2">{entry.action === 'user_role_changed' ? 'Изменена роль' : entry.action === 'content_published' ? 'Публикация общего контента' : entry.action === 'announcement_published' ? 'Опубликовано объявление' : entry.action === 'announcement_deactivated' ? 'Объявление отключено' : entry.action === 'announcement_deleted' ? 'Объявление удалено' : entry.action}</td><td className="p-2">{entry.target_email}<span className="block text-xs text-slate-500">{entry.target_id}</span></td><td className="p-2">{entry.old_role ?? '—'} → {entry.new_role ?? '—'}</td></tr>)}</tbody></table>{!auditLoading && auditEntries.length === 0 && <p className="p-4 text-sm text-slate-500">Журнал пока пуст.</p>}</div>
    </div>}
    {tab === 'notes' && <div className="space-y-3"><p className="text-sm">Привязка заметок к текущей странице: {pageKey}. Заметки не отображаются в режиме ученика, так как этот блок доступен из рабочей области.</p><input className={fieldClass} value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Текст личной заметки"/><input className={fieldClass} value={noteTags} onChange={e => setNoteTags(e.target.value)} placeholder="Теги через запятую"/><button className={buttonClass} onClick={addNote}>Добавить заметку</button><input className={fieldClass} value={noteFilter} onChange={e => setNoteFilter(e.target.value)} placeholder="Фильтр по тексту или тегу"/>{notes.filter(n => n.page.includes(pageKey) && `${n.text} ${n.tags.join(' ')}`.toLowerCase().includes(noteFilter.toLowerCase())).map(n => <article key={n.id} className="flex gap-2 rounded-lg border p-3"><input type="checkbox" checked={n.done} onChange={e => setNotesPersist(notes.map(x => x.id === n.id ? {...x,done:e.target.checked,updatedAt:new Date().toISOString()} : x))}/><div><p className={n.done ? 'line-through text-slate-400' : ''}>{n.text}</p><p className="text-xs text-slate-500">{n.tags.join(' · ') || 'Без тегов'} · {new Date(n.updatedAt).toLocaleString('ru-RU')}</p></div></article>)}</div>}
  </section>;
}
