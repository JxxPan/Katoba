/**
 * Данные каркаса Katoba.
 * Здесь только структура (названия курсов, счётчики уроков, форматы экзаменов).
 * Учебного контента нет: LESSONS и QUESTIONS пусты и наполняются по одному уроку за запрос.
 */
export type LevelId = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export type Mode = 'quick' | 'study' | 'real';
export interface Example { jp: string; reading: string; ru: string }
export interface Word { jp: string; kana: string; romaji: string; ru: string }
export interface Grammar { title: string; form: string; meaning: string; usage: string[]; mistakes: string[]; examples: Example[] }
export interface Line { who: string; jp: string; reading: string; ru: string }
export interface Dialogue { title: string; lines: Line[] }
export interface KanjiItem { k: string; read: string; ru: string; ex: string }
export interface Listening { file: string; transcript: string }
export interface LevelInfo { id: LevelId; ru: string; minutes: number; pass: number; sections: string[] }
export interface ExamSchedule { auto: boolean; dates: string[] }
export interface Passage { title: string; jp: string; reading: string; ru: string }
export interface Lesson { id: string; courseId: string; level: LevelId; number: number; title: string; jp: string; jpRead: string; subtitle: string; tags: string[]; teacherNote: string; words: Word[]; grammar: Grammar[]; dialogues: Dialogue[]; passages: Passage[]; kanji: KanjiItem[]; glossary: [string, string][]; listening?: Listening }
export interface Question { id: string; lesson?: string; level: LevelId; section: string; prompt: string; options: string[]; correct: number; why: string; whyNot: string[]; tip: string }
export interface ReviewItem { id: string; kind: 'word' | 'kanji' | 'grammar' | 'question'; title: string; due: string; front?: string; back?: string; step?: number; reps?: number; ok?: number; fail?: number; upd?: string; intervalDays?: number; easeFactor?: number; lapses?: number; introducedAt?: string; lastReviewed?: string }
export interface MistakeItem { id: string; questionId: string; picked: number | null; correct?: number; at: string }
export interface Attempt { id: string; mode: Mode; level: LevelId; score: number; total: number; at: string }
export interface Course { id: string; title: string; jp: string; group: 'book' | 'pj'; also?: LevelId[]; levels: { level: LevelId; lessons: number | null; label?: string }[] }


export const SECTIONS: Record<string, { read: string; ru: string }> = {
  '文字・語彙': { read: 'もじ・ごい', ru: 'Письмо и лексика' },
  '文法・読解': { read: 'ぶんぽう・どっかい', ru: 'Грамматика и чтение' },
  '聴解': { read: 'ちょうかい', ru: 'Аудирование' },
  '言語知識・読解': { read: 'げんごちしき・どっかい', ru: 'Языковые знания и чтение' },
};
const S3 = ['文字・語彙', '文法・読解', '聴解'];
const S2 = ['言語知識・読解', '聴解'];
/** Уровень добавляется сюда только после готовности полного экзамена: банк всех секций, аудио и таймеры секций. */
export const REAL_EXAM_READY_LEVELS: LevelId[] = [];

export const LEVELS: LevelInfo[] = [
  { id: 'N5', ru: 'Начальный', minutes: 90, pass: 80, sections: S3 },
  { id: 'N4', ru: 'Базовый', minutes: 115, pass: 90, sections: S3 },
  { id: 'N3', ru: 'Средний', minutes: 140, pass: 95, sections: S3 },
  { id: 'N2', ru: 'Выше среднего', minutes: 155, pass: 90, sections: S2 },
  { id: 'N1', ru: 'Продвинутый', minutes: 165, pass: 100, sections: S2 },
];

