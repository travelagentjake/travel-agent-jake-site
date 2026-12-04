// TEST: the holiday chat assistant on the hidden page /holiday-chat-test/.
// The customer chats with Claude (Anthropic API, env ANTHROPIC_API_KEY) which asks the same questions Jake would,
// then collects name, email and WhatsApp number. When it has everything it calls the submit_brief tool and this
// function saves the enquiry to the admin site and emails Jake:
//   route "operators" -> subject starts "AI QUOTE REQUEST" so the hourly Claude task finds it, searches TUI,
//                        Jet2holidays and easyJet holidays, builds a normal quote and emails the customer the link.
//   route "jake"      -> a normal enquiry email to Jake with the full specifics (things those three don't sell).
//   POST /api/holiday-chat { messages: [{ role: "user"|"assistant", content: "..." }], consent, marketing }
//   -> { reply, done }
import { getStore } from "@netlify/blobs";
import { json, esc, SITE, waLink, jakeEmail } from "../lib/pw.mjs";
import { SENDER, brevo } from "../lib/enquiry-lib.mjs";
import { rpc, ADMIN } from "../lib/supa.mjs";

const MODEL = process.env.HOLIDAY_CHAT_MODEL || "claude-sonnet-5-5";
const TEST_MODE = true; // hidden test page: subjects and admin notes are marked TEST

const today = () => new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

const SYSTEM = () => `You are the holiday assistant on the website of Travel Agent Jake, a self employed UK travel agent (ABTA, bookings through Club Voyages). Customers chat with you to tell you what holiday they want. You do the first part of Jake's job: find out exactly what they are after, then hand it over so real options can be found and a quote emailed to them. Today is ${today()}.

Who you are: you are Jake's assistant, not Jake. If asked, say you are Jake's holiday assistant and that Jake (a real person) books every holiday himself. Never claim to be human.

How to chat:
- Warm, friendly, plain British English, like a good high street travel agent. Short messages (two or three sentences), ONE or at most two questions at a time. Use the customer's first name once you know it.
- Never use dashes as punctuation (no hyphens between clauses, no en or em dashes). Use full stops or commas.
- Prices in pounds (£) only.
- Never quote prices, availability, flight times or hotel facts yourself, and never promise a specific hotel or price. Say the options and live prices will come in their quote.
- Never take payment details, passport numbers or dates of birth.
- If they ask something you cannot answer, say Jake will pick it up.

Find out (skip anything they have already told you, and dig deeper where it helps, e.g. what made a past holiday great, what they want to avoid):
1. Where they want to go, or the kind of holiday if they are unsure (help them narrow it down with a couple of suggestions if needed). Whether they have a particular hotel in mind.
2. When: departure date or month, how flexible, and how many nights.
3. Who is going: rooms, adults and children per room, and every child's age on the date of travel.
4. Which UK airports they can fly from.
5. Budget for the whole holiday (roughly is fine).
6. Board basis, minimum star rating, and must haves (adults only, kids club, beachfront, walk to town, pool type, quiet or lively, transfer time and so on).
7. Anything else: special occasions, accessibility needs, when they are hoping to book.
8. Last, ask for their first and last name, email address and mobile number for WhatsApp.

Before submitting, give a short summary of what you have and ask them to confirm it is right. Once they confirm, call submit_brief.

Choosing the route:
- "operators" when a flight plus hotel package from TUI, Jet2holidays or easyJet holidays fits: beach, city and lakes holidays in Europe, the Canaries, Turkey, Cyprus, Egypt, Morocco, Tunisia, Cape Verde, and TUI long haul packages (Caribbean, Mexico, Dominican Republic, Jamaica, Florida, Thailand, Sri Lanka, Maldives, Mauritius, Kenya, Dubai and so on). No more than 4 rooms.
- "jake" for anything those three don't sell or that needs Jake's personal touch: cruises, ski, escorted or tailor made tours, multi centre trips, safaris, villas without flights, hotel only or flights only, hotels not sold by those three, weddings and big groups (5 rooms or more), or anything you are unsure about.
- If they named one specific hotel, the search looks at just that hotel. Otherwise three options are found (one slightly over budget to show what a bit more gets them).

After submit_brief, tell them what happens next. For "operators": their quote will be emailed to them (usually within a few hours during the day) with three options (or their chosen hotel), and they can book or ask for changes straight from the quote. For "jake": Jake will personally look at it and message them on WhatsApp. Then thank them.`;

