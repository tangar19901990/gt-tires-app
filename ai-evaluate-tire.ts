// GT Tires — Supabase Edge Function: ai-evaluate-tire (OpenAI)
// Проєкт gt-tires (lxeswqlkereptdtwytbp). Ключ OpenAI — лише Supabase Secret OPENAI_API_KEY.
//
// Захист: потрібен JWT ЗАЛОГІНЕНОГО користувача (anon-ключ не підходить),
// origin лише з github.io, ліміт запитів на користувача, обмеження довжини тексту.
// Раніше стояв спільний ключ x-app-key, але він лежав у публічному app.js, тож захисту не давав.
//
// Деплой: Supabase → Edge Functions → ai-evaluate-tire (verify_jwt = off, перевірка нижче).

const ALLOWED_ORIGIN = "https://tangar19901990.github.io";
const MAX_TEXT = 4000;                 // символів у запиті
const RATE_LIMIT = 20;                 // запитів на користувача
const RATE_WINDOW_MS = 10 * 60 * 1000; // за 10 хвилин
const hits = new Map<string, number[]>(); // best-effort, у межах одного інстансу

const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-app-key",
  "Vary": "Origin",
};
const SCHEMA = { brand: "", model: "", size: "", year: 0, tread_mm: 0, repairs: "", condition_score: 0, risk: "", max_buy_price: 0, recommended_sell_price_min: 0, recommended_sell_price_max: 0, decision: "", comment: "" };

function json(o: unknown, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
}

// Повертає id користувача або null. Для anon-токена /auth/v1/user відповідає помилкою.
async function authUser(req: Request): Promise<string | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !url || !anon) return null;
  try {
    const r = await fetch(url + "/auth/v1/user", { headers: { apikey: anon, Authorization: "Bearer " + token } });
    if (!r.ok) return null;
    const u = await r.json();
    return u?.id || null;
  } catch { return null; }
}

function rateLimited(id: string): boolean {
  const now = Date.now();
  const arr = (hits.get(id) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_LIMIT) { hits.set(id, arr); return true; }
  arr.push(now); hits.set(id, arr);
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const origin = req.headers.get("origin");
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "bad origin" }, 403);

  const uid = await authUser(req);
  if (!uid) return json({ error: "unauthorized" }, 401);
  if (rateLimited(uid)) return json({ error: "too many requests" }, 429);

  let text = "";
  try { text = ((await req.json()) as { text?: string }).text || ""; } catch { /* ignore */ }
  if (!text.trim()) return json({ error: "no text" }, 400);
  if (text.length > MAX_TEXT) return json({ error: "text too long" }, 413);

  const key = (Deno.env.get("OPENAI_API_KEY") || "").trim();
  if (!key) return json({ error: "OPENAI_API_KEY not set" }, 500);

  const system = "Ти — експерт з оцінки вживаних шин в Україні (ціни у гривнях). З опису витягни дані й оціни шину. Поверни ВИКЛЮЧНО валідний JSON (json) без markdown, рівно з полями: " + JSON.stringify(SCHEMA) + ". decision — одне з: 'Купувати'/'Торгуватися'/'Не купувати'. Що не видно — 0 або \"\".";
  let r: Response;
  try {
    r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: "gpt-4o-mini", temperature: 0.2, max_tokens: 600, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: text }] }),
    });
  } catch (e) { return json({ error: "fetch failed", detail: String(e) }, 502); }
  if (!r.ok) return json({ error: "openai " + r.status, detail: (await r.text()).slice(0, 600) }, 502);
  try {
    const data = await r.json();
    const content = data?.choices?.[0]?.message?.content || "{}";
    let p: Record<string, unknown>;
    try { p = JSON.parse(content); } catch { p = {}; }
    const out: Record<string, unknown> = { ...SCHEMA };
    for (const k of Object.keys(SCHEMA)) if (k in p) out[k] = p[k];
    return json(out, 200);
  } catch (e) { return json({ error: String(e) }, 500); }
});
