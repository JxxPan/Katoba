interface Env { ADMIN_KV: { get(key: string): Promise<string | null> } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
export const onRequestGet = async ({ env }: { request: Request; env: Env }): Promise<Response> => {
  if (!env.ADMIN_KV) return json({ error: 'Облачное хранилище не настроено.' }, 503);
  const stored = await env.ADMIN_KV.get('katoba:announcement');
  if (!stored) return json({ announcement: null });
  try { const announcement = JSON.parse(stored); return json({ announcement: announcement?.active === true ? announcement : null }); }
  catch { return json({ error: 'Объявление повреждено.' }, 500); }
};
