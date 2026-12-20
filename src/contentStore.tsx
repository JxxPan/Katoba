import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import type { Course, ExamSchedule, LevelInfo, Lesson, Question } from './data/catalog';
import { COURSES, LEVELS } from './data/catalog';
import { LESSONS, QUESTIONS } from './data/content';
import { PREP_DEFAULT, PrepData } from './data/prep';
import { KEYS, kv } from './storage';

/** Всё, что редактируется в админ-панели. Хранится целиком; новые записи из кода (по списку known) подмешиваются при загрузке. */
export interface ContentData { courses: Course[]; levels: LevelInfo[]; lessons: Lesson[]; questions: Question[]; prep: PrepData; exam: ExamSchedule; known: { courses: string[]; lessons: string[]; questions: string[] } }

function clone<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }
const knownNow = () => ({ courses: COURSES.map(c => c.id), lessons: LESSONS.map(l => l.id), questions: QUESTIONS.map(q => q.id) });
export function defaultContent(): ContentData {
  return { courses: clone(COURSES), levels: clone(LEVELS), lessons: clone(LESSONS), questions: clone(QUESTIONS), prep: clone(PREP_DEFAULT), exam: { auto: true, dates: [] }, known: knownNow() };
}
function pick<T>(v: unknown, d: T): T { return (Array.isArray(d) ? (Array.isArray(v) ? v : d) : v && typeof v === 'object' ? v : d) as T; }
function addNew<T extends { id: string }>(cur: T[], base: T[], known: string[]): T[] { return [...cur, ...clone(base).filter(x => !known.includes(x.id) && !cur.some(y => y.id === x.id))]; }

/** Проверяет и дополняет загруженное содержимое. */
export function normalizeContent(raw: any): ContentData {
  const d = defaultContent(); const s = raw && typeof raw === 'object' ? raw : {};
  const known = { courses: pick<string[]>(s.known?.courses, []), lessons: pick<string[]>(s.known?.lessons, []), questions: pick<string[]>(s.known?.questions, []) };
  const dates = Array.isArray(s.exam?.dates) ? s.exam.dates.filter((x: unknown) => typeof x === 'string') : [];
  return { courses: addNew(pick(s.courses, d.courses), COURSES, known.courses), levels: pick(s.levels, d.levels), lessons: addNew(pick(s.lessons, d.lessons), LESSONS, known.lessons),
    questions: addNew(pick(s.questions, d.questions), QUESTIONS, known.questions), prep: pick(s.prep, d.prep), exam: { auto: s.exam?.auto !== false, dates }, known: knownNow() };
}
export function loadContent(): ContentData {
  const t = kv.get(KEYS.content); if (!t) return defaultContent();
  try { return normalizeContent(JSON.parse(t)); } catch { kv.set(`${KEYS.content}:broken`, t); return defaultContent(); }
}

interface CApi { c: ContentData; set: (fn: (c: ContentData) => ContentData) => void; replace: (c: ContentData) => void; reset: () => void }
const ContentCtx = createContext<CApi>(null as unknown as CApi);
export const useContentApi = () => useContext(ContentCtx);
/** Живое содержимое сайта: курсы, уровни, уроки, вопросы, подготовка к JLPT и расписание экзамена. */
export const useContent = () => { const { c } = useContext(ContentCtx); return { courses: c.courses, levels: c.levels, lessons: c.lessons, questions: c.questions, prep: c.prep, exam: c.exam }; };

export function ContentProvider({ children }: { children: ReactNode }) {
  const [c, setC] = useState<ContentData>(loadContent);
  const [remoteReady, setRemoteReady] = useState(false);
  const latest = useRef(c); latest.current = c; const dirty = useRef(false);
  const adminRole = useRef<{token:string;allowed:boolean}|null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/admin/content', { cache: 'no-store' }).then(async response => {
      if (!response.ok) return null;
      const result = await response.json().catch(() => null);
      return result?.content ?? null;
    }).then(remote => {
      if (!alive) return;
      if (remote) setC(normalizeContent(remote));
      setRemoteReady(true);
    }).catch(() => { if (alive) setRemoteReady(true); });
    return () => { alive = false; };
  }, []);
  const flush = () => { if (dirty.current) { kv.set(KEYS.content, JSON.stringify({ schema: 2, ...latest.current })); dirty.current = false; } };
  useEffect(() => {
    dirty.current = true; const t = setTimeout(flush, 150); return () => clearTimeout(t);
  }, [c]);
  useEffect(() => {
    if (!remoteReady) return;
    let cancelled = false;
    const publish = async () => {
      let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch {}
      if (!token) return;
      if (adminRole.current === null || adminRole.current.token !== token) {
        try {
          const response = await fetch('/api/auth', { method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}, body:JSON.stringify({action:'session'}) });
          const session = await response.json().catch(()=>({}));
          adminRole.current = { token, allowed: response.ok && session?.user?.role === 'admin' };
        } catch { adminRole.current = { token, allowed:false }; }
      }
      if (cancelled || adminRole.current?.allowed !== true) return;
      try {
        const response = await fetch('/api/admin/content', { method:'PUT', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}, body:JSON.stringify({content:latest.current}) });
        if (!response.ok) console.warn('Katoba: публикация содержимого отклонена сервером', response.status);
      } catch { console.warn('Katoba: не удалось синхронизировать содержимое с сервером.'); }
    };
    const t = setTimeout(() => { void publish(); }, 600);
    return () => { cancelled = true; clearTimeout(t); };
  }, [c, remoteReady]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hide); flush(); };
  }, []);
  return <ContentCtx.Provider value={{ c, set: (fn: (c: ContentData) => ContentData) => setC(fn), replace: (x: ContentData) => setC(normalizeContent(x)), reset: () => { kv.del(KEYS.content); setC(defaultContent()); } }}>{children}</ContentCtx.Provider>;
}
