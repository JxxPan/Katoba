import type { LevelId, ReviewItem, MistakeItem, Attempt } from './data/catalog';

/** Единый слой хранения. Версия схемы 2; ключ katoba:v1 из прежней версии мигрируется автоматически. */
export const SCHEMA = 2;
export const KEYS = { user: 'katoba:v2:user', content: 'katoba:v2:content', admin: 'katoba:v2:admin', legacy: 'katoba:v1' };

export interface State {
  schema: number; updatedAt: string; level: LevelId; tab: string; view: string;
  account: { id?: string; name: string; email: string; role?: string; premium?: boolean; premiumUntil?: number | null; premiumLifetime?: boolean; googleLinked?: boolean; hasPassword?: boolean } | null;
  days: string[]; done: string[]; review: ReviewItem[]; mistakes: MistakeItem[]; attempts: Attempt[];
  furigana: boolean; compact: boolean; reviewed: Record<string, number>;
}
export const INIT: State = { schema: SCHEMA, updatedAt: '', level: 'N5', tab: 'home', view: 'home', account: null, days: [], done: [], review: [], mistakes: [], attempts: [], furigana: true, compact: false, reviewed: {} };

/** Обёртка над localStorage: при ошибке доступа или переполнении данные держатся в памяти. */
const mem: Record<string, string> = {};
export const kv = {
  get(k: string): string | null { try { const v = localStorage.getItem(k); if (v !== null) return v; } catch { /* хранилище недоступно */ } return mem[k] ?? null; },
  set(k: string, v: string): boolean { try { localStorage.setItem(k, v); delete mem[k]; return true; } catch { mem[k] = v; return false; } },
  del(k: string): void { try { localStorage.removeItem(k); } catch { /* хранилище недоступно */ } delete mem[k]; },
};

const LEVELS_OK = ['N5', 'N4', 'N3', 'N2', 'N1'];
const list = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const num = (x: unknown, d: number): number => (typeof x === 'number' && isFinite(x) ? x : d);

/** Приводит любые сохранённые данные (v1, v2, повреждённые) к актуальной схеме. */
export function migrateUser(raw: any): State {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    schema: SCHEMA, updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
    level: LEVELS_OK.includes(r.level) ? r.level : 'N5', tab: typeof r.tab === 'string' ? r.tab : 'home', view: typeof r.view === 'string' ? r.view : 'home',
    account: r.account && typeof r.account.email === 'string' ? { ...(typeof r.account.id === 'string' ? { id: r.account.id } : {}), name: String(r.account.name ?? ''), email: r.account.email, ...(typeof r.account.role === 'string' ? { role: r.account.role } : {}), ...(typeof r.account.premium === 'boolean' ? { premium: r.account.premium } : {}), ...(typeof r.account.premiumUntil === 'number' || r.account.premiumUntil === null ? { premiumUntil: r.account.premiumUntil } : {}), ...(typeof r.account.premiumLifetime === 'boolean' ? { premiumLifetime: r.account.premiumLifetime } : {}), ...(typeof r.account.googleLinked === 'boolean' ? { googleLinked: r.account.googleLinked } : {}), ...(typeof r.account.hasPassword === 'boolean' ? { hasPassword: r.account.hasPassword } : {}) } : null,
    days: list(r.days).filter(d => typeof d === 'string'), done: list(r.done).filter(d => typeof d === 'string'),
    review: list(r.review).filter(x => x && x.id).map((x): ReviewItem => ({ id: String(x.id), kind: ['word', 'kanji', 'grammar', 'question'].includes(x.kind) ? x.kind : 'word', title: String(x.title ?? ''), due: String(x.due ?? ''), front: x.front, back: x.back, step: num(x.step, 0), reps: num(x.reps, 0), ok: num(x.ok, 0), fail: num(x.fail, 0), upd: typeof x.upd === 'string' ? x.upd : '', intervalDays: num(x.intervalDays, [1, 3, 7, 14, 30, 60][Math.min(Math.max(num(x.step, 0), 0), 5)]), easeFactor: Math.min(3.5, Math.max(1.3, num(x.easeFactor, 2.5))), lapses: num(x.lapses, num(x.fail, 0)), introducedAt: typeof x.introducedAt === 'string' ? x.introducedAt : '', lastReviewed: typeof x.lastReviewed === 'string' ? x.lastReviewed : '' })),
    mistakes: list(r.mistakes).filter(x => x && x.id).map((x): MistakeItem => ({ id: String(x.id), questionId: String(x.questionId ?? ''), picked: typeof x.picked === 'number' ? x.picked : null, correct: typeof x.correct === 'number' ? x.correct : undefined, at: String(x.at ?? '') })),
    attempts: list(r.attempts).filter(x => x && x.id).map((x): Attempt => ({ id: String(x.id), mode: x.mode ?? 'quick', level: LEVELS_OK.includes(x.level) ? x.level : 'N5', score: num(x.score, 0), total: num(x.total, 0), at: String(x.at ?? '') })),
    furigana: r.furigana !== false, compact: r.compact === true,
    reviewed: r.reviewed && typeof r.reviewed === 'object' ? r.reviewed : {},
  };
}

