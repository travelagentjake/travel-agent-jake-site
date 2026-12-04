// Every hour, start the background booking check (see booking-sync-background.mjs).
import { SITE } from "../lib/pw.mjs";

export default async () => {
  await fetch(SITE + "/.netlify/functions/booking-sync-background", { method: "POST", headers: { "x-admin-key": process.env.PW_ADMIN_KEY || "" } }).catch(() => {});
  return new Response("", { status: 202 });
};

// Switched off on 1 Dec 2026: the new admin site (admin.travelagentjake.co.uk) replaced the old dashboard. Jake controls chasing himself.
// export const config = { schedule: "@hourly" };
