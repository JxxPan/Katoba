/**
 * Идентификатор OAuth-клиента Google (Google Cloud Console → APIs & Services → Credentials).
 * Пока пусто: кнопка «Войти через Google» сообщает, что вход скоро будет доступен.
 */
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

/**
 * Удалённое хранилище профиля (необязательно). Если указать адрес API, профиль будет синхронизироваться:
 * GET {REMOTE_URL}/profile → конверт профиля или 404; PUT {REMOTE_URL}/profile — сохранить конверт.
 * Пока пусто: данные хранятся только в браузере.
 */
export const REMOTE_URL = '';
export const REMOTE_TOKEN = '';

/**
 * Хеш PIN-кода администратора (SHA-256 от строки «katoba:ПИН»). Получить: node scripts/admin-pin-hash.cjs 123456
 * Если задан, админ-панель открывается только с этим PIN-кодом, а менять его в самой панели нельзя.
 * Пока пусто, PIN-код задаётся при первом входе (только на этом устройстве).
 */
export const ADMIN_PIN_HASH = '';
