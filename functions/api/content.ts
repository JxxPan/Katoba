interface Env { ADMIN_KV: { get(key: string): Promise<string | null> } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
export const onRequestGet = async ({ env }: { request: Request; env: Env }): Promise<Response> => {
  if (!env.ADMIN_KV) return json({ error: 'Облачное хранилище не настроено.' }, 503);
  const stored = await env.ADMIN_KV.get('katoba:published-content');
  if (!stored) return json({ content: null });
  try { return json({ content: JSON.parse(stored) }); }
  catch { return json({ error: 'Опубликованное содержимое повреждено.' }, 500); }
};
