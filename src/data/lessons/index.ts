/** Список подключённых уроков. Обновляется автоматически (scripts/import-lesson.cjs). */
import type { Lesson, Question } from '../catalog';
import { lesson_minna_N5_2, questions_minna_N5_2 } from './minna-N5-2';

export const IMPORTED_LESSONS: Lesson[] = [lesson_minna_N5_2];
export const IMPORTED_QUESTIONS: Question[] = [...questions_minna_N5_2];
