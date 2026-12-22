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
  return { courses: clone(COURSES), levels: clone(LEVELS), lessons: normalizeLessonVocabulary(clone(LESSONS)), questions: clone(QUESTIONS), prep: clone(PREP_DEFAULT), exam: { auto: true, dates: [] }, known: knownNow() };
}
function pick<T>(v: unknown, d: T): T { return (Array.isArray(d) ? (Array.isArray(v) ? v : d) : v && typeof v === 'object' ? v : d) as T; }
function addNew<T extends { id: string }>(cur: T[], base: T[], known: string[]): T[] { return [...cur, ...clone(base).filter(x => !known.includes(x.id) && !cur.some(y => y.id === x.id))]; }

const vocabularyExclusions: Record<string, Set<string>> = {
  'minna-N5-1': new Set(['そうです', 'ちがいます', 'はたち', '友達', 'すみません']),
  'minna-N5-2': new Set(['傘立て', '鍵束', '財布', '切符', '時計店', '本屋', '靴屋', '靴', 'これからも', '誰', 'いくら', 'どれ', 'ええ', 'ちょっと']),
  'minna-N5-3': new Set(['デパート', 'スーパー', '今日']),
};
function normalizeLessonVocabulary(lessons: Lesson[]): Lesson[] {
  // These four records were copied into every lesson 10–25 as filler, not as
  // lesson vocabulary. Keep each word in its actual Minna lesson only.
  const repeatedServiceWordLessons: Record<string, number> = { 勉強: 8, 学校: 1, 友達: 5, 時間: 11 };
  return lessons.map(lesson => {
    const excluded = vocabularyExclusions[lesson.id];
    const lessonNumber = Number(lesson.id.match(/^minna-N5-(\\d+)$/)?.[1] ?? 0);
    const removeRepeatedServiceWords = lessonNumber >= 10 && lessonNumber <= 25;
    if (!excluded && !removeRepeatedServiceWords) return lesson;
    const source = LESSONS.find(item => item.id === lesson.id);
    const seen = new Set<string>();
    const words = [...(lesson.words ?? []), ...(source?.words ?? [])].filter(word => {
      if (excluded?.has(word.jp) || excluded?.has(word.kana)) return false;
      if (removeRepeatedServiceWords) {\n        const actualLesson = repeatedServiceWordLessons[word.jp] ?? repeatedServiceWordLessons[word.kana];\n        if (actualLesson && actualLesson !== lessonNumber) return false;\n      }
      const key = String(word.jp || word.kana).normalize('NFKC').replace(/[〜～]/g, '~').replace(/[［］\\[\\]]/g, '').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { ...lesson, words };
  });
}

/** Проверяет и дополняет загруженное содержимое. */
export function normalizeContent(raw: any): ContentData {
  const d = defaultContent(); const s = raw && typeof raw === 'object' ? raw : {};
  const known = { courses: pick<string[]>(s.known?.courses, []), lessons: pick<string[]>(s.known?.lessons, []), questions: pick<string[]>(s.known?.questions, []) };
  const dates = Array.isArray(s.exam?.dates) ? s.exam.dates.filter((x: unknown) => typeof x === 'string') : [];
  return { courses: addNew(pick(s.courses, d.courses), COURSES, known.courses), levels: pick(s.levels, d.levels), lessons: normalizeLessonVocabulary(addNew(pick(s.lessons, d.lessons), LESSONS, known.lessons)),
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
  const latest = useRef(c); latest.current = c; const dirty = useRef(false);
  // Публичные клиенты получают глобально опубликованные материалы из KV.
  // В админской сессии оставляем локальный черновик, чтобы загрузка не затирала правки.
  useEffect(() => {
    let alive = true;
    const loadPublished = async () => {
      let token = ''; try { token = localStorage.getItem('katoba:auth:token') || ''; } catch { /* хранилище недоступно */ }
      if (token) {
        try {
          const session = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'session' }) });
          const sessionData = await session.json().catch(() => ({}));
          if (session.ok && sessionData?.user?.role === 'администратор') return;
        } catch { /* загрузка публичного содержимого остаётся доступной */ }
      }
      try {
        const response = await fetch('/api/content', { cache: 'no-store' });
        if (!response.ok) return;
        const result = await response.json().catch(() => ({}));
        if (alive && result?.content && typeof result.content === 'object') setC(normalizeContent(result.content));
      } catch { /* при отсутствии сети используем локальный контент */ }
    };
    void loadPublished();
    return () => { alive = false; };
  }, []);

  const flush = () => { if (dirty.current) { kv.set(KEYS.content, JSON.stringify({ schema: 2, ...latest.current })); dirty.current = false; } };
  useEffect(() => { dirty.current = true; const t = setTimeout(flush, 150); return () => clearTimeout(t); }, [c]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hide); flush(); };
  }, []);
  return <ContentCtx.Provider value={{ c, set: (fn: (c: ContentData) => ContentData) => setC(fn), replace: (x: ContentData) => setC(normalizeContent(x)), reset: () => { kv.del(KEYS.content); setC(defaultContent()); } }}>{children}</ContentCtx.Provider>;
}
