// Public beacon for the interactive quotes (quotes.travelagentjake.co.uk/<slug>).
// Each open of a quote page posts { slug } here; the new admin site (Supabase) keeps a running count plus the last 100 opens
// (time, device type and rough town from Netlify geo). No names, IP addresses or personal data are stored.
// Jake is NOT emailed when a quote is viewed. He only gets an email when the customer sends the booking form (quote-book).
import { rpc } from "../lib/supa.mjs";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };

export default async (req, context) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response("", { status: 405, headers: CORS });
  let b = {};
  try { b = JSON.parse(await req.text()); } catch {}
  const slug = String(b.slug || "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug)) return new Response("", { status: 400, headers: CORS });
  const ua = String(req.headers.get("user-agent") || "");
  if (/bot|crawl|spider|headless|lighthouse|preview/i.test(ua)) return new Response(null, { status: 204, headers: CORS });

  // The customer removed (or brought back) one of the options on their quote: leave a note on their enquiry.
  if (b.event === "remove" || b.event === "restore") {
    const hotel = String(b.hotel || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
    if (!(b.event === "remove" && !hotel)) await rpc("taj_quote_option_note", { p_slug: slug, p_event: b.event, p_hotel: hotel });
    return new Response(null, { status: 204, headers: CORS });
  }

  const geo = (context && context.geo) || {};
  const device = /ipad|tablet/i.test(ua) ? "Tablet" : /mobi|iphone|android/i.test(ua) ? "Mobile" : "Desktop";
  let from = "";
  try { const r = new URL(String(b.ref || "")); from = r.hostname.replace(/^www\./, ""); } catch {}
  const open = { t: new Date().toISOString(), device, place: [geo.city, geo.country && geo.country.name].filter(Boolean).join(", "), from };
  await rpc("taj_quote_view", { p_slug: slug, p_open: open });
  return new Response(null, { status: 204, headers: CORS });
};

export const config = { path: "/api/quote-view" };
