/** Список подключённых уроков. Обновляется автоматически (scripts/import-lesson.cjs). */
import type { Lesson, Question } from '../catalog';
import { lesson_minna_N5_2, questions_minna_N5_2 } from './minna-N5-2';
import { lesson_minna_N5_3, questions_minna_N5_3 } from './minna-N5-3';

export const IMPORTED_LESSONS: Lesson[] = [lesson_minna_N5_2, lesson_minna_N5_3];
export const IMPORTED_QUESTIONS: Question[] = [...questions_minna_N5_2, ...questions_minna_N5_3];