export const COURSES: Course[] = [
  { id: 'minna', title: 'Minna no Nihongo', jp: 'みんなの日本語 (みんなのにほんご)', group: 'book', levels: [{ level: 'N5', lessons: 25 }, { level: 'N4', lessons: 25 }] },
  { id: 'sou', title: 'Nihongo Sou Matome', jp: '日本語総まとめ (にほんごそうまとめ)', group: 'book', levels: [{ level: 'N5', lessons: 42 }, { level: 'N4', lessons: 84 }, { level: 'N3', lessons: 191 }, { level: 'N2', lessons: 235 }, { level: 'N1', lessons: 233 }] },
  { id: 'shin', title: 'Shin Kanzen Master', jp: '新完全マスター (しんかんぜんマスター)', group: 'book', levels: [{ level: 'N4', lessons: 213 }, { level: 'N3', lessons: 379 }, { level: 'N2', lessons: 204 }, { level: 'N1', lessons: 143 }] },
  { id: 'tanki', title: 'Tanki Master', jp: '短期マスター (たんきマスター)', group: 'book', levels: [{ level: 'N5', lessons: 32 }, { level: 'N3', lessons: 8 }, { level: 'N1', lessons: 8 }] },
  { id: 'goukaku', title: 'Goukaku Dekiru', jp: '合格できる (ごうかくできる)', group: 'book', also: ['N5'], levels: [{ level: 'N4', lessons: 35, label: 'N4–N5' }] },
  { id: 'genki', title: 'Genki', jp: '初級日本語 げんき (しょきゅうにほんご げんき)', group: 'book', also: ['N4'], levels: [{ level: 'N5', lessons: 23, label: 'N5–N4' }] },
  { id: 'try', title: 'TRY!', jp: 'TRY! 日本語能力試験 (にほんごのうりょくしけん)', group: 'book', levels: [{ level: 'N5', lessons: 24 }, { level: 'N4', lessons: 14 }, { level: 'N3', lessons: 11 }, { level: 'N2', lessons: 14 }, { level: 'N1', lessons: 10 }] },
  { id: 'pjkanji', title: 'Katoba Кандзи', jp: '漢字コース (かんじコース)', group: 'pj', levels: [{ level: 'N5', lessons: 30 }, { level: 'N4', lessons: 20 }, { level: 'N3', lessons: 30 }, { level: 'N2', lessons: 40 }, { level: 'N1', lessons: 50 }] },
  { id: 'pjvocab', title: 'Katoba Слова', jp: '単語コース (たんごコース)', group: 'pj', levels: [{ level: 'N5', lessons: 100 }, { level: 'N4', lessons: 100 }] },
];

export const PATH: { level: LevelId; books: { id: string; name: string }[] }[] = [
  { level: 'N5', books: [{ id: 'minna', name: 'Minna no Nihongo' }, { id: 'sou', name: 'Sou Matome N5' }] },
  { level: 'N4', books: [{ id: 'sou', name: 'Sou Matome N4' }, { id: 'goukaku', name: 'Goukaku Dekiru' }] },
  { level: 'N3', books: [{ id: 'sou', name: 'Sou Matome N3' }, { id: 'tanki', name: 'Tanki Master N3' }] },
  { level: 'N2', books: [{ id: 'sou', name: 'Sou Matome N2' }] },
  { level: 'N1', books: [{ id: 'sou', name: 'Sou Matome N1' }, { id: 'tanki', name: 'Tanki Master N1' }] },
];