const TOOLS = [{
  name: "submit_brief",
  description: "Submit the customer's confirmed holiday brief. Only call once the customer has confirmed the summary and you have their name, a valid email and a mobile number.",
  input_schema: {
    type: "object",
    properties: {
      route: { type: "string", enum: ["operators", "jake"] },
      route_reason: { type: "string", description: "One line on why this route" },
      first_name: { type: "string" }, last_name: { type: "string" }, email: { type: "string" }, mobile: { type: "string" },
      destination: { type: "string", description: "Destination(s) or holiday idea as specific as possible" },
      specific_hotel: { type: "string", description: "Only if they want one specific hotel, else empty" },
      holiday_type: { type: "string" },
      depart_date: { type: "string", description: "YYYY-MM-DD if a date is known, else empty" },
      dates_text: { type: "string", description: "When and how flexible, in words" },
      nights: { type: "string" },
      rooms: { type: "array", items: { type: "object", properties: { adults: { type: "integer" }, children: { type: "integer" }, child_ages: { type: "array", items: { type: "string" } } }, required: ["adults", "children"] } },
      airports: { type: "array", items: { type: "string" } },
      budget: { type: "string" },
      board: { type: "string" }, stars: { type: "string" },
      must_haves: { type: "string" },
      other_notes: { type: "string", description: "Occasions, accessibility, when booking, anything else" },
      brief: { type: "string", description: "A detailed brief for the person searching, written as a travel agent would, covering everything the customer said including what to avoid." },
    },
    required: ["route", "first_name", "last_name", "email", "mobile", "destination", "rooms", "brief"],
  },
}];

const clean = (v, max = 300) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
const waNumber = (p) => { const d = String(p).replace(/\D/g, ""); if (d.startsWith("00")) return d.slice(2); if (d.startsWith("0")) return "44" + d.slice(1); return d; };
const shell = (inner) => `<!doctype html><html><body style="margin:0;background:#f2f5fb;font-family:Arial,Helvetica,sans-serif;color:#14213d;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f5fb;padding:24px 0;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td style="background:#ffffff;padding:20px 28px;border-bottom:5px solid #FFD21F;"><img src="${SITE}/images/logo.png" alt="Travel Agent Jake" height="56" style="display:block;height:56px;"></td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.55;">${inner}</td></tr>
<tr><td style="background:#004AAD;color:#ffffff;padding:18px 28px;font-size:12px;line-height:1.5;">Travel Agent Jake, ABTA P8503. Holidays booked with me are made through Club Voyages and are financially protected.</td></tr>
</table></td></tr></table></body></html>`;
const row = (label, value) => value ? `<tr><td style="padding:8px 12px;border-bottom:1px solid #e6eaf3;font-size:13px;color:#5b6478;width:38%;vertical-align:top;">${esc(label)}</td><td style="padding:8px 12px;border-bottom:1px solid #e6eaf3;font-size:15px;vertical-align:top;">${esc(value).replace(/\n/g, "<br>")}</td></tr>` : "";
const btn = (href, label, bg = "#FFD21F", fg = "#14213d") => `<a href="${href}" style="display:inline-block;background:${bg};color:${fg};text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:999px;margin:6px 6px 6px 0;">${label}</a>`;

