# Katoba — платформа подготовки к JLPT

Katoba — русскоязычная платформа для изучения японского языка и подготовки к JLPT (N5–N1).

**Стек:** React 18, TypeScript, Vite 6, Tailwind CSS 3. Клиентское приложение публикуется как Cloudflare Worker с static assets и API-маршрутами; данные аккаунтов находятся в Cloudflare D1, общие настройки и опубликованный контент — в KV.

## Локальная разработка

Требуется Node.js 20.

```bash
npm install
npm run dev
```

Команды проекта:

| Команда | Назначение |
| --- | --- |
| `npm run typecheck` | Проверка TypeScript (конфигурация сейчас включает `src`) |
| `npm run validate:content` | Проверка структуры учебных данных |
| `npm run build` | Production-сборка Vite в `dist/` |
| `npm run preview` | Локальный просмотр production-сборки |

GitHub Actions workflow **Katoba CI** выполняет typecheck, валидатор учебных данных и Vite build на PR в `main` и при push в настроенные ветки. Отдельный `npm test` пока не настроен: CI не следует считать набором серверных runtime-тестов.

## Архитектура

- `src/` — React UI, маршруты, учебные данные, профиль, практика, инструменты и админ-интерфейс.
- `src/data/` — исходные курсы, уроки, лексика и задания.
- `src/storage.ts` — локальное хранение и импорт/экспорт пользовательского профиля.
- `src/contentStore.tsx` — активное содержимое приложения с учетом опубликованных изменений.
- `functions/api/` — обработчики API, подключаемые Worker.
- `workers/index.ts` — маршрутизация Worker для API и static assets.
- `migrations/` — миграции Cloudflare D1.
- `wrangler.jsonc` — конфигурация Worker, static assets и bindings.

## API Worker

API-маршруты обрабатываются Worker (методы и действия валидируются сервером):

| Путь | Назначение |
| --- | --- |
| `POST /api/auth` | Регистрация, вход, сессия, профиль, восстановление пароля и административные действия авторизации |
| `POST /api/admin-storage` | Доступ к общему админ-хранилищу |
| `GET /api/content` | Получение опубликованного контента |
| `GET /api/announcement` | Получение объявления |
| `POST /api/billing/checkout` | Создание Stripe Checkout |
| `POST /api/billing/webhook` | Проверка и обработка webhook Stripe |

API не должен считаться проверенным только на основании успешной сборки; авторизованные runtime-сценарии требуют отдельного тестирования.

## Cloudflare bindings и конфигурация

В `wrangler.jsonc` объявлены:

- `USERS_DB` — D1 база `katoba-users`, миграции из `migrations/`.
- `ADMIN_KV` — KV namespace для общего админ-контента.
- `ASSETS` — каталог `dist/`; для неизвестных путей включен SPA fallback, запросы `/api/*` сначала направляются Worker.

Переменные и секреты, используемые Worker (значения секретов не хранить в репозитории):

- Обязательные для auth: `AUTH_SECRET`, binding `USERS_DB`.
- Для административных функций: `ADMIN_SECRET` (admin-storage), `ADMIN_EMAIL` (права владельца в auth).
- Google OAuth: `GOOGLE_CLIENT_ID`.
- Восстановление пароля: `RESEND_API_KEY`, `RESEND_FROM`, опционально `APP_URL`.
- Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, `STRIPE_PRICE_LIFETIME`; `APP_URL` используется для URL возврата.

Проверяйте фактические bindings и secrets в Cloudflare Dashboard для нужного окружения. Placeholder в tracked-конфигурации не означает, что OAuth/платежи настроены в production.

## Учебные данные и импорт уроков

Исходники учебных материалов находятся в `src/data/`. Скрипт импорта текстового урока:

```bash
node scripts/import-lesson.cjs lessons-src/minna-N5-2.txt
```

После изменения материалов запускайте `npm run validate:content` и `npm run build`. Проверка валидатора подтверждает структуру данных, но не экспертную корректность японского языка и полноту JLPT-контента.

## Безопасность и эксплуатация

- Не добавляйте реальные ключи, пароли, токены или персональные данные в репозиторий, PR и логи.
- Auth API использует серверные сессии; административные операции должны проверять роль/владельца на сервере.
- KV и D1 — серверные bindings; локальный browser storage сам по себе не синхронизирует данные с аккаунтом.
- До изменения production-конфигурации сверяйте Cloudflare environment, bindings, migrations и соответствующие secrets.
