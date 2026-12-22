-- Каталог ролей расширяется позже; администратор назначается через секрет ADMIN_EMAIL в окружении Worker.
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student';