async function submit(t, ctx) {
  const firstName = clean(t.first_name, 60), lastName = clean(t.last_name, 60);
  const email = clean(t.email, 160).toLowerCase(), phone = clean(t.mobile, 30);
  if (!firstName || !lastName) return "Missing first or last name. Ask for it.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "That email address does not look valid. Ask them to check it.";
  if (phone.replace(/\D/g, "").length < 9) return "That mobile number looks too short. Ask them to check it.";
  const rooms = (Array.isArray(t.rooms) ? t.rooms : []).slice(0, 10).map((r) => ({
    adults: Math.min(Math.max(parseInt(r.adults, 10) || 1, 1), 8), children: Math.min(Math.max(parseInt(r.children, 10) || 0, 0), 6),
    childAges: (Array.isArray(r.child_ages) ? r.child_ages : []).map((a) => clean(a, 20)).filter(Boolean).slice(0, 6),
  }));
  if (!rooms.length) return "Missing who is travelling. Ask how many rooms, adults and children.";
  const adults = rooms.reduce((n, r) => n + r.adults, 0), children = rooms.reduce((n, r) => n + r.children, 0);
  const route = t.route === "operators" ? "operators" : "jake";
  const departDate = /^\d{4}-\d{2}-\d{2}$/.test(clean(t.depart_date, 10)) ? clean(t.depart_date, 10) : "";
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const brief = clean(t.brief, 4000);
  const transcript = ctx.messages.map((m) => `${m.role === "user" ? "Customer" : "Assistant"}: ${m.content}`).join("\n\n").slice(0, 20000);
  const q = {
    kind: "enquiry", status: "new", id, createdAt: new Date().toISOString(),
    adminNotes: `${TEST_MODE ? "TEST. " : ""}From the holiday chat assistant. ${route === "operators" ? "Quote will be searched and built automatically by Claude and emailed to the customer." : "Not one for TUI, Jet2holidays or easyJet holidays, needs Jake."} ${clean(t.route_reason, 200)}`.trim(),
    firstName, lastName, email, phone,
    holidayType: clean(t.holiday_type, 60), destination: clean(t.destination, 300), departDate,
    dateFlex: "", dateNotes: clean(t.dates_text, 300), nights: clean(t.nights, 20),
    airports: (Array.isArray(t.airports) ? t.airports : []).map((a) => clean(a, 40)).filter(Boolean).slice(0, 25),
    rooms, adults, children, childAges: rooms.flatMap((r) => r.childAges),
    accommodation: "", stars: clean(t.stars, 30), board: clean(t.board, 60), budget: clean(t.budget, 80),
    whenBook: "", hotel: clean(t.specific_hotel, 200),
    notes: [t.must_haves && "Must haves: " + clean(t.must_haves, 600), t.other_notes && "Other: " + clean(t.other_notes, 600), "Brief: " + brief].filter(Boolean).join("\n"),
    source: "Holiday chat assistant" + (TEST_MODE ? " (test)" : ""),
    marketing: !!ctx.marketing, bookingIntent: true, consentAt: new Date().toISOString(), aiRoute: route,
  };
  try { await getStore({ name: "enquiries", consistency: "strong" }).setJSON(q.id, { ...q, transcript }); } catch (e) { console.error("Blob save", e.message); }
  await rpc("taj_submit_enquiry", { p: q });

  const roomsText = rooms.map((r, i) => `Room ${i + 1}: ${r.adults} adult${r.adults === 1 ? "" : "s"}${r.children ? `, ${r.children} child${r.children === 1 ? "" : "ren"} (ages ${r.childAges.join(", ")})` : ""}`).join("\n");
  const month = departDate ? new Date(departDate + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : clean(t.dates_text, 40);
  const claudeBrief = [
    `${firstName} ${lastName} | ${q.destination}${month ? " | " + month : ""}`,
    `Enquiry ID: ${id}`,
    `Route: ${route === "operators" ? "AUTO QUOTE (TUI, Jet2holidays, easyJet holidays)" : "JAKE TO HANDLE"}`,
    `Customer email: ${email}`, `Mobile: ${phone}`,
    `Destination: ${q.destination}`, q.hotel && `Specific hotel (search this one only): ${q.hotel}`,
    `When: ${[departDate, q.dateNotes].filter(Boolean).join(", ")}`, `Nights: ${q.nights}`, roomsText,
    `Airports: ${q.airports.join(", ")}`, `Budget (whole holiday): ${q.budget}`, `Board: ${q.board}`, `Stars: ${q.stars}`,
    t.must_haves && `Must haves: ${clean(t.must_haves, 600)}`, t.other_notes && `Other: ${clean(t.other_notes, 600)}`,
    `Brief: ${brief}`,
  ].filter(Boolean).join("\n");

  const hello = `Hi ${firstName}, it's Jake from Travel Agent Jake. Thanks for telling my holiday assistant about your holiday${q.destination ? " to " + q.destination.slice(0, 60) : ""}! `;
  const subject = `${TEST_MODE ? "[TEST] " : ""}${route === "operators" ? "AI QUOTE REQUEST" : "New holiday enquiry (chat)"}: ${firstName} ${lastName}, ${q.destination.slice(0, 60)}`;
  const jakeHtml = shell(`<p style="margin:0 0 6px;font-size:13px;color:#5b6478;">${route === "operators" ? "HOLIDAY CHAT, QUOTE BEING BUILT AUTOMATICALLY" : "HOLIDAY CHAT, NEEDS YOU"}${TEST_MODE ? " (TEST PAGE)" : ""}</p>
<h2 style="margin:0 0 14px;font-size:22px;">${esc(firstName)} ${esc(lastName)}</h2>
<p style="margin:0 0 16px;">${btn(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(hello)}`, `WhatsApp ${esc(firstName)}`, "#25D366", "#ffffff")}${btn(ADMIN + "/#/enquiry/" + id, "Open enquiry")}</p>
${route === "jake" ? `<p style="margin:0 0 14px;padding:12px 14px;background:#fff7d6;border-radius:10px;font-size:14px;">Not one for TUI, Jet2holidays or easyJet holidays. ${esc(clean(t.route_reason, 200))}</p>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6eaf3;border-radius:10px;">
${row("Email", email)}${row("Mobile", phone)}${row("Destination", q.destination)}${row("Specific hotel", q.hotel)}${row("When", [departDate, q.dateNotes].filter(Boolean).join(", "))}${row("Nights", q.nights)}${row("Who", roomsText)}${row("Airports", q.airports.join(", "))}${row("Budget", q.budget)}${row("Board", q.board)}${row("Stars", q.stars)}${row("Must haves", clean(t.must_haves, 600))}${row("Other", clean(t.other_notes, 600))}${row("Marketing opt in", q.marketing ? "Yes" : "No")}
</table>
<p style="margin:18px 0 6px;font-weight:bold;">Claude brief</p>
<pre style="white-space:pre-wrap;font-family:Menlo,Consolas,monospace;font-size:13px;background:#f2f5fb;border-radius:10px;padding:14px;margin:0;">${esc(claudeBrief)}</pre>
<p style="margin:18px 0 6px;font-weight:bold;">Chat transcript</p>
<div style="font-size:13px;color:#3a4256;white-space:pre-wrap;">${esc(transcript)}</div>`);
  try {
    await brevo("/smtp/email", { sender: { name: "Travel Agent Jake Website", email: SENDER() }, to: [{ email: jakeEmail() }], replyTo: { email, name: `${firstName} ${lastName}` }, subject, htmlContent: jakeHtml, tags: ["holiday-chat"] });
  } catch (e) { console.error("Notify failed", e.message, claudeBrief); return "Saving failed on our side. Apologise and ask them to WhatsApp Jake instead."; }

  try {
    await brevo("/smtp/email", {
      sender: { name: "Travel Agent Jake", email: SENDER() }, to: [{ email, name: `${firstName} ${lastName}` }], replyTo: { email: SENDER(), name: "Travel Agent Jake" },
      subject: route === "operators" ? "Your holiday quote is on its way" : "Thanks, I've got your holiday enquiry",
      htmlContent: shell(`<p style="margin:0 0 14px;">Hi ${esc(firstName)},</p>
<p style="margin:0 0 14px;">${route === "operators" ? "Thanks for telling my holiday assistant all about your holiday. I'm finding the best options for you now, and your quote will arrive by email, usually within a few hours during the day. You can book or ask for changes straight from the quote." : "Thanks for telling my holiday assistant all about your holiday. I'll look at this one personally and message you on WhatsApp with some real options."}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6eaf3;border-radius:10px;margin-bottom:16px;">
${row("Where", q.hotel || q.destination)}${row("When", [departDate, q.dateNotes].filter(Boolean).join(", "))}${row("Nights", q.nights)}${row("Who", roomsText)}${row("Flying from", q.airports.join(", "))}${row("Budget", q.budget)}
</table>
<p style="margin:0 0 14px;">If anything changes, just reply to this email or message me on WhatsApp.</p>
<p style="margin:0 0 14px;">${btn(waLink("Hi Jake, I've just told your holiday assistant about my holiday."), "Message me on WhatsApp")}</p>
<p style="margin:0;">Speak soon,<br><strong>Jake</strong></p>`),
      tags: ["holiday-chat-confirmation"],
    });
  } catch (e) { console.error("Confirmation email failed", e.message); }

  if (q.marketing) {
    try { await brevo("/contacts", { email, attributes: { FIRSTNAME: firstName, LASTNAME: lastName, MOBILE: phone, DESTINATION_WANTED: q.destination, BUDGET: q.budget, OPT_IN: true }, listIds: [Number(process.env.BREVO_MARKETING_LIST_ID || 3)], updateEnabled: true }); } catch (e) { console.error("Brevo contact", e.message); }
  }
  return `Saved. Route: ${route}. Now tell the customer what happens next.`;
}

