import { onRequestPost as authPost } from '../functions/api/auth';
import { onRequestPost as adminStoragePost } from '../functions/api/admin-storage';
import { onRequestGet as contentGet } from '../functions/api/content';
import { onRequestGet as announcementGet } from '../functions/api/announcement';
import { checkoutPost, webhookPost } from '../functions/api/billing';

interface Env {
  USERS_DB: D1Database;
  ADMIN_KV: KVNamespace;
  AUTH_SECRET: string;
  ADMIN_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_MONTHLY?: string;
  STRIPE_PRICE_YEARLY?: string;
  STRIPE_PRICE_LIFETIME?: string;
  APP_URL?: string;
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/api/announcement') {
      if (request.method !== 'GET') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return announcementGet({ request, env });
    }
    if (path === '/api/content') {
      if (request.method !== 'GET') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return contentGet({ request, env });
    }
    if (path === '/api/billing/checkout') {
      if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return checkoutPost({ request, env: env as Parameters<typeof checkoutPost>[0]['env'] });
    }
    if (path === '/api/billing/webhook') {
      if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return webhookPost({ request, env: env as Parameters<typeof webhookPost>[0]['env'] });
    }
    if (path === '/api/auth') {
      if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return authPost({ request, env: env as Parameters<typeof authPost>[0]['env'] });
    }
    if (path === '/api/admin-storage') {
      if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Метод не поддерживается.' }), { status: 405, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      return adminStoragePost({ request, env: env as Parameters<typeof adminStoragePost>[0]['env'] });
    }
    if (path.startsWith('/api/')) return new Response(JSON.stringify({ error: 'Маршрут API не найден.' }), { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    try { return await env.ASSETS.fetch(request); } catch { return new Response('Внутренняя ошибка сервера.', { status: 500 }); }
  },
};
