#!/usr/bin/env node
/**
 * Валидатор учебных данных Katoba.
 * Загружает TS-модули данных через TypeScript transpile + VM, не меняя файлы приложения.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();

function loadTsModule(filename) {
  const full = path.resolve(filename);
  if (cache.has(full)) return cache.get(full).exports;
  const source = fs.readFileSync(full, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: full,
  }).outputText;
  const module = { exports: {} };
  cache.set(full, module);
  const localRequire = (request) => {
    if (request.startsWith('.')) {
      let target = path.resolve(path.dirname(full), request);
      if (!path.extname(target)) {
        if (fs.existsSync(target + '.ts')) target += '.ts';
        else if (fs.existsSync(path.join(target, 'index.ts'))) target = path.join(target, 'index.ts');
        else throw new Error(`Не найден модуль ${request} из ${full}`);
      }
      if (target.endsWith('.ts')) return loadTsModule(target);
    }
    return require(request);
  };
  const wrapper = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname){\n${compiled}\n})`, { filename: full });
  wrapper(module.exports, localRequire, module, full, path.dirname(full));
  return module.exports;
}

const errors = [];
const warnings = [];
const seenLessonIds = new Set();
const seenQuestionIds = new Set();
const placeholder = /(?:TODO|TBD|Lorem ipsum|placeholder|заглушка|заполнить позже|пример текста)/i;
const nonEmpty = (value) => typeof value === 'string' && value.trim().length > 0;
const report = (where, message) => errors.push(`[${where}] ${message}`);

function validateLesson(lesson, where) {
  if (!lesson || typeof lesson !== 'object') return report(where, 'урок не является объектом');
  for (const key of ['id', 'courseId', 'level', 'title', 'jp', 'subtitle']) {
    if (!nonEmpty(lesson[key])) report(where, `пустое обязательное поле ${key}`);
  }
  if (!Number.isInteger(lesson.number) || lesson.number < 1) report(where, 'number должен быть положительным целым');
  if (!['N5', 'N4', 'N3', 'N2', 'N1'].includes(lesson.level)) report(where, `неизвестный уровень ${lesson.level}`);
  if (seenLessonIds.has(lesson.id)) report(where, `дублирующийся id урока: ${lesson.id}`);
  seenLessonIds.add(lesson.id);
  for (const key of ['words', 'grammar', 'dialogues', 'passages', 'kanji', 'glossary', 'tags']) {
    if (!Array.isArray(lesson[key])) report(where, `${key} должен быть массивом`);
  }
  for (const [section, entries] of Object.entries({
    words: lesson.words || [],
    kanji: lesson.kanji || [],
    grammar: lesson.grammar || [],
    dialogues: lesson.dialogues || [],
    passages: lesson.passages || [],
  })) {
    entries.forEach((entry, index) => {
      const loc = `${where}.${section}[${index}]`;
      if (!entry || typeof entry !== 'object') return report(loc, 'элемент не является объектом');
      const fields = section === 'words' ? ['kana', 'romaji', 'ru']
        : section === 'kanji' ? ['k', 'read', 'ru', 'ex']
        : section === 'grammar' ? ['title', 'form', 'meaning']
        : section === 'dialogues' ? ['title']
        : ['title', 'jp', 'reading', 'ru'];
      for (const key of fields) if (!nonEmpty(entry[key])) report(loc, `пустое поле ${key}`);
      if (section === 'grammar') {
        if (!Array.isArray(entry.examples) || entry.examples.length === 0) report(loc, 'нет примеров');
        (entry.examples || []).forEach((ex, j) => ['jp', 'reading', 'ru'].forEach((key) => {
          if (!nonEmpty(ex[key])) report(`${loc}.examples[${j}]`, `пустое поле ${key}`);
        }));
      }
      if (section === 'dialogues') {
        if (!Array.isArray(entry.lines) || entry.lines.length < 2) report(loc, 'диалог должен иметь минимум 2 реплики');
        (entry.lines || []).forEach((line, j) => ['who', 'jp', 'reading', 'ru'].forEach((key) => {
          if (!nonEmpty(line[key])) report(`${loc}.lines[${j}]`, `пустое поле ${key}`);
        }));
      }
    });
  }
  const searchable = JSON.stringify(lesson);
  if (placeholder.test(searchable)) report(where, 'найден placeholder/TODO текст');
}

function validateQuestion(question, where) {
  if (!question || typeof question !== 'object') return report(where, 'задание не является объектом');
  for (const key of ['id', 'level', 'section', 'prompt', 'why', 'tip']) {
    if (!nonEmpty(question[key])) report(where, `пустое обязательное поле ${key}`);
  }
  if (seenQuestionIds.has(question.id)) report(where, `дублирующийся id вопроса: ${question.id}`);
  seenQuestionIds.add(question.id);
  if (!Array.isArray(question.options) || question.options.length !== 4) report(where, 'должно быть ровно 4 варианта ответа');
  else question.options.forEach((option, i) => {
    if (!nonEmpty(option)) report(where, `пустой вариант ответа ${i + 1}`);
  });
  if (!Number.isInteger(question.correct) || question.correct < 0 || question.correct >= (question.options || []).length) {
    report(where, 'correct должен быть индексом существующего варианта (0-based)');
  }
  if (!Array.isArray(question.whyNot) || question.whyNot.length !== (question.options || []).length) {
    report(where, 'whyNot должен иметь столько элементов, сколько вариантов');
  } else question.whyNot.forEach((explanation, i) => {
    if (i !== question.correct && !nonEmpty(explanation)) report(where, `нет объяснения неверного варианта ${i + 1}`);
  });
  if (placeholder.test(JSON.stringify(question))) report(where, 'найден placeholder/TODO текст');
}

try {
  const content = loadTsModule(path.join(root, 'src/data/content.ts'));
  const lessons = content.LESSONS;
  const questions = content.QUESTIONS;
  if (!Array.isArray(lessons) || lessons.length === 0) report('LESSONS', 'экспорт пуст или не массив');
  if (!Array.isArray(questions) || questions.length === 0) report('QUESTIONS', 'экспорт пуст или не массив');
  (lessons || []).forEach((lesson, i) => validateLesson(lesson, `LESSONS[${i}]`));
  (questions || []).forEach((question, i) => validateQuestion(question, `QUESTIONS[${i}]`));
  const lessonIds = new Set((lessons || []).map((lesson) => lesson.id));
  (questions || []).forEach((question, i) => {
    if (question.lesson && !lessonIds.has(question.lesson)) warnings.push(`QUESTIONS[${i}] ссылается на отсутствующий урок ${question.lesson}`);
  });
} catch (error) {
  report('loader', error && error.stack ? error.stack : String(error));
}

if (warnings.length) {
  console.warn('Предупреждения валидатора:');
  warnings.forEach((warning) => console.warn(`- ${warning}`));
}
if (errors.length) {
  console.error(`Проверка учебных данных не пройдена: ${errors.length} ошибок`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}
console.log(`Проверка учебных данных пройдена: уроков ${seenLessonIds.size}, вопросов ${seenQuestionIds.size}.`);
