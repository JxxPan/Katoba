# Katoba: серверная регистрация и Google OAuth

## Архитектура

- Cloudflare D1 database: `katoba-users` (binding `USERS_DB`).
- Таблица `users`: уникальный email, PBKDF2-SHA-256 hash пароля, Google subject и JSON профиля обучения.
- Worker `katoba` serves `POST /api/auth` and keeps existing `POST /api/admin-storage`.
- API sessions are HMAC-SHA-256 signed bearer tokens, valid for 14 days.
- Google ID tokens are verified server-side against Google tokeninfo, including audience and verified email.
- Profile data syncs to D1 for authenticated accounts. Browser local storage remains a local fallback.

## One-time Cloudflare setup

The D1 database and initial schema have already been created for this account.

1. In Cloudflare Workers & Pages, open Worker `katoba` → Settings → Variables and Secrets.
2. Add secret `AUTH_SECRET`. Generate a strong random value locally, for example:
   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   Keep it private; do not send it in chat or commit it.
3. In Google Cloud Console, create an OAuth 2.0 Client ID of type **Web application**. Add the deployed Katoba website origin to **Authorized JavaScript origins**.
4. Set the Google Web Client ID in Worker variable `GOOGLE_CLIENT_ID` and the frontend build variable `VITE_GOOGLE_CLIENT_ID` to the same value. The Client ID is public; do not use a client secret in the frontend.
5. The Worker bindings in `wrangler.jsonc` map the existing admin KV and the new D1 database. Keep the existing secret `ADMIN_SECRET` configured on Worker `katoba`.
6. Set the secret `ADMIN_EMAIL` to the exact email address of the Katoba account that owns administrative access. In Wrangler, run `npx wrangler secret put ADMIN_EMAIL` and enter the email at the prompt. Never put this value in the repository or frontend.
7. Deploy with Wrangler. The `0003_user_roles.sql` D1 migration adds persistent roles; verify that migrations were applied to the production database (`npx wrangler d1 migrations list katoba-users`).

## Deploy Worker code

The repository includes `workers/index.ts` as the Worker entrypoint. From the repository root, authenticate Wrangler with Cloudflare and deploy:

```sh
npx wrangler@latest deploy
```

Before deploying, replace the placeholder `REPLACE_WITH_GOOGLE_WEB_CLIENT_ID` in `wrangler.jsonc` with the Web Client ID. The frontend build also needs `VITE_GOOGLE_CLIENT_ID`.

## API actions

All actions are POST JSON to `/api/auth`:
- `register`: name, email, password (8–128 chars), optional initial profile.
- `login`: email and password.
- `google`: Google Identity Services credential.
- `session`: validate current bearer session and retrieve user/profile.
- `profile-save`: persist the signed-in user’s profile to D1.
- `admin-users-list`: list up to 500 accounts; available to the owner and accounts with the administrator role.
- `admin-user-role`: update an account role (`ученик`, `редактор`, `администратор`); available only to the owner account matching `ADMIN_EMAIL`.
- `admin-content-load` / `admin-content-publish`: load or publish shared learning content in Cloudflare KV; available to editors and administrators.
- `admin-announcement-get` / `admin-announcement-save` / `admin-announcement-clear`: manage the public announcement; available to administrators.
- `GET /api/announcement`: returns the active public announcement, if one is set.

The auth endpoint is same-origin relative to the frontend. If the frontend is hosted on a different domain from this Worker, configure a same-origin proxy or update the API URL and CORS policy deliberately; do not broadly enable wildcard CORS for authenticated requests.

## Security notes

Passwords are never stored as plaintext. Administrative actions validate the signed-in session and enforce role permissions server-side. The configured owner can assign roles; administrator accounts can manage users and read the audit log; editors and administrators can publish shared learning content. The configured owner cannot be demoted through this API. Role values are stored in D1; privileges apply only to API actions that explicitly enforce them. Email verification, MFA, and per-IP rate limiting remain future hardening tasks; use Cloudflare Turnstile/rate limiting and an email provider for production.
