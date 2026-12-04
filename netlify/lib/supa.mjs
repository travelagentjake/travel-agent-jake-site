// Writes from the website into the new admin database (Supabase). The key below is the public (publishable) key;
// the database only lets the public call a few named functions (taj_*), never read or change anything else.
const URL_ = "https://pceoexeaigtwwuadwjnw.supabase.co/rest/v1/rpc/";
const KEY = "sb_publishable_3ZSZDLQY7iloPmCfp8vzng_zcEUmpBY";

export async function rpc(fn, args) {
  try {
    const r = await fetch(URL_ + fn, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(5000) });
    const t = await r.text();
    if (!r.ok) { console.error("supabase " + fn, r.status, t.slice(0, 200)); return null; }
    try { return JSON.parse(t); } catch { return t; }
  } catch (e) { console.error("supabase " + fn, e.message); return null; }
}

export const ADMIN = "https://admin.travelagentjake.co.uk";