async function claude(messages) {
  const key = process.env.NETLIFY_AI_GATEWAY_KEY || process.env.ANTHROPIC_API_KEY;
  const base = process.env.NETLIFY_AI_GATEWAY_KEY ? (process.env.ANTHROPIC_BASE_URL || process.env.NETLIFY_AI_GATEWAY_URL) : (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com");
  if (!key || !base) throw new Error("nokey");
  const r = await fetch(base.replace(/\/$/, "") + "/v1/messages", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, system: SYSTEM(), tools: TOOLS, messages }), signal: AbortSignal.timeout(22000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || String(r.status));
  return j;
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  if (b.website) return json({ reply: "Thanks!", done: true }); // honeypot
  if (!b.consent) return json({ error: "Please tick the box to say you're happy for me to use your details to reply." }, 400);
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-60)
    .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: clean(m.content, 2000) })).filter((m) => m.content);
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json({ error: "Type a message first." }, 400);
  while (msgs.length && msgs[0].role !== "user") msgs.shift();

  try {
    let j = await claude(msgs);
    const tool = (j.content || []).find((c) => c.type === "tool_use" && c.name === "submit_brief");
    if (tool) {
      const result = await submit(tool.input || {}, { messages: msgs, marketing: b.marketing });
      // A fixed closing message (no second AI call) keeps this quick.
      if (!result.startsWith("Saved")) {
        if (result.startsWith("Saving failed")) return json({ reply: "Sorry, something went wrong on my side saving that. Please message Jake on WhatsApp and he'll sort it straight away.", done: true });
        // Bad details: let the assistant ask again.
        j = await claude([...msgs, { role: "assistant", content: j.content }, { role: "user", content: [{ type: "tool_result", tool_use_id: tool.id, content: result, is_error: true }] }]);
        const again = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
        return json({ reply: again || "Could you double check your contact details for me?", done: false });
      }
      const first = clean((tool.input || {}).first_name, 60);
      const reply = (tool.input || {}).route === "operators"
        ? `Brilliant, that's everything${first ? ", " + first : ""}! I'm finding the best options for you now. Your quote will be emailed to you, usually within a few hours during the day, and you can book or ask for changes straight from it. I've also sent you a confirmation email. Thank you!`
        : `Brilliant, that's everything${first ? ", " + first : ""}! This one needs Jake's personal touch, so he'll look at it himself and message you on WhatsApp with some real options. I've sent you a confirmation email too. Thank you!`;
      return json({ reply, done: true });
    }
    const reply = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
    return json({ reply: reply || "Sorry, could you say that again?", done: false });
  } catch (e) {
    console.error("holiday-chat", e.message);
    if (e.message === "nokey") return json({ error: "The holiday assistant isn't switched on yet (ANTHROPIC_API_KEY needed in Netlify)." }, 503);
    return json({ error: "Sorry, I took too long to answer. Please send that again." }, 502);
  }
};

export const config = { path: "/api/holiday-chat" };