export function loadUser(): State {
  for (const key of [KEYS.user, KEYS.legacy]) {
    const t = kv.get(key); if (!t) continue;
    try { return migrateUser(JSON.parse(t)); } catch { kv.set(`${key}:broken`, t); }
  }
  return INIT;
}
export function saveUser(s: State): boolean { return kv.set(KEYS.user, JSON.stringify(s)); }

/** Конверт резервной копии: одинаков для экспорта в файл и для обмена с сервером. */
export interface Envelope<T> { app: 'katoba'; kind: 'profile' | 'content' | 'backup'; schema: number; exportedAt: string; data: T }
const KIND_RU: Record<string, string> = { profile: 'профиль и прогресс', content: 'содержимое сайта', backup: 'полная копия' };
export function envelope<T>(kind: Envelope<T>['kind'], data: T): Envelope<T> { return { app: 'katoba', kind, schema: SCHEMA, exportedAt: new Date().toISOString(), data }; }
export function parseEnvelope(text: string, kind: Envelope<unknown>['kind']): any {
  let o: any; try { o = JSON.parse(text); } catch { throw new Error('Файл не является корректным JSON.'); }
  if (!o || o.app !== 'katoba') throw new Error('Это не файл резервной копии Katoba.');
  if (o.kind !== kind) throw new Error(`Ожидалась копия «${KIND_RU[kind]}», а загружена «${KIND_RU[o.kind] ?? 'неизвестного типа'}».`);
  if (typeof o.schema !== 'number' || o.schema > SCHEMA) throw new Error('Копия создана более новой версией приложения.');
  return o.data;
}

function byId<T extends { id: string }>(a: T[], b: T[], pick: (x: T, y: T) => T): T[] {
  const m = new Map<string, T>(); [...a, ...b].forEach(x => { const o = m.get(x.id); m.set(x.id, o ? pick(o, x) : x); }); return [...m.values()];
}
/** Слияние двух профилей без потерь: объединяются дни, пройденные уроки, ошибки и попытки; карточки — по более свежей отметке. */
export function mergeUser(a: State, b: State): State {
  const newer = (a.updatedAt || '') >= (b.updatedAt || '') ? a : b;
  const reviewed: Record<string, number> = { ...b.reviewed }; Object.entries(a.reviewed).forEach(([d, n]) => { reviewed[d] = Math.max(n, reviewed[d] ?? 0); });
  return { ...newer, schema: SCHEMA, account: newer.account ?? a.account ?? b.account, reviewed,
    days: [...new Set([...a.days, ...b.days])].sort(), done: [...new Set([...a.done, ...b.done])],
    review: byId(a.review, b.review, (x, y) => ((x.upd ?? '') >= (y.upd ?? '') ? x : y)),
    mistakes: byId(a.mistakes, b.mistakes, x => x), attempts: byId(a.attempts, b.attempts, x => x).sort((x, y) => y.at.localeCompare(x.at)) };
}

/** Удалённое хранилище: любой REST-сервер с GET/PUT {url}/profile. Если сети нет, вызовы падают, а приложение продолжает работать локально. */
export interface Remote { pull(): Promise<Envelope<State> | null>; push(env: Envelope<State>): Promise<void> }
export function httpRemote(base: string, token = ''): Remote {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }; if (token) h.Authorization = `Bearer ${token}`;
  return {
    async pull() { const r = await fetch(`${base}/profile`, { headers: h }); if (r.status === 404) return null; if (!r.ok) throw new Error(`Сервер ответил кодом ${r.status}`); return r.json(); },
    async push(env) { const r = await fetch(`${base}/profile`, { method: 'PUT', headers: h, body: JSON.stringify(env) }); if (!r.ok) throw new Error(`Сервер ответил кодом ${r.status}`); },
  };
}
export async function syncProfile(remote: Remote, local: State): Promise<State> {
  const env = await remote.pull(); const merged = env ? mergeUser(local, migrateUser(env.data)) : local;
  await remote.push(envelope('profile', merged)); return merged;
}