export const TOOLS = [
  { id: 'dictionary', ru: 'Поиск по словарю', jp: '辞書検索 (じしょけんさく)' },
  { id: 'reader', ru: 'Читалка японского текста', jp: '日本語リーダー' },
  { id: 'furigana', ru: 'Фуригана', jp: 'ふりがな' },
  { id: 'checker', ru: 'Оценка сложности текста', jp: '文章の難易度チェック' },
  { id: 'romaji', ru: 'Ромадзи', jp: 'ローマ字 (ローマじ)' },
  { id: 'kana', ru: 'Таблица каны', jp: '五十音 (ごじゅうおん)' },
  { id: 'kana-practice', ru: 'Тренажёр каны', jp: 'ひらがな練習 (ひらがなれんしゅう)' },
  { id: 'vocab-practice', ru: 'Карточки слов N5', jp: '単語カード (たんごカード)' },
  { id: 'kanji-practice', ru: 'Тренажёр чтения кандзи N5', jp: '漢字練習 (かんじれんしゅう)' },
  { id: 'katakana', ru: 'Имя катаканой', jp: '名前のカタカナ (なまえのカタカナ)' },
  { id: 'verbs', ru: 'Спряжение глаголов', jp: '動詞の活用 (どうしのかつよう)' },
  { id: 'counters', ru: 'Счётные слова', jp: '助数詞 (じょすうし)' },
  { id: 'holidays', ru: 'Календарь праздников', jp: '祝日 (しゅくじつ)' },
  { id: 'wareki', ru: 'Конвертер эр', jp: '和暦 (われき)' },
  { id: 'address', ru: 'Адрес по-японски', jp: '住所 (じゅうしょ)' },
  { id: 'rirekisho', ru: 'Конструктор резюме', jp: '履歴書 (りれきしょ)' },
];
export const MODES: { id: Mode; ru: string; jp: string; tag: string; desc: string; conds: string[] }[] = [
  { id: 'quick', ru: 'Быстрая практика', jp: '練習 (れんしゅう)', tag: 'Разминка', desc: 'Без таймера, неограниченный повтор аудио, мгновенный результат с разбивкой по типам заданий.', conds: ['Без таймера', 'Аудио без ограничений', 'Итог сразу'] },
  { id: 'study', ru: 'Режим обучения', jp: '学習 (がくしゅう)', tag: 'В своём темпе', desc: 'Пауза и повтор аудио в любой момент, панель номеров вопросов, разбор после отправки.', conds: ['Таймер с паузой', 'Свободная навигация', 'Разбор после ответа'] },
  { id: 'real', ru: 'Реальный экзамен', jp: '本番 (ほんばん)', tag: 'В разработке', desc: 'Режим станет доступен после наполнения полного банка заданий, подключения аудиозаписей и реализации таймеров по секциям. Сейчас он отключён, чтобы не выдавать короткую тренировку за полноценный JLPT.', conds: ['Полный банк заданий', 'Аудио по секциям', 'Таймеры по секциям'] },
];
export const SKILLS = [
  { id: 'grammar', ru: 'Грамматика', jp: '文法 (ぶんぽう)' }, { id: 'vocabgames', ru: 'Игры со словами', jp: '語彙ゲーム (ごいゲーム)' },
  { id: 'vocab', ru: 'Лексика', jp: '語彙 (ごい)' }, { id: 'kanji', ru: 'Кандзи', jp: '漢字 (かんじ)' },
  { id: 'reading', ru: 'Чтение', jp: '読解 (どっかい)' }, { id: 'listening', ru: 'Аудирование', jp: '聴解 (ちょうかい)' },
];
export const FLAGSHIP: Record<string, string> = {
  minna: 'Главный учебник для начинающих: 50 уроков в двух томах. Том I ведёт к N5, том II — к N4.',
  shin: 'Углублённые курсы по лексике, грамматике, чтению, аудированию и кандзи для подготовки к JLPT.',
  pjvocab: 'Авторский курс по словам: небольшая порция каждый день, 100 дней на уровень.',
};
export const LOOP = ['Практика', 'Понимание', 'Запоминание', 'Улучшение', 'Повторная практика'];

/** Названия разделов, которые пока в разработке. */
export const STUBS: Record<string, string> = {
  compare: 'Сравнение режимов', archive: 'Архив полных экзаменов', sprint: 'План спринта', vip: 'VIP-план', results: 'Подробный итог теста', vocabgames: 'Игры со словами',
  about: 'О проекте', contact: 'Контакты', bug: 'Сообщить об ошибке', privacy: 'Политика конфиденциальности', terms: 'Условия использования', community: 'Статистика сообщества',
};
