import { onRequestPost as authPost } from '../functions/api/auth';
import { onRequestPost as adminStoragePost } from '../functions/api/admin-storage';
import { onRequest as adminContent } from '../functions/api/admin-content';

interface Env {
  USERS_DB: D1Database;
  ADMIN_KV: KVNamespace;
  AUTH_SECRET: string;
  ADMIN_SECRET: string;
  ADMIN_EMAIL: string;
  GOOGLE_CLIENT_ID: string;
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/api/auth') {
      if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return authPost({ request, env });
    }
    if (path === '/api/admin-storage') return adminStoragePost({ request, env });
    if (path === '/api/admin/content' || path.startsWith('/api/admin/content/')) return adminContent({ request, env });
    return env.ASSETS.fetch(request);
  },
};
