/* Travel Agent Jake interactive quote renderer.
   Each quote page (quotes/<slug>/index.html) only holds a JSON data block (id="quote-data").
   This file turns that data into the full page, so new quotes only need new data, not new code.
   Data shape (all text fields are plain text, keep them free of dashes):
   {
     slug, customer, title, tag, subtitle, intro, heroImg, heroAlt, heroPos,
     facts: [[label, value]], partyLabel ("all 11"), whatsappName,
     compareIntro, hotelsIntro, compareTitle, hotelsTitle, pickTitle (optional heading overrides, e.g. when every option is the same hotel),
     hotels: [{ id, match, name, area, country, rating, reviews, transfer (minutes), slides (bool),
                badge, total, pp (per paying person when free > 0), free (number of free child places), depositAmt (this hotel's deposit for the party, when it differs from depositTotal), tax (tourist tax paid at the hotel, £ for the party), taxNote, taxLabel (e.g. 'resort fee' when the local charge is not a tourist tax), taxWhere (optional, replaces 'paid locally at the hotel'), rooms, board, why, feats: [], site, imgs: [full image URLs], deposit }],
     extras: [{ id, cat, title, text, price (unit price), unit ("per person", "per car for 8 days"),
                units (defaults to partyCount for "per person", else 1), separate (bool: not part of the tour operator booking, so not in the direct debits),
                prices: { <hotel id>: total for the party } for prices that change by hotel (room upgrades, private transfers),
                hotels: [hotel ids it applies to] }], extrasIntro,
     Extras only show with a real live price. No price means it is left off the page. Extras never link out to other sellers.
     dates: [{ id, label, total, pp, note, current (bool) }], datesIntro   // other dates with their prices, editable from the dashboard
     hotels[].upgrade: { title, text, perks, options: [{ name, price, extra (extras id, adds it from the card) }], note, button (label: keeps the box closed behind a button on the card) }
     hotels[].roomChoice: { title, intro, note, base: { name, text, facts: [], imgs: [[url, caption]] }, options: [{ extra (extras id, price comes from there), name, text, facts, imgs }] }
       gives the option its own Rooms tab where the customer picks a room upgrade. Give those extras the same group (one at a time) and roomTab: true so they are left off the Extras tab
     wholePounds: true shows every amount in whole pounds, rounded up (per person prices and monthly payments included)
     extras may also have group: extras in the same group are either or (one villa upgrade at a time)
     extras may also have qty: { max, label } for items bought one at a time (bags): price is per item and the customer picks how many
     touristTax: { amount, note }   // default tourist tax for every hotel; a hotel's own tax/taxNote wins. Required on every quote (CMA).
     sections: [{ id, title, intro, html, after: "hotels" | "trip" | "todo", hotels (optional: [hotel ids] to show the section only on those options) }],   // custom sections from Jake's notes
     flights: { intro, legs: [{ group (optional heading, e.g. the hotels these flights are for), tag, date, from, fromCode, to, toCode, dep, arr, dur, carrier }] },
     rooms: [], included: [],
     hotels[].package: { dates, flights: { legs: [same as flights.legs] }, transfer (text), included: [] }   // whole package on the option card: hotel, dates, flights and transfers together. When every hotel has a package, the separate Flights section is left off.
     areas: [{ img, title, text }],
     areas: [{ img, title, text, alt, link (GetYourGuide page, affiliate code added automatically), linkLabel }],
     departDate (YYYY-MM-DD), depositTotal, partyCount   // used by the built in monthly payment calculator
     roomCount (optional, number of rooms; normally left out because the rooms come from the customer's enquiry. A hotel can also have its own roomCount when that option needs a different number of rooms)
     priceIntro, steps: [[title, text]], smallprint, prepared,
     moreTab (optional short label for the More tab, e.g. 'Trips', when the custom sections are excursions; keep it short so the tab row fits one line on a phone), moreTabTitle (its longer screen reader label),
     flightsOnly (true for a flight only quote: no photos, no About tab, flights shown open on each option card), colName/colArea (glance table headings), hotels[].roomIcon (emoji in place of the bed),
     hideCols (optional, ['transfer'] leaves the Transfer column off the comparison table), weatherIntro (optional), noWeather (true to leave the weather section off), balanceWeeks (optional exception, weeks before travel the balance is due, default 14), fullPayment (true when the holiday is paid in full at booking)
     trip (multi stop holidays, one price): { name, title, total, pp, depositAmt, deposit, tax, taxLabel, taxWhere, taxNote, included: [], fees: [[hotel, [lines]]], feesNote }
       hotels then holds one card per stop, in order, with no prices: { id, name, place (short, for the buttons), nights ('Nights 1 to 2'), dates, area, country, rooms, board, imgs, story, about, feats, resort,
       arrive: [[icon, title, text]] (how they get to this stop), leave: [[icon, title, text]] (last stop only), fees: [lines], wxDate (YYYY-MM-DD, for the weather month), package: { dates, hotelOnly: true } }
       areas[].hotels puts each thing to do on its own stop. Pages: welcome, trip at a glance, one page per stop, price, decide
     balance payment: every quote shows paying the balance by its due date and spreading it by monthly direct debit as two equal choices, with neither ticked on the booking form.
       The one exception is a zero deposit (zeroDeposit below), which always needs the monthly direct debit. payChoice: false turns the choice off.
     balanceDue (YYYY-MM-DD, also hotels[].balanceDue): the exact balance date when the supplier sets one, instead of balanceWeeks before travel
     families (true when each card is a different family or group travelling together, so nothing is an either or): every hotel then carries its own optionLabel ("Aditi's family"), partyLabel ("five of them") and partyCount.
       The cards, glance list, cost box, calculator and booking form use that family's label and numbers, and the sort buttons and Remove this option are left off
     keepPaymentTerms (true leaves the deposit wording as written once travel is inside the full payment window, for customers who have already booked or have their own agreed balance date)
   }
*/
(function () {
  var BASE = JSON.parse(document.getElementById('quote-data').textContent);
  var CONFIG_URL = 'https://travelagentjake.co.uk/api/quote-config?slug=';
  /* Jake's amendments (hidden hotels, edited wording or prices) are saved from the dashboard
     and applied on top of the page data, so changes need no rebuild. */
  function applyAmendments(Q, a) {
    if (!a) return Q;
    var hidden = a.hidden || [], edits = a.edits || {};
    Q.hotels = (Q.hotels || []).filter(function (h) { return hidden.indexOf(h.id) < 0; }).map(function (h) {
      var e = edits[h.id] || {}, o = {};
      for (var k in h) o[k] = h[k];
      ['why', 'badge', 'rooms'].forEach(function (k) { if (e[k]) o[k] = e[k]; });
      ['total', 'pp', 'tax'].forEach(function (k) { if (e[k] !== undefined && e[k] !== '' && !isNaN(Number(e[k]))) o[k] = Number(e[k]); });
      return o;
    });
    if (a.intro) Q.intro = a.intro;
    if (a.subtitle) Q.subtitle = a.subtitle;
    if (a.note) Q.jakeNote = a.note;
    if (a.fullPayment === true) Q.fullPayment = true;
    if (Array.isArray(a.extras)) Q.extras = a.extras;
    if (Array.isArray(a.dates)) Q.dates = a.dates;
    if (a.datesIntro) Q.datesIntro = a.datesIntro;
    if (a.priceIntro) Q.priceIntro = a.priceIntro;
    if (a.extrasIntro) Q.extrasIntro = a.extrasIntro;
    if (a.touristTax && (a.touristTax.amount != null || a.touristTax.note)) Q.touristTax = a.touristTax;
    return Q;
  }
  var done = false, shut = false;
  /* a quote Jake has closed in the dashboard is taken away from the customer: nothing of it is shown */
  function closedScreen() {
    if (shut) return; shut = true; done = true;
    document.title = 'This quote has expired | Travel Agent Jake';
    document.body.className = '';
    document.body.innerHTML = '<div style="font-family:Archivo,Arial,sans-serif;max-width:520px;margin:12vh auto;padding:0 20px;text-align:center;color:#10142B"><h1 style="color:#004AAD;font-size:26px;margin:0 0 12px">This quote has expired</h1><p style="font-size:17px;line-height:1.5;margin:0 0 20px">Thank you so much for taking a look. To get an updated quote, please get in touch with Jake and he will be delighted to help.</p><a href="https://wa.me/447899290262?text=' + encodeURIComponent('Hi Jake, my holiday quote has expired. Could I please have an updated quote?') + '" style="display:inline-block;background:#25D366;color:#fff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:999px">Message Jake on WhatsApp</a></div>';
    try { var k = localStorage.getItem('taj-jake') === '1' || /[?&]jake/.test(location.search); if (!k) navigator.sendBeacon('https://travelagentjake.co.uk/api/quote-view', new Blob([JSON.stringify({ slug: BASE.slug, ref: (document.referrer || '').slice(0, 200) })], { type: 'text/plain' })); } catch (e) {}
  }
  var partyRooms = null;
  function go(a) { if (done) return; done = true; if (partyRooms && !BASE.party) BASE.party = partyRooms; render(applyAmendments(BASE, a)); }
  setTimeout(function () { go(null); }, 2500);
  try {
    fetch(CONFIG_URL + encodeURIComponent(BASE.slug), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.closed) closedScreen(); else { if (j && Array.isArray(j.party)) partyRooms = j.party; go(j && j.amendments); } }, function () { go(null); });
  } catch (e) { go(null); }

  function render(Q) {
  var WA = '447899290262';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function gbp(n) { n = Number(n); return '£' + (n % 1 ? n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toLocaleString('en-GB')); }
  function mins(m) { if (!m) return ''; if (m < 60) return m + ' mins'; var h = Math.floor(m / 60), r = m % 60; return h + ' hr' + (r ? ' ' + r : ''); }
  /* tourist tax payable locally at the hotel (CMA rules): shown next to every price when the supplier lists one.
     When the supplier lists none, nothing is shown and the standard small print covers it. */
  function taxAmt(x) { var d = Q.touristTax || {}; return x && x.tax != null && x.tax !== '' ? Number(x.tax) : (d.amount ? Number(d.amount) : null); }
  /* taxLabel (hotel or touristTax.label) names a local charge that is not a tourist tax, e.g. a US resort fee. Defaults to tourist tax. */
  function taxLabel(x) { var d = Q.touristTax || {}; return (x && x.taxLabel) || d.label || 'tourist tax'; }
  function taxText(x) {
    var d = Q.touristTax || {}, amt = taxAmt(x), note = x.taxNote || d.note;
    if (amt == null) return '';
    return 'Plus about ' + gbp(amt) + ' ' + taxLabel(x) + ', ' + (x.taxWhere || 'paid locally at the hotel') + (note ? ' (' + note + ')' : '') + '.';
  }
  function wa(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }
  function img(u, w) {
    if (/media\.jet2\.com/.test(u)) return u.split('?')[0] + '?wid=' + w + '&qlt=80&fmt=jpg';
    if (/images\.unsplash\.com/.test(u)) return u.split('?')[0] + '?w=' + w + '&q=78&auto=format&fit=crop';
    return u;
  }
  /* every GetYourGuide link always carries Jake's affiliate code */
  function gygLink(u) {
    try { var x = new URL(u); if (!/getyourguide\./.test(x.hostname)) return u; x.searchParams.set('partner_id', 'EFDILG1'); x.searchParams.set('utm_medium', 'online_publisher'); return x.toString(); } catch (e) { return u; }
  }
  function ordinal(n) { var r = n % 100; if (r >= 11 && r <= 13) return 'th'; return ['th', 'st', 'nd', 'rd'][n % 10] || 'th'; }
  /* Same rules as the calculator on travelagentjake.co.uk/my-booking.html:
     travel at least 18 weeks away, first payment more than 14 days away on the chosen day,
     weekends roll to the next working day, last payment before 6 weeks ahead of travel. */
  function ddPlan(balance, travelISO, prefDay) {
    var today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var travel = new Date(travelISO + 'T00:00:00');
    function add(d, n) { var r = new Date(d.getTime()); r.setDate(r.getDate() + n); return r; }
    function between(a, b) { return Math.round((b - a) / 86400000); }
    function clamp(y, m, day) { var yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12; return new Date(yy, mm, Math.min(day, new Date(yy, mm + 1, 0).getDate())); }
    function work(d) { var r = new Date(d.getTime()); while (r.getDay() === 0 || r.getDay() === 6) r = add(r, 1); return r; }
    if (travel < add(today, 18 * 7)) return { ok: false };
    var due = add(travel, -42), off = 0, base = clamp(today.getFullYear(), today.getMonth(), prefDay);
    while (between(today, base) <= 14) { off++; base = clamp(today.getFullYear(), today.getMonth() + off, prefDay); }
    var rows = [], i = 0, d = work(base);
    while (d < due) { rows.push(d); i++; d = work(clamp(base.getFullYear(), base.getMonth() + i, prefDay)); }
    if (!rows.length) return { ok: false };
    var each = Q.wholePounds ? Math.ceil(balance / rows.length) : Math.floor(balance / rows.length * 100) / 100;
    return { ok: true, n: rows.length, each: each, last: Math.round((balance - each * (rows.length - 1)) * 100) / 100, first: rows[0], end: rows[rows.length - 1], rows: rows, due: due };
  }
  /* balanceWeeks: optional per quote exception, weeks before travel the balance is due (default 14) */
  var BALW = Number(Q.balanceWeeks) > 0 ? Number(Q.balanceWeeks) : 14;
  /* step text tokens: {balanceDue} = about 14 weeks before travel, {monthlyPlan} = live summary from the calculator */
  function stepText(t) {
    var out = esc(t);
    if (Q.departDate) { var bd = new Date(Q.departDate + 'T00:00:00'); bd.setDate(bd.getDate() - BALW * 7); out = out.replace('{balanceDue}', '<b>' + dmy(bd) + '</b>'); }
    return out.replace('{monthlyPlan}', '<b id="planLine">monthly payments</b>');
  }
  function dmy(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function money(n) { if (Q.wholePounds) return gbp(Math.ceil(Math.round(Number(n) * 100) / 100)); return '\u00a3' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dots(r) { var s = ''; for (var i = 1; i <= 5; i++) s += '<i class="' + (r >= i ? '' : (r >= i - 0.5 ? 'h' : 'e')) + '"></i>'; return '<span class="dots" aria-hidden="true">' + s + '</span>'; }
  var who = Q.whatsappName || Q.customer;
  var party = Q.partyLabel || 'everyone';
  /* families: each card is its own family travelling together, with its own party size */
  var FAM = Q.families === true;
  function partyOf(x) { return (FAM && x && x.partyLabel) || party; }
  function peopleOf(x) { return Number((FAM && x && x.partyCount) || Q.partyCount || 0); }
  function pickName(x) { return FAM && x.optionLabel ? x.optionLabel : x.name; }
  var hotels = Q.hotels || [];
  function hotelName(id) { var f = hotels.filter(function (x) { return x.id === id; })[0]; return f ? f.name : ''; }
  var multi = hotels.length > 1;
  /* multi stop trip: every card is a stop on one holiday, so the price lives on Q.trip and is shared by them all */
  var TRIP = Q.trip || null;
  if (TRIP) {
    multi = false;
    var amended = hotels.filter(function (h) { return h.total != null; })[0];
    var tv = {}; Object.keys(TRIP).forEach(function (k) { tv[k] = TRIP[k]; });
    if (amended) { tv.total = amended.total; if (amended.pp != null) tv.pp = amended.pp; }
    TRIP = tv;
    hotels.forEach(function (h) { ['total', 'pp', 'depositAmt', 'deposit', 'tax', 'taxNote', 'taxLabel', 'taxWhere'].forEach(function (k) { if (TRIP[k] != null) h[k] = TRIP[k]; }); });
  }
  /* the two ways to pay the balance, always side by side so nobody thinks direct debit is the only way (a zero deposit is the exception, it needs the direct debit) */
  var PC = Q.payChoice !== false;
  function payDue(x) {
    var fixed = (x && x.balanceDue) || Q.balanceDue; if (fixed) return dmy(new Date(fixed + 'T00:00:00'));
    var d = new Date(dOf(x) + 'T00:00:00'); d.setDate(d.getDate() - BALW * 7); return 'around ' + dmy(d);
  }
  /* a zero deposit always needs the monthly direct debit, whether it is picked from the zeroDeposit choice or is the only deposit on the option */
  function ddReq(x) { return (zeroDep && zFits(x)) || (depOf(x) === 0 && /\u00a30 deposit/.test((x && x.deposit) || '')); }
  function payLine(x, each) { if (ddReq(x)) return '<a href="#calc" class="monthly">then about ' + money(each) + ' a month</a>'; return 'Balance by ' + payDue(x) + ', <a href="#calc" class="monthly">or spread it at about ' + money(each) + ' a month</a>'; }
  function bName(x) { return TRIP ? TRIP.name : x.name; }
  function travelRows(list) { return (list || []).map(function (t) { return '<div class="tgo"><span class="tgi" aria-hidden="true">' + esc(t[0]) + '</span><div><b>' + esc(t[1]) + '</b><span>' + esc(t[2]) + '</span></div></div>'; }).join(''); }
  var anySlides = hotels.some(function (h) { return h.slides; });

  function custom(after) {
    return (Q.sections || []).filter(function (s) { return (s.after || 'hotels') === after; }).map(function (s, i) {
      return '<section id="' + esc(s.id || ('extra-' + after + i)) + '"' + (s.alt ? ' class="alt"' : '') + (s.hotels && s.hotels.length ? ' data-hotels="' + esc(s.hotels.join(' ')) + '"' : '') + '><div class="wrap"><h2 class="h2">' + esc(s.title) + '</h2>'
        + (s.intro ? '<p class="intro">' + esc(s.intro) + '</p>' : '') + '<div class="custom">' + (s.html || '') + '</div></div></section>';
    }).join('');
  }

  /* older quotes: build each option's package from the separate flights, included and transfer details, so every quote uses the same layout */
  (function legacyPackages() {
    var F = Q.flights && Q.flights.legs && Q.flights.legs.length ? Q.flights : null; if (!F) return;
    var grouped = F.legs.some(function (l) { return l.group; });
    var inc = Q.included || [], trs = inc.filter(function (i) { return /transfer/i.test(i); }), rest = inc.filter(function (i) { return !/transfer/i.test(i); });
    function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
    function pd(s) { var m = String(s || '').match(/(\d{1,2}) ([A-Za-z]+) (\d{4})/); return m ? new Date(m[2] + ' ' + m[1] + ', ' + m[3] + ' 12:00:00') : null; }
    hotels.forEach(function (h) {
      if (h.package) return;
      var legs = F.legs;
      if (grouped) {
        var hn = norm(h.name);
        legs = F.legs.filter(function (l) { var g = norm(l.group); return l.group && (g.indexOf(hn) >= 0 || hn.indexOf(g) >= 0); });
        if (!legs.length) return;
      }
      var o = legs[0], b = legs[legs.length - 1], d1 = pd(o.date), d2 = pd(b.date);
      var n = d1 && d2 ? Math.round((d2 - d1) / 86400000) : 0;
      var cm = (o.carrier || '') || ((String(o.group || '').match(/with ([A-Za-z0-9. ]+)$/) || [])[1] || '');
      var sd = d1 ? d1.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : String(o.date || '');
      h.package = {
        auto: true,
        dates: String(o.date || '') + ' to ' + String(b.date || '') + (n ? ', ' + n + ' nights' : ''),
        short: sd + (cm ? ', ' + cm : ''),
        flights: { legs: legs.map(function (l) { var c = {}; for (var k in l) if (k !== 'group') c[k] = l[k]; return c; }) },
        transfer: trs[0] || (h.transfer ? 'Transfer about ' + h.transfer + ' minutes' : ''),
        included: rest,
        note: F.intro || ''
      };
    });
  })();
  var pkgAll = hotels.length > 0 && hotels.every(function (h) { return h.package && (h.package.hotelOnly || (h.package.flights && h.package.flights.legs && h.package.flights.legs.length)); });
  /* package.hotelOnly: hotel (and tickets) with no travel, still shown in the swipe layout */
  var hotelOnlyAll = pkgAll && hotels.every(function (h) { return h.package.hotelOnly; });
  if (pkgAll) document.body.classList.add('pkgq');
  var nav = [];
  if (multi) nav.push(['compare', 'Compare']);
  if (hotels.length) nav.push(['hotels', Q.hotelsTitle || (multi ? 'The hotels' : 'Your hotel')]);
  (Q.sections || []).forEach(function (s, i) { if (s.nav) nav.push([s.id || ('extra-' + (s.after || 'hotels') + i), s.nav]); });
  if (pkgAll) { if ((Q.included && Q.included.length) || (Q.rooms && Q.rooms.length)) nav.push(['trip', 'Included']); } else if (Q.flights) nav.push(['trip', 'Flights and rooms']);
  var wxPlaces = wxList();
  if (wxPlaces.length) nav.push(['weather', 'Weather']);
  var dates = (Q.dates || []).filter(function (d) { return d && d.label && !d.hidden && d.total != null && d.total !== '' && !isNaN(Number(d.total)); });
  /* the quoted dates always show the hotel price, so amending the hotel price keeps them in step */
  dates = dates.map(function (d) {
    if (!d.current) return d;
    var hh = d.hotel ? hotels.filter(function (x) { return x.id === d.hotel; })[0] : (hotels.length === 1 ? hotels[0] : null);
    if (!hh) return d;
    var o = {}; for (var k in d) o[k] = d[k]; o.total = hh.total; o.pp = hh.pp; return o;
  });
  dates = dates.filter(function (d) { return !d.hotel || hotels.some(function (x) { return x.id === d.hotel; }); });
  var dateHotels = []; dates.forEach(function (d) { if (d.hotel && dateHotels.indexOf(d.hotel) < 0) dateHotels.push(d.hotel); });
  if (dates.length > 1) nav.push(['dates', 'Other dates']);
  if (Q.areas && Q.areas.length) nav.push(['todo', 'Things to do']);
  function hasPrice(e) { return (e.price !== '' && e.price != null && !isNaN(Number(e.price))) || (e.prices && Object.keys(e.prices).some(function (k) { return e.prices[k] != null && !isNaN(Number(e.prices[k])); })); }
  var hotelIds = hotels.map(function (x) { return x.id; });
  var extras = (Q.extras || []).filter(function (e) {
    if (!e || !e.title || !hasPrice(e)) return false;
    if (e.prices) return hotelIds.some(function (id) { return e.prices[id] != null; });
    return true;
  });
  if (extras.length) nav.push(['extras', 'Extras']);
  nav.push(['next', 'Prices and booking']);
  nav.push(['feedback', hotels.length ? 'Book or ask' : 'Send feedback']);

  /* paid in full at booking when travel is within 14 weeks, or when Jake marks the quote fullPayment */
  /* hideCols: ['transfer'] leaves the Transfer column off the comparison table when it cannot be filled for every option */
  var hideTransfer = (Q.hideCols || []).indexOf('transfer') >= 0;
  /* hideCols: ['rating'] leaves the Tripadvisor column and the Top rated sort off, e.g. for cruise packages */
  var hideRating = (Q.hideCols || []).indexOf('rating') >= 0;
  var fullOnly = Q.fullPayment === true || !!(Q.departDate && (Date.parse(Q.departDate) - Date.now()) < BALW * 7 * 86400000);
  /* inside the full payment window: the deposit wording on the card, price page and steps switches to paid in full, so nothing contradicts the booking form */
  var payFull = Q.fullPayment === true || (fullOnly && Q.keepPaymentTerms !== true), autoFull = payFull && Q.fullPayment !== true;
  if (autoFull) {
    var depWords = /deposit|\bbalance\b|locks? everything in/i;
    hotels.forEach(function (x) { if (!/paid in full/i.test(x.deposit || '')) x.deposit = 'Paid in full when you book'; });
    if (Q.priceIntro && !/paid in full/i.test(Q.priceIntro)) Q.priceIntro = Q.priceIntro.replace(/([.!?])\s+/g, '$1\n').split('\n').filter(function (s) { return !depWords.test(s); }).concat('It is paid in full when you book.').join(' ');
    var swapped = false;
    Q.steps = (Q.steps || []).reduce(function (a, s) {
      if (!depWords.test(s[0] + ' ' + s[1])) a.push(s);
      else if (!swapped) { swapped = true; a.push(['Pay to book it', 'As your travel date is close, this holiday is paid in full when you book. There are no booking fees from me.']); }
      return a;
    }, []);
  }
  /* monthly direct debit only offered when travel is at least 22 weeks away (grace time for customers to decide) */
  var ddOK = !fullOnly && Q.noDirectDebit !== true && !!(Q.departDate && (Date.parse(Q.departDate + 'T00:00:00') - Date.now()) >= 22 * 7 * 86400000);
  /* zeroDeposit: { until: 'YYYY-MM-DD' } offers the whole group a choice of no deposit with a monthly direct debit, or paying the deposit. Switches itself off after the until date.
     Optional hotels: ['id'] limits it to those options, when only some of them can be booked with no deposit. */
  var zeroOK = !!(Q.zeroDeposit && ddOK && Q.zeroDeposit.until && Date.now() <= Date.parse(Q.zeroDeposit.until + 'T23:59:59'));
  var zeroDep = zeroOK;
  function zFits(x) { return zeroOK && !(x && Array.isArray(Q.zeroDeposit.hotels) && Q.zeroDeposit.hotels.indexOf(x.id) < 0); }
  function zShow(p, x) { var b = document.querySelector('.zdbox[data-zp="' + p + '"]'); if (b) b.hidden = !zFits(x); }
  function zdBox(p) {
    if (!zeroOK) return '';
    var u = new Date(Q.zeroDeposit.until + 'T12:00:00');
    return '<div class="zdbox" data-zp="' + p + '"><h4>How would the group like to secure it?</h4><div class="bkopts">'
      + '<label class="fbopt"><input type="radio" name="zd' + p + '" data-zd value="zero"' + (zeroDep ? ' checked' : '') + '><span>&pound;0 deposit with a monthly direct debit</span></label>'
      + '<label class="fbopt"><input type="radio" name="zd' + p + '" data-zd value="dep"' + (zeroDep ? '' : ' checked') + '><span>Pay the deposit' + (Q.depositTotal ? ' of ' + gbp(Q.depositTotal) : '') + '</span></label></div>'
      + '<p class="small" style="margin:8px 0 0">' + esc(Q.zeroDeposit.note || ('Whichever you choose applies to the whole group, so everyone either pays no deposit or everyone pays the deposit. The \u00a30 deposit is available when you book by ' + dmy(u) + '.')) + '</p></div>';
  }
  function wxMonthName() { var m = Q.departDate ? new Date(Q.departDate + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }) : ''; return m; }
  function wxList() {
    if (!Q.departDate || Q.noWeather) return [];
    var seen = {}, out = [];
    var multiMonth = hotels.some(function (y) { return (y.wxDate || y.departDate) && (y.wxDate || y.departDate).slice(0, 7) !== String(Q.departDate).slice(0, 7); });
    hotels.forEach(function (x) {
      /* optional hotels[].wxPlace / wxCountry: what the weather lookup searches for, when the area name finds the wrong place */
      var wp = function (y) { return ((y.wxPlace || y.area || '') + '|' + (y.wxCountry || y.country || '')).toLowerCase(); };
      var area = (x.area || '').trim(), place = (x.wxPlace || area).trim(), country = (x.wxCountry || x.country || '').trim(); if (!place && !country) return;
      /* options travelling in different months (hotels[].departDate) get a weather card per month */
      var mo = function (y) { return Number(((y.wxDate || y.departDate || Q.departDate) + '').slice(5, 7)); };
      var key = (place + '|' + country).toLowerCase() + (multiMonth ? '|' + mo(x) : ''); if (seen[key]) return; seen[key] = 1;
      var lc = (x.country || country).trim();
      out.push({ key: key, place: place, country: country, month: mo(x), label: area ? area.replace(/^nr\s+/i, '') + (lc ? ', ' + lc : '') : (lc || place), hotels: hotels.filter(function (y) { return wp(y) + (multiMonth ? '|' + mo(y) : '') === key; }).map(function (y) { return y.name; }) });
    });
    return out.slice(0, 8);
  }
  var h = '';
  h += '<div class="hero' + (Q.heroImg ? '' : ' nohero') + '">' + (Q.heroImg ? '<img class="hero-img" src="' + esc(img(Q.heroImg, 2000)) + '" alt="' + esc(Q.heroAlt) + '"' + (Q.heroPos ? ' style="object-position:' + esc(Q.heroPos) + '"' : '') + '>' : '') + '<div class="hero-logo"><img src="https://travelagentjake.co.uk/images/logo.png" alt="Travel Agent Jake"></div><div class="wrap"><div class="hero-card">'
    + '<span class="tag">' + esc(Q.tag || 'YOUR PERSONAL QUOTE') + '</span><h1>' + esc(Q.title) + '</h1><div class="sub">' + esc(Q.subtitle) + '</div>'
    + '<p class="lead">' + esc(Q.intro) + '</p><div class="facts">'
    + (Q.facts || []).map(function (f) { return '<div class="fact"><small>' + esc(f[0]) + '</small><b>' + esc(f[1]) + '</b></div>'; }).join('')
    + '</div>'
    /* Jake's sign off sits in the blue hero, under the summary boxes, so nobody misses it */
    + '<div class="note top"><h2>A personal note from Jake</h2><p>As an Independent Self Employed Travel Agent I really appreciate you giving me the opportunity to provide you with this quote. If you have any questions then please feel free to ask. We can of course tweak this where needed to make it suitable for you.</p>'
    + '<p>If you have seen something else then please do send it my way before going ahead and booking because as a self employed travel agent I work on commission only so booking with me helps support my small business &amp; family.</p>'
    + '<p>I look forward to helping you get your holiday booked.</p><p style="margin:0">Kind regards</p><div class="sig">Jake</div></div>'
    + '</div></div></div>';
  if (Q.jakeNote) h += '<div class="wrap"><div class="jnote"><b>A note from Jake</b><p>' + esc(Q.jakeNote) + '</p></div></div>';
  h += '<nav class="snav" aria-label="Quote sections"><div class="wrap">' + nav.map(function (n) { return '<a href="#' + n[0] + '">' + esc(n[1]) + '</a>'; }).join('') + '</div></nav>';

  if (multi) {
    h += '<section id="compare"><div class="wrap"><h2 class="h2">' + (Q.compareTitle ? esc(Q.compareTitle) : 'Your ' + (hotels.length === 2 ? 'two' : hotels.length === 3 ? 'three' : hotels.length === 4 ? 'four' : hotels.length === 5 ? 'five' : hotels.length === 6 ? 'six' : hotels.length) + (hotels.some(function (a, i) { return hotels.some(function (b, j) { return j !== i && a.name === b.name; }); }) ? ' options' : ' hotels') + ' at a glance') + '</h2>'
      + (Q.compareIntro ? '<p class="intro">' + esc(Q.compareIntro) + '</p>' : '')
      + '<div class="ctrl"' + (FAM ? ' hidden style="display:none"' : '') + ' role="group" aria-label="Sort hotels"><span>Sort by</span>'
      + '<select id="sortSel" class="sortsel" aria-label="Sort hotels"><option value="match">Sort: Best match</option><option value="price">Sort: Lowest price</option>' + (hideRating ? '' : '<option value="rating">Sort: Top rated</option>') + (hideTransfer ? '' : '<option value="transfer">Sort: Shortest transfer</option>') + '</select>'
      + '<button class="chipbtn" type="button" data-sort="match" aria-pressed="true">Best match</button>'
      + '<button class="chipbtn" type="button" data-sort="price" aria-pressed="false">Lowest price</button>'
      + (hideRating ? '' : '<button class="chipbtn" type="button" data-sort="rating" aria-pressed="false">Top rated</button>')
      + (hideTransfer ? '' : '<button class="chipbtn" type="button" data-sort="transfer" aria-pressed="false">Shortest transfer</button>')
      + (anySlides ? '<button class="chipbtn" type="button" id="slidesOnly" aria-pressed="false">Slides only</button>' : '')
      + '</div><div class="tablebox"><table><thead><tr><th>' + esc(Q.colName || 'Hotel') + '</th><th>' + esc(Q.colArea || 'Resort') + '</th>' + (hideRating ? '' : '<th>Tripadvisor</th>') + (hideTransfer ? '' : '<th>Transfer</th>') + (anySlides ? '<th>Slides</th>' : '') + '<th class="n">Total for ' + esc(party.replace(/^all /, '')) + '</th><th class="n">Per person</th></tr></thead><tbody id="ctable"></tbody></table></div><div class="cmob" id="cmob"></div>' + (Q.touristTax && Q.touristTax.amount ? '<p class="taxnote">' + esc('Prices do not include tourist tax of about ' + gbp(Q.touristTax.amount) + ', paid locally at the hotel.') + '</p>' : '') + '</div></section>';
  }
  if (TRIP) {
    var tmp = Q.departDate ? ddPlan(Math.max(0, TRIP.total - depOf(hotels[0])), dOf(hotels[0]), 1) : { ok: false };
    h += '<section id="compare" class="tripg"><div class="wrap"><h2 class="h2">' + esc(TRIP.title || 'Your trip at a glance') + '</h2><p class="intro">Tap a stop to see the hotel, the area and things to do.</p><div class="tline">'
      + hotels.map(function (x) {
        return travelRows(x.arrive) + '<a class="tstop" href="#h-' + esc(x.id) + '"><img src="' + esc(img(x.imgs[0], 400)) + '" alt="' + esc(x.name) + '"><span class="tst"><em>' + esc(x.nights) + '</em><b>' + esc(x.place || x.area) + '</b><span>' + esc(x.name) + '</span><small>' + esc(x.dates) + '</small></span><i aria-hidden="true">&#8250;</i></a>' + travelRows(x.leave);
      }).join('') + '</div>'
      + '<div class="price"><div><small>TOTAL FOR ' + esc(party.toUpperCase()) + '</small><div class="big">' + gbp(TRIP.total) + '</div></div><div class="r">' + gbp(TRIP.pp) + ' per person<br>' + esc(TRIP.deposit || '') + (ddOK && tmp.ok ? '<br>' + (PC ? payLine(hotels[0], tmp.each) : '<a href="#calc" class="monthly">then about ' + money(tmp.each) + ' a month</a>') : '') + '</div>' + (taxText(hotels[0]) ? '<p class="tax">' + esc(taxText(hotels[0])) + '</p>' : '') + '</div>'
      + (TRIP.included && TRIP.included.length ? '<div class="tinc"><h3>Included in your price</h3><ul>' + TRIP.included.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul></div>' : '')
      + (TRIP.note ? '<div class="tinc"><h3>Good to know</h3><p>' + esc(TRIP.note) + '</p></div>' : '') + '</div></section>';
  }
  if (hotels.length) {
    h += '<section id="hotels" class="alt"><div class="wrap"><h2 class="h2">' + esc(Q.hotelsTitle || (multi ? 'The hotels' : 'Your hotel')) + '</h2>'
      + '<p class="intro">' + esc(Q.hotelsIntro || 'Swipe or tap the arrows to browse the photos, and tap any photo to see it full screen.') + '</p><div class="hotels" id="hotelList"></div></div></section>';
  }
  h += custom('hotels');

  if (pkgAll ? ((Q.included && Q.included.length) || (Q.rooms && Q.rooms.length)) : Q.flights) {
    var F = pkgAll ? {} : Q.flights;
    h += '<section id="trip"><div class="wrap"><h2 class="h2">' + (pkgAll ? 'What is included' : 'Flights and rooms') + '</h2>' + (F.intro ? '<p class="intro">' + esc(F.intro) + '</p>' : '') + '<div class="trip">';
    var lastGrp = null;
    (F.legs || []).forEach(function (l) {
      /* legs can be grouped by hotel when options fly to different airports: { group: "Eftalia Village and Eftalia Splash" } */
      if (l.group && l.group !== lastGrp) { h += '<h3 class="fgrp">' + esc(l.group) + '</h3>'; lastGrp = l.group; }
      h += '<div class="flight"><div class="top2"><span class="tg">' + esc(l.tag) + '</span><span class="ft">' + esc(l.date) + '</span></div>'
        + '<div class="rt"><div><div class="cd">' + esc(l.fromCode) + '</div><div class="tm">' + esc(l.dep) + '</div></div>'
        + '<svg width="80" height="20" viewBox="0 0 80 20" aria-hidden="true"><line x1="2" y1="10" x2="60" y2="10" stroke="#99ACFF" stroke-width="2" stroke-dasharray="4 4"></line><path d="M64 4l12 6-12 6 2-6z" fill="#FFD21F"></path></svg>'
        + '<div style="text-align:right"><div class="cd">' + esc(l.toCode) + '</div><div class="tm">' + esc(l.arr) + '</div></div></div>'
        + '<div class="ft">' + esc(l.from) + ' to ' + esc(l.to) + (l.dur ? ' &#183; ' + esc(l.dur) : '') + (l.carrier ? ' &#183; ' + esc(l.carrier) : '') + '</div>'
        /* each flight and the wait between them, so connections are clear */
        + (l.segments && l.segments.length ? '<ol class="segs">' + l.segments.map(function (g) {
            if (g.wait) return '<li class="wait"><b>' + esc(g.wait) + ' wait in ' + esc(g.at) + '</b></li>';
            return '<li><span class="fn">' + esc(g.flight || '') + '</span><span>' + esc(g.dep) + ' ' + esc(g.from) + '</span><span class="ar">&#8594;</span><span>' + esc(g.arr) + ' ' + esc(g.to) + '</span>' + (g.note ? '<em>' + esc(g.note) + '</em>' : '') + '</li>';
          }).join('') + '</ol>' : '')
        + '</div>';
    });
    if (Q.rooms && Q.rooms.length) h += '<div class="box"><h3>Your rooms</h3><ul>' + Q.rooms.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>';
    if (Q.included && Q.included.length) h += '<div class="box"><h3>Included for everyone</h3><ul>' + Q.included.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>';
    h += '</div></div></section>';
  }
  h += custom('trip');

  /* weather: what each hotel's area is usually like in the month they travel, from /api/quote-weather */
  if (wxPlaces.length) {
    h += '<section id="weather" class="alt"><div class="wrap"><h2 class="h2">The weather when you go</h2><p class="intro">' + esc(Q.weatherIntro || ((wxPlaces.some(function (w) { return w.month && w.month !== Number(String(Q.departDate).slice(5, 7)); }) ? 'What the weather is usually like for each set of dates' : 'What ' + wxMonthName() + ' is usually like') + (Object.keys(wxPlaces.reduce(function (o, w) { o[w.place + '|' + w.country] = 1; return o; }, {})).length > 1 ? ' in each area' : '') + ', based on the last three years of real weather data, with my tips on what to pack.')) + '</p>'
      + '<div class="wx" id="wxList">' + wxPlaces.map(function (w) { return '<div class="wxc" data-wx="' + esc(w.key) + '"><div class="wxh"><b>' + esc(w.label) + '</b><span>Checking the weather…</span></div></div>'; }).join('') + '</div></div></section>';
  }

  /* other dates: same holiday on different dates, with live prices Jake can amend */
  if (dates.length > 1) {
    var dcard = function (d, cur) {
      var diff = cur && !d.current ? Number(d.total) - Number(cur.total) : 0;
      return '<div class="dcard' + (d.current ? ' on' : '') + '" data-dh="' + esc(d.hotel || '') + '">' + (d.current ? '<span class="dtag">Your quote</span>' : '')
        + '<b class="dl">' + esc(d.label) + '</b>' + (d.note ? '<span class="dn">' + esc(d.note) + '</span>' : '')
        + '<span class="dp">' + gbp(d.total) + '</span><span class="dpp">' + (d.pp ? gbp(d.pp) + ' per person' : 'total for ' + esc(party)) + '</span>'
        + (diff ? '<span class="dd ' + (diff > 0 ? 'up' : 'down') + '">' + gbp(Math.abs(diff)) + (diff > 0 ? ' more' : ' less') + '</span>' : '')
        + (d.current ? '' : '<a class="btn btn-o dbtn" target="_blank" rel="noopener" href="' + wa('Hi Jake, it’s ' + who + '. Could you look at ' + d.label + (d.hotel ? ' at ' + hotelName(d.hotel) : '') + ' for our holiday? ') + '">Ask about these dates</a>') + '</div>';
    };
    var groups = dateHotels.length > 1 ? dateHotels : [null];
    h += '<section id="dates" class="alt"><div class="wrap"><h2 class="h2">Other dates</h2>' + (Q.datesIntro ? '<p class="intro">' + esc(Q.datesIntro) + '</p>' : '')
      + (groups.length > 1 ? '<div class="ctrl" role="group" aria-label="Choose a hotel">' + groups.map(function (g, i) { return '<button class="chipbtn" type="button" data-dg="' + esc(g) + '" aria-pressed="' + (i === 0) + '">' + esc(hotelName(g)) + '</button>'; }).join('') + '</div>' : '')
      + groups.map(function (g, i) {
        var list = dates.filter(function (d) { return !g || d.hotel === g; }), cur = list.filter(function (d) { return d.current; })[0];
        return '<div class="acar dcar" data-dgrp="' + esc(g || '') + '"' + (i ? ' hidden' : '') + '><button class="arr l" type="button" data-ddir="-1" aria-label="Previous">&#8249;</button><button class="arr r" type="button" data-ddir="1" aria-label="Next">&#8250;</button><div class="areas">'
          + list.map(function (d) { return dcard(d, cur); }).join('') + '</div></div>';
      }).join('') + '</div></section>';
  }

  if (Q.areas && Q.areas.length) {
    h += '<section id="todo" class="alt"><div class="wrap"><h2 class="h2">Things to do</h2>' + (Q.todoIntro ? '<p class="intro">' + esc(Q.todoIntro) + '</p>' : '');
    h += '<div class="acar"><button class="arr l" type="button" data-adir="-1" aria-label="Previous">&#8249;</button><button class="arr r" type="button" data-adir="1" aria-label="Next">&#8250;</button><div class="areas" id="areaTrack">' + Q.areas.map(function (a) {
      var inner = '<img loading="lazy" src="' + esc(img(a.img, 800)) + '" alt="' + esc(a.alt || a.title) + '"><div><b>' + esc(a.title) + '</b><p>' + esc(a.text) + '</p>' + (a.link ? '<span class="see">' + esc(a.linkLabel || 'See tours and prices') + '</span>' : '') + '</div>';
      /* areas[].hotels: optional list of hotel ids, so a card only shows on the options it belongs to */
      var hd = a.hotels && a.hotels.length ? ' data-hotels="' + esc(a.hotels.join(' ')) + '"' : '';
      return a.link ? '<a class="areacard"' + hd + ' href="' + esc(gygLink(a.link)) + '" target="_blank" rel="noopener sponsored">' + inner + '</a>' : '<div class="areacard"' + hd + '>' + inner + '</div>';
    }).join('') + '</div></div>';
    h += '</div></section>';
  }
  h += custom('todo');

  /* optional extras: parking, lounges, fast track, seats, upgrades, transfers. Ticked ones feed the full cost box */
  var SKEY = 'tajx-' + Q.slug, sel = {};
  try { sel = JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { sel = {}; }
  function fmt(n) { return Number(n) % 1 ? money(n) : gbp(n); }
  function xQty(e) { return Math.max(1, Math.min(Number((e.qty && e.qty.max) || 9), Number(sel[e.id]) || 1)); }
  function xTitle(e) { return e.title + (e.qty ? ' x ' + xQty(e) : ''); }
  function xUnits(e) { if (e.qty) return xQty(e); return e.units ? Number(e.units) : (/per person/i.test(e.unit || '') && Number(Q.partyCount) ? Number(Q.partyCount) : 1); }
  function xTotal(e, x) {
    if (e.prices) { x = x || curHotel(); var v = x && e.prices[x.id]; return v == null || isNaN(Number(v)) ? null : Number(v); }
    return e.price === '' || e.price == null || isNaN(Number(e.price)) ? null : Math.round(Number(e.price) * xUnits(e) * 100) / 100;
  }
  function fits(e, x) { if (!x) return true; if (e.prices) return e.prices[x.id] != null; return !e.hotels || !e.hotels.length || e.hotels.indexOf(x.id) >= 0; }
  function xFor(x) { return extras.filter(function (e) { return sel[e.id] && fits(e, x); }); }
  var hIdx = 0;  /* the hotel picked in the full cost box or the calculator, kept in step */
  function curHotel() { return hotels[hIdx] || hotels[0]; }
  function paidToday(x) { return xFor(x).reduce(function (a, e) { var t = xTotal(e, x); return a + (t != null && e.separate ? t : 0); }, 0); }
  function xPriceLine(e) {
    if (e.prices) {
      var x = curHotel(), v = x ? e.prices[x.id] : null;
      if (v == null) return 'Not available with ' + esc(x ? x.name : 'this hotel');
      return fmt(v) + (e.unit ? ' ' + esc(e.unit) : '') + (multi ? ' <span class="xwith">with ' + esc(x.name) + '</span>' : '');
    }
    var t = xTotal(e), u = xUnits(e);
    if (e.qty) return fmt(e.price) + (e.unit ? ' ' + esc(e.unit) : ' each') + (u > 1 ? ' &#183; ' + fmt(t) + ' for ' + u : '');
    return fmt(e.price) + (e.unit ? ' ' + esc(e.unit) : '') + (u > 1 ? ' &#183; ' + fmt(t) + ' for ' + esc(party) : '');
  }
  if (extras.length) {
    var cats = []; extras.forEach(function (e) { var c = e.cat || 'Extras'; if (cats.indexOf(c) < 0) cats.push(c); });
    h += '<section id="extras"><div class="wrap"><h2 class="h2">Add extras</h2><p class="intro">' + esc(Q.extrasIntro || 'Tick anything you would like and it is added to your full holiday cost further down, so you can see exactly what the whole holiday will cost.') + '</p>'
      + '<div class="acar xcar"><button class="arr l" type="button" data-xdir="-1" aria-label="Previous">&#8249;</button><button class="arr r" type="button" data-xdir="1" aria-label="Next">&#8250;</button><div class="areas" id="xTrack">'
      + extras.map(function (e) {
          var hs = (e.hotels || []).map(hotelName).filter(Boolean);
          return '<label class="xcard' + (e.roomTab ? ' xroom' : '') + '"><input type="checkbox" data-x="' + esc(e.id) + '"' + (sel[e.id] ? ' checked' : '') + '><span class="xbody"><span class="xcat">' + esc(e.cat || 'Extras') + '</span><b>' + esc(e.title) + '</b>'
            + (e.text ? '<span class="xt">' + esc(e.text) + '</span>' : '')
            + (hs.length && multi ? '<span class="xh">With ' + esc(hs.join(' or ')) + '</span>' : '')
            + '<span class="xp" data-xp="' + esc(e.id) + '">' + xPriceLine(e) + '</span>'
            + (e.qty ? '<span class="xq">How many ' + esc(e.qty.label || 'would you like') + '? <select data-xq="' + esc(e.id) + '" aria-label="How many">' + Array.apply(null, Array(Number(e.qty.max) || 4)).map(function (_, i) { return '<option value="' + (i + 1) + '"' + (xQty(e) === i + 1 ? ' selected' : '') + '>' + (i + 1) + '</option>'; }).join('') + '</select></span>' : '') + (e.separate ? '<span class="xh">Paid in full when you book</span>' : '<span class="xh">' + (fullOnly ? 'Added to your holiday cost' : 'Added to your holiday balance') + '</span>')
            + '</span></label>';
        }).join('') + '</div></div>'
      + '<div class="xsum" id="xSum"></div></div></section>';
  }

  h += '<section id="next"><div class="wrap"><h2 class="h2">Prices and booking</h2>' + (Q.priceIntro ? '<p class="intro">' + esc(Q.priceIntro) + '</p>' : '')
    + '<div class="pay">' + (Q.steps || []).filter(function (s) { return ddOK || String(s[1]).indexOf('{monthlyPlan}') < 0; }).map(function (s, i) { return '<div class="step"><div class="sn">' + (i + 1) + '</div><h3>' + esc(s[0]) + '</h3><p>' + stepText(s[1]) + '</p></div>'; }).join('') + '</div>'
    + '<p style="margin:22px 0 0;display:flex;gap:10px;flex-wrap:wrap"><a class="btn btn-y" href="#feedback" data-pick="book">I want to book</a><a class="btn btn-o" href="#feedback" data-pick="question">I have a question</a></p>'
    + (hotels.length ? '<div class="full" id="fullCost"></div>' : '')
    + (ddOK && hotels.length ? '<div class="calc" id="calc">' + zdBox('c') + (PC ? '<div id="pcTwo"><h3>Two ways to pay the balance</h3><p class="pcp">It costs the same either way, so pick whichever suits you.</p><div class="pcg"><div class="pcc"><h4>Pay it by the due date</h4><b id="pcBal"></b><p>Due by <span id="pcDue"></span>. Pay it all in one go, or pay bits off whenever you like before then.</p></div><div class="pcc"><h4>Spread it monthly</h4><b id="pcDD"></b><p>Set amounts by direct debit on a day you choose.</p></div></div><h3 class="pch">If you would like to spread it</h3></div><div id="pcZero" hidden><h3>Paying with a \u00a30 deposit</h3><p class="pcp">The \u00a30 deposit is only available with a monthly direct debit, so the balance is spread like this.' + (zeroOK ? ' If you would rather pay the balance another way, choose the deposit above.' : '') + '</p></div>' : '<h3>Your monthly payments</h3>') + '<p class="intro" style="margin:4px 0 16px">Pick a hotel and the day of the month that suits you, and see how the balance could be spread by direct debit.</p>'
      + '<div class="calcgrid">' + (multi ? '<div><label class="fbl" for="cHotel">' + (FAM ? 'Family' : 'Hotel') + '</label><select id="cHotel">' + hotels.map(function (x, i) { return '<option value="' + i + '">' + esc(pickName(x)) + ' (' + gbp(x.total) + ')</option>'; }).join('') + '</select></div>' : '')
      + '<div><label class="fbl" for="cDay">Payment day each month</label><select id="cDay">' + Array.apply(null, Array(28)).map(function (_, i) { var d = i + 1; return '<option value="' + d + '"' + (d === 1 ? ' selected' : '') + '>' + d + ordinal(d) + '</option>'; }).join('') + '</select></div></div>'
      + '<div id="cOut"></div></div>' : '')
    + (TRIP && TRIP.fees ? '<div class="tinc tfees"><h3>Local taxes and fees</h3><p><b>Estimates only, and subject to change.</b> ' + esc(TRIP.feesNote || '') + '</p>' + TRIP.fees.map(function (f) { return '<h4>' + esc(f[0]) + '</h4><ul>' + f[1].map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>'; }).join('') + '</div>' : '')
    + '<div class="fb" id="feedback"><h3>What would you like to do?</h3><p class="intro" style="margin:4px 0 14px">Pick one. Booking is done right here. Questions and changes go to me on WhatsApp with your message ready to send.</p>'
    + '<div class="fbopts" role="radiogroup" aria-label="What would you like to do?">'
    + (hotels.length ? [['book', 'We would like to book', 'Book']] : []).concat([['changes', 'We would like some changes', 'Changes'], ['question', 'I have a question', 'Question']]).map(function (o) { return '<label class="fbopt"><input type="radio" name="fbType" value="' + o[0] + '"><span class="fl">' + o[1] + '</span><span class="fs">' + o[2] + '</span></label>'; }).join('')
    + '</div>'
    + (hotels.length ? bookForm() : '')
    + '<div id="fbWrap" hidden>'
    + (hotels.length ? '<label class="fbl" for="fbHotel">' + (TRIP ? 'Which part is it about?' : FAM ? 'Which family is it about?' : multi ? 'Your favourite hotel' : 'Hotel') + '</label><select id="fbHotel"><option value="">' + (TRIP ? 'The whole trip' : FAM ? 'All of us' : multi ? 'Not decided yet' : esc(hotels[0].name)) + '</option>' + (TRIP ? hotels.map(function (x) { return '<option>' + esc((x.place || x.area) + ', ' + x.name) + '</option>'; }).join('') : multi ? hotels.map(function (x) { return '<option>' + esc(pickName(x)) + '</option>'; }).join('') : '') + '</select>' : '')
    + '<label class="fbl" for="fbMsg">Your message</label><textarea id="fbMsg" rows="4" placeholder="e.g. We love Tour Khalef, could we add sea view rooms?"></textarea>'
    + '<button class="btn btn-wa" type="button" id="fbSend" style="margin-top:14px">Send to Jake on WhatsApp</button></div></div>'

    + '<p class="small" style="margin-top:20px">' + esc(Q.smallprint || ('Prices were correct when this quote was prepared on ' + Q.prepared + ' and are subject to availability until booked. Your holiday is ATOL protected.')) + '</p>'
    /* standard tourist tax wording on every quote */
    + '<p class="small">' + esc('Tourist taxes are set by local governments and can change. Any tourist tax amounts shown are an estimate and are paid locally at the hotel. Destinations that do not currently charge a tourist tax may introduce one at any time, and if this happens I will let you know.') + '</p></div></section>';
  h += '<footer><div class="wrap"><p>Travel Agent Jake is part of Club Voyages, a Member of ABTA, membership number P8503 &amp; Y6784. Travel Agent Jake is part of Club Voyages Ltd, which is as an agent for Hays Tour Operating Ltd, ATOL 10531. All the flights and flight inclusive holidays on this website are financially protected by the ATOL scheme. Please see our <a href="https://travelagentjake.co.uk/booking-conditions.html">booking conditions</a> for more information.</p><p>&copy; ' + new Date().getFullYear() + ' Travel Agent Jake &#183; <a href="https://travelagentjake.co.uk">travelagentjake.co.uk</a></p></div></footer>';
  h += '<a class="btn btn-y float" id="fbFloat" href="#feedback">' + (hotels.length ? 'Book or ask Jake' : 'Send feedback to Jake') + '</a>';
  h += '<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="Photo viewer"><button class="x" type="button" id="lbX" aria-label="Close">&#215;</button><button class="arr l" type="button" id="lbP" aria-label="Previous photo">&#8249;</button><img id="lbImg" alt=""><button class="arr r" type="button" id="lbN" aria-label="Next photo">&#8250;</button><div class="cap" id="lbCap"></div></div>';
  var isJake = false; try { if (new URLSearchParams(location.search).has('jake')) localStorage.setItem('taj-jake', '1'); isJake = localStorage.getItem('taj-jake') === '1'; } catch (e) {}
  if (isJake) h = h.replace('id="fbFloat"', 'id="fbFloat" hidden');
  if (isJake) h += '<a class="btn btn-y amend" href="https://travelagentjake.co.uk/enquiries-admin.html#amend=' + encodeURIComponent(Q.slug) + '" target="_blank" rel="noopener">Amend this quote</a>';
  document.getElementById('app').innerHTML = h;
  var people = Number(Q.partyCount || 0);
  /* deposit for the party: a hotel's own depositAmt wins over the quote wide depositTotal (operators differ) */
  function depOf(x) { if (zeroDep && zFits(x)) return 0; return x && x.depositAmt != null ? Number(x.depositAmt) : Number(Q.depositTotal || 0); }
  /* a hotel can carry its own departDate when options travel on different dates */
  function dOf(x) { return (x && x.departDate) || Q.departDate; }
  function taxOf(x) { return taxAmt(x); }
  function inBooking(x) { return xFor(x).reduce(function (a, e) { var t = xTotal(e, x); return a + (t != null && !e.separate ? t : 0); }, 0); }
  function full() {
    var el = document.getElementById('fullCost'); if (!el || !hotels.length) return;
    var x = curHotel(), people = peopleOf(x), list = xFor(x), tax = taxOf(x), sum = x.total, pending = 0, deposit = depOf(x);
    var rows = '<tr><td>' + esc(bName(x)) + ', ' + esc(partyOf(x)) + '</td><td class="n">' + gbp(x.total) + '</td></tr>';
    list.forEach(function (e) { var t = xTotal(e, x); if (t == null) return; sum += t; rows += '<tr><td>' + esc(xTitle(e)) + '</td><td class="n">' + fmt(t) + '</td></tr>'; });
    if (tax != null) sum += tax;
    if (tax != null) rows += '<tr><td>' + esc(taxLabel(x).charAt(0).toUpperCase() + taxLabel(x).slice(1)) + ', ' + esc(x.taxWhere || 'paid locally at the hotel') + '</td><td class="n">about ' + gbp(tax) + '</td></tr>';
    var today = paidToday(x);
    el.innerHTML = '<h3>Your full holiday cost</h3>'
      + (multi ? '<label class="fbl" for="fHotel">' + (FAM ? 'Family' : 'Hotel') + '</label><select id="fHotel" class="fsel">' + hotels.map(function (h, i) { return '<option value="' + i + '"' + (i === hIdx ? ' selected' : '') + (pkgAll && typeof removed === 'object' && removed && removed[h.id] ? ' hidden disabled' : '') + '>' + esc(pickName(h)) + ' (' + gbp(h.total) + ')</option>'; }).join('') + '</select>' : '')
      + '<table><tbody>' + rows + '</tbody><tfoot><tr><td>Total</td><td class="n">' + fmt(Math.round(sum * 100) / 100) + '</td></tr>'
      + (people > 1 ? '<tr class="pp"><td>' + (x.free ? 'About per paying person (' + x.free + (Number(x.free) === 1 ? ' child goes' : ' children go') + ' free)' : 'About per person') + '</td><td class="n">' + (Q.wholePounds ? gbp(Math.ceil(sum / Math.max(1, people - Number(x.free || 0)))) : money(sum / Math.max(1, people - Number(x.free || 0)))) + '</td></tr>' : '') + '</tfoot></table>'
      + (deposit || today ? '<div class="today"><b>To pay today: ' + fmt(Math.round((payFull ? x.total + inBooking(x) + today : deposit + today) * 100) / 100) + '</b><span>' + (fullOnly ? 'This holiday is paid in full when you book' + (today ? ', including ' + fmt(Math.round(today * 100) / 100) + ' for your airport extras' : '') + '.' : (deposit ? gbp(deposit) + ' deposit' : '') + (today ? (deposit ? ' plus ' : '') + fmt(Math.round(today * 100) / 100) + ' for your airport extras, which are paid in full when you book' : '') + '. ' + (Q.departDate ? (ddOK && PC ? 'You can then pay the balance by ' + payDue(x) + ' or spread it monthly, whichever suits you.' : ddOK ? 'The rest of the holiday is the balance, spread in the calculator below.' : 'The rest of the holiday is the balance, paid before you travel.') : '')) + '</span></div>' : '')
      + (extras.some(function (e) { return fits(e, x); }) ? '<p class="small" style="margin:10px 0 0">' + (list.length ? 'Change your extras in <a href="#extras">Add extras</a>.' : 'Nothing extra added yet. Have a look at <a href="#extras">the extras for this hotel</a>.') + (multi ? '' : '') + '</p>' : '');
    var xs = document.getElementById('xSum');
    /* only show extras that go with the hotel picked */
    Array.prototype.forEach.call(document.querySelectorAll('[data-x]'), function (c) { var e = extras.filter(function (z) { return z.id === c.dataset.x; })[0], card = c.closest('.xcard'); if (e && card) card.hidden = !fits(e, x); });
    /* no extras for the hotel picked: hide the whole section and its menu link */
    var anyFit = extras.some(function (e) { return fits(e, x); });
    var xs0 = document.getElementById('extras'); if (xs0) xs0.hidden = !anyFit;
    var xnav = document.querySelector('.snav a[href="#extras"]'); if (xnav) xnav.hidden = !anyFit;
    Array.prototype.forEach.call(document.querySelectorAll('[data-xp]'), function (el) { var e = extras.filter(function (z) { return z.id === el.dataset.xp; })[0]; if (e && e.prices) el.innerHTML = xPriceLine(e); });
    if (xs) { var all = xFor(x), tot = all.reduce(function (a, e) { var t = xTotal(e, x); return a + (t || 0); }, 0); xs.innerHTML = all.length ? '<b>' + all.length + ' extra' + (all.length > 1 ? 's' : '') + ' added' + (tot ? ', ' + fmt(Math.round(tot * 100) / 100) : '') + '</b><a class="btn btn-y" href="#fullCost">See your full holiday cost</a>' : ''; }
  }
  function calc() {
    full();
    try { document.dispatchEvent(new CustomEvent('taj-calc')); } catch (e) {}
    var out = document.getElementById('cOut'); if (!out || !Q.departDate) return;
    var x = curHotel(), people = peopleOf(x), extra = inBooking(x), deposit = depOf(x);
    zShow('c', x);
    var day = Number(document.getElementById('cDay').value), bal = Math.max(0, x.total + extra - deposit);
    var p = ddPlan(bal, dOf(x), day);
    if (!p.ok) { out.innerHTML = '<p class="intro">Your holiday is too close for monthly payments, but I can send you a secure payment link instead.</p>'; return; }
    var pl = document.getElementById('planLine'); if (pl) pl.textContent = (multi ? 'for ' + pickName(x) + ', ' : '') + p.n + ' monthly payments of ' + money(p.each) + ' with the final payment on ' + dmy(p.end);
    var pcb = document.getElementById('pcBal'), pcz = ddReq(x);
    if (pcb) { pcb.textContent = money(bal); document.getElementById('pcDD').textContent = 'about ' + money(p.each) + ' a month'; document.getElementById('pcDue').textContent = payDue(x); document.getElementById('pcTwo').hidden = pcz; document.getElementById('pcZero').hidden = !pcz; }
    out.innerHTML = '<div class="tiles">'
      + '<div class="tile"><small>Paid today</small><b>' + fmt(Math.round((deposit + paidToday(x)) * 100) / 100) + '</b>' + (paidToday(x) ? '<span>' + gbp(deposit) + ' deposit plus ' + fmt(Math.round(paidToday(x) * 100) / 100) + ' airport extras</span>' : '') + '</div>'
      + '<div class="tile hi"><small>Then each month</small><b>' + money(p.each) + '</b>' + (people > 1 ? '<span>about ' + money(p.each / people) + ' per person</span>' : '') + '</div>'
      + '<div class="tile"><small>Number of payments</small><b>' + p.n + '</b><span>' + dmy(p.first) + ' to ' + dmy(p.end) + '</span></div></div>'
      + '<details class="sched"><summary>See every payment date</summary><table><tbody>'
      + p.rows.map(function (d, i) { return '<tr><td>Payment ' + (i + 1) + '</td><td>' + dmy(d) + '</td><td class="n">' + money(i === p.n - 1 ? p.last : p.each) + '</td></tr>'; }).join('')
      + '</tbody></table></details>'
      + '<p class="small" style="margin:12px 0 0">Based on ' + esc(bName(x)) + ' at ' + gbp(x.total) + ' for ' + esc(partyOf(x)) + (extra ? ' plus ' + fmt(Math.round(extra * 100) / 100) + ' of extras added to the booking' : '') + (deposit ? ', with a ' + gbp(deposit) + ' deposit' : ', with no deposit') + ' and the balance cleared 6 weeks before you fly. This is an estimate to help you budget, and I confirm the exact plan when you book. Payments falling on a weekend move to the next working day.</p>';
  }
  /* carousel arrows: things to do, extras and other dates */
  Array.prototype.forEach.call(document.querySelectorAll('[data-adir],[data-xdir],[data-ddir]'), function (b) {
    b.addEventListener('click', function () {
      var dir = Number(b.dataset.adir || b.dataset.xdir || b.dataset.ddir) || 1;
      var t = b.parentElement.querySelector('.areas'), c = t && t.firstElementChild;
      if (t) t.scrollBy({ left: dir * ((c ? c.offsetWidth : 280) + 14), behavior: 'smooth' });
    });
  });
  /* other dates: open with the quoted dates in view */
  function dFocus() { Array.prototype.forEach.call(document.querySelectorAll('.dcar:not([hidden]) .areas'), function (t) { var on = t.querySelector('.dcard.on'); if (on && on.previousElementSibling) t.scrollLeft = on.previousElementSibling.offsetLeft - t.firstElementChild.offsetLeft; }); }
  dFocus();
  Array.prototype.forEach.call(document.querySelectorAll('[data-dg]'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('[data-dg]'), function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      Array.prototype.forEach.call(document.querySelectorAll('[data-dgrp]'), function (g) { g.hidden = g.dataset.dgrp !== b.dataset.dg; });
      dFocus();
    });
  });
  var cH = document.getElementById('cHotel');
  if (cH) cH.addEventListener('change', function () { hIdx = Number(cH.value) || 0; calc(); });
  var cD = document.getElementById('cDay'); if (cD) cD.addEventListener('change', calc);
  var fc = document.getElementById('fullCost');
  if (fc) fc.addEventListener('change', function (ev) { if (ev.target.id !== 'fHotel') return; hIdx = Number(ev.target.value) || 0; if (cH) cH.value = hIdx; calc(); });
  document.addEventListener('change', function (ev) {
    var t = ev.target; if (!t || !t.hasAttribute || !t.hasAttribute('data-zd')) return;
    zeroDep = t.value === 'zero';
    Array.prototype.forEach.call(document.querySelectorAll('[data-zd]'), function (o) { o.checked = (o.value === 'zero') === zeroDep; });
    if (zeroDep) { var dr = document.querySelector('input[name="payNow"][value="deposit"]'); if (dr) dr.checked = true; }
    calc();
  });
  calc();
  Array.prototype.forEach.call(document.querySelectorAll('[data-x]'), function (c) {
    c.addEventListener('change', function () {
      var me = extras.filter(function (z) { return z.id === c.dataset.x; })[0];
      if (c.checked && me && me.group) extras.forEach(function (z) { if (z.group === me.group && z.id !== me.id) { delete sel[z.id]; var o = document.querySelector('[data-x="' + z.id + '"]'); if (o) o.checked = false; } });
      if (c.checked) { var qs = document.querySelector('[data-xq="' + c.dataset.x + '"]'); sel[c.dataset.x] = me && me.qty && qs ? Number(qs.value) || 1 : 1; } else delete sel[c.dataset.x]; try { localStorage.setItem(SKEY, JSON.stringify(sel)); } catch (e) {} calc(); });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-xq]'), function (q) {
    q.addEventListener('change', function () {
      var id = q.getAttribute('data-xq'), c = document.querySelector('[data-x="' + id + '"]'), e = extras.filter(function (z) { return z.id === id; })[0];
      sel[id] = Number(q.value) || 1; if (c) c.checked = true;
      Array.prototype.forEach.call(document.querySelectorAll('[data-xp="' + id + '"]'), function (el) { if (e) el.innerHTML = xPriceLine(e); });
      try { localStorage.setItem(SKEY, JSON.stringify(sel)); } catch (er) {} calc();
    });
  });

  /* booking form: passengers, contact, how they want to pay, optional direct debit, T&Cs. Posts to /api/quote-book which emails Jake. */
  /* shared by the form and its Add a passenger button */
  function titleSel() { var TITLES = ['Mr', 'Mrs', 'Miss', 'Ms', 'Mx', 'Dr', 'Master']; return '<label>Title<select name="title" autocomplete="honorific-prefix" required><option value="">Select</option>' + TITLES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label>'; }
  function bookForm() {
    var n = Math.max(1, FAM && hotels[hIdx] ? peopleOf(hotels[hIdx]) : Number(Q.partyCount || 1));
    function paxRow(i) {
      return '<div class="paxrow"><div class="paxn"><span class="paxroom"></span>Passenger ' + (i + 1) + (i === 0 ? ' (lead passenger)' : '') + '</div><div class="paxg">'
        + titleSel()
        + '<label>First name<input type="text" name="first" autocomplete="given-name" required></label>'
        + '<label>Middle name (if any)<input type="text" name="middle" autocomplete="additional-name"></label>'
        + '<label>Surname<input type="text" name="last" autocomplete="family-name" required></label>'
        + '<label>Date of birth<input type="date" name="dob" required max="' + new Date().toISOString().slice(0, 10) + '"></label></div></div>';
    }
    var rows = ''; for (var i = 0; i < n; i++) rows += paxRow(i);
    return '<div class="book" id="book" hidden><h3>Book this holiday</h3>'
      + '<div class="bknote"><p><b>No payment is taken on this page.</b> Fill this in and it comes straight to me, then I text you a secure payment link for ' + (fullOnly ? 'the full amount' : 'the amount you choose') + '.</p><p><b>Your holiday is not confirmed</b> until your payment has been received and I have booked everything with the tour operator. I then send your confirmation, receipt and ATOL certificate.</p></div>'
      + '<form id="bookForm" novalidate>'
      + '<h4>' + esc(Q.pickTitle || 'Which hotel') + '</h4>'
      + (multi ? '<select id="bkHotel" class="fsel">' + hotels.map(function (h, i) { return '<option value="' + i + '"' + (i === hIdx ? ' selected' : '') + '>' + esc(pickName(h)) + ' (' + gbp(h.total) + ')</option>'; }).join('') + '</select>' : '<p class="bkh"><b>' + esc(bName(hotels[0])) + '</b>, ' + gbp(hotels[0].total) + '</p>')
      + '<div id="bkSum" class="bksum"></div>'
      + (extras.length ? '<div id="bkXtras" class="bkx" hidden></div>' : '')
      + '<h4>Who is travelling</h4><p class="small bkpp" style="margin:-2px 0 8px"><b>Names must be as they appear on your passport.</b></p><div id="bkPax">' + rows + '</div>'
      + '<p><button class="btn btn-o" type="button" id="bkAdd">Add another passenger</button></p>'
      + '<h4>Your contact details</h4><div class="paxg">'
      + '<label class="wide">Home address<textarea name="address" rows="3" autocomplete="street-address" required placeholder="House number, street, town"></textarea></label>'
      + '<label>Postcode<input type="text" name="postcode" autocomplete="postal-code" required></label>'
      + '<label>Mobile number<input type="tel" name="mobile" autocomplete="tel" required></label>'
      + '<label class="wide">Email address<input type="email" name="email" autocomplete="email" required></label></div>'
      + zdBox('b') + '<div id="bkPayNowWrap"><h4>How much would you like to pay today?</h4>' + (fullOnly
        ? '<p class="bkfull" id="bkFullNote">' + (Q.fullPayment === true ? 'This holiday is paid in full at the time of booking.' : 'As you travel within ' + BALW + ' weeks, this holiday is paid in full at the time of booking.') + '</p><input type="hidden" name="payNow" value="full" checked>'
        : '<div class="bkopts" id="bkPayNow"><label class="fbopt"><input type="radio" name="payNow" value="deposit" checked><span>Just the deposit</span></label>'
        + '<label class="fbopt"><input type="radio" name="payNow" value="full"><span>The full amount</span></label>'
        + '<label class="fbopt"><input type="radio" name="payNow" value="other"><span>Another amount</span></label></div>'
        + '<div id="bkOther" hidden style="margin-top:10px"><label>Enter the amount (&pound;)<input type="number" id="bkOtherAmt" inputmode="decimal" min="0" step="0.01" placeholder="e.g. 1000" autocomplete="off"></label><p class="small" id="bkOtherNote" style="margin:6px 0 0"></p></div>')
      + '</div><div id="bkHowWrap"><h4 style="margin-top:18px">How would you like to pay?</h4><div class="bkopts"><label class="fbopt"><input type="radio" name="payHow" value="bank" checked><span>Bank transfer</span></label>'
      + '<label class="fbopt"><input type="radio" name="payHow" value="debit"><span>Debit card</span></label>'
      + '<label class="fbopt"><input type="radio" name="payHow" value="credit"><span>Credit card</span></label></div>'
      + '<p class="small" style="margin:8px 0 0">Either way I text you a secure payment link, so nothing is paid on this page.</p></div>'
      + (fullOnly ? '' : '<div id="bkDD"><h4>The rest of the balance</h4>'
      + '<div class="bkopts"><label class="fbopt"><input type="checkbox" id="bkWantDD"' + (ddOK && !PC ? ' checked' : '') + '><span>' + (PC ? 'Spread it with a monthly direct debit' : 'Set up a monthly direct debit') + '</span></label><label class="fbopt"><input type="checkbox" id="bkPayGo"><span id="bkPayGoL">' + (PC ? 'Pay it by the due date, ' + payDue(hotels[0]) : 'I will pay as I go') + '</span></label></div>'
      + '<div id="bkDDFields" class="paxg" style="margin-top:12px">'
      + '<label>Day of the month it comes out<select name="ddDay">' + Array.apply(null, Array(28)).map(function (_, i) { var d = i + 1; return '<option value="' + d + '">' + d + ordinal(d) + '</option>'; }).join('') + '</select></label>'
      + '<label>Name of the account holder<input type="text" name="ddName" autocomplete="off"></label>'
      + '<label>Sort code<input type="text" name="ddSort" inputmode="numeric" placeholder="00-00-00" autocomplete="off"></label>'
      + '<label>Account number<input type="text" name="ddAcc" inputmode="numeric" placeholder="8 digits" autocomplete="off"></label></div>'
      + (PC && ddOK ? '<p class="small" id="bkZdNote" hidden>The \u00a30 deposit is only available with a monthly direct debit.' + (zeroOK ? ' To pay the balance another way, choose the deposit instead.' : '') + '</p>' : '')
      + '<p class="small" id="bkDDPlan" style="margin:6px 0 0"></p><p class="small" id="bkDDNote" hidden>' + (PC && ddOK ? 'You can pay it all in one go, or pay bits off whenever you like before then.' : 'The balance will be due by approximately ' + BALW + ' weeks before you travel.') + '</p></div>')
      + '<label class="bkagree"><input type="checkbox" id="bkAgree" required><span>I have read and agree to the <a href="https://travelagentjake.co.uk/booking-conditions.html" target="_blank" rel="noopener">booking conditions</a> on travelagentjake.co.uk, and I confirm the details above are correct.</span></label>'
      + '<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">'
      + '<p id="bkErr" class="bkerr" hidden></p>'
      + '<p class="small bkreminder">Sending this form does not take any payment and does not confirm your holiday.</p>'
      + '<button class="btn btn-y" type="submit" id="bkSend" style="margin-top:6px">Send my booking details to Jake</button>'
      + '<p class="small" style="margin:12px 0 0">Your details are sent securely to Jake only and are used just to make this booking. Questions or changes to the quote? Those are easiest on <a href="' + wa('Hi Jake, it’s ' + who + '. Before I book, ') + '" target="_blank" rel="noopener">WhatsApp</a>.</p>'
      + '</form><div id="bkDone" class="bkdone" hidden></div></div>';
  }
  function bookWire() {
    var f = document.getElementById('bookForm'); if (!f) return;
    var hs = document.getElementById('bkHotel');
    function bkHotel() { return hs ? hotels[Number(hs.value)] || hotels[0] : hotels[0]; }
    function sum() {
      syncFamily(); syncRooms();
      var zd = PC && ddOK ? ddReq(bkHotel()) : zeroDep && zFits(bkHotel()); zShow('b', bkHotel());
      var x = bkHotel(), list = xFor(x), ex = list.reduce(function (a, e) { var t = xTotal(e, x); return a + (t || 0); }, 0);
      var total = x.total + ex, today = paidToday(x), deposit = depOf(x), dep = deposit + today;
      var pn = (document.querySelector('input[name="payNow"]:checked') || {}).value, full = fullOnly || pn === 'full', other = !full && pn === 'other';
      var oBox = document.getElementById('bkOther'); if (oBox) oBox.hidden = !other;
      var oa = other ? Math.round(parseFloat((document.getElementById('bkOtherAmt') || {}).value) * 100) / 100 : 0, oOk = other && oa >= dep && oa < total;
      var oNote = document.getElementById('bkOtherNote'); if (oNote) oNote.textContent = other ? (oOk || !document.getElementById('bkOtherAmt').value ? 'The minimum is ' + fmt(Math.round(dep * 100) / 100) + ' (your deposit). The rest becomes your balance.' : 'Please enter an amount from ' + fmt(Math.round(dep * 100) / 100) + ' up to ' + fmt(Math.round((total - 0.01) * 100) / 100) + ', or choose the full amount.') : '';
      if (other && oOk) dep = oa;
      /* extras to tick here too: same choices as the Extras tab, kept in step both ways */
      var bx = document.getElementById('bkXtras');
      if (bx) {
        var fitList = extras.filter(function (e) { return fits(e, x) && xTotal(e, x) != null; });
        var sig = x.id + '|' + fitList.map(function (e) { return e.id + (e.qty ? ':' + xQty(e) : ''); }).join(',');
        if (bx.getAttribute('data-sig') !== sig) {
          bx.setAttribute('data-sig', sig);
          bx.innerHTML = fitList.length ? '<h4>Any extras you would like?</h4><div class="bkxl">' + fitList.map(function (e) {
            return '<label class="bkxi"><input type="checkbox" data-bx="' + esc(e.id) + '"><span><b>' + esc(e.qty ? e.title : xTitle(e)) + '</b><i>' + (e.qty ? fmt(e.price) + ' ' + esc(e.unit || 'each') + (xQty(e) > 1 ? ' &#183; ' + fmt(xTotal(e, x)) + ' for ' + xQty(e) : '') : fmt(xTotal(e, x))) + (e.separate ? ' &#183; paid when you book' : '') + '</i>'
              + (e.qty ? '<span class="bkxq">How many? <select data-bxq="' + esc(e.id) + '" aria-label="How many">' + Array.apply(null, Array(Number(e.qty.max) || 4)).map(function (_, i) { return '<option value="' + (i + 1) + '"' + (xQty(e) === i + 1 ? ' selected' : '') + '>' + (i + 1) + '</option>'; }).join('') + '</select></span>' : '')
              + '</span></label>';
          }).join('') + '</div>' : '';
        }
        bx.hidden = !fitList.length;
        Array.prototype.forEach.call(bx.querySelectorAll('[data-bx]'), function (c) { c.checked = !!sel[c.getAttribute('data-bx')]; });
      }
      var el = document.getElementById('bkSum');
      el.innerHTML = '<div><span>Holiday' + (list.length ? ' with ' + list.length + ' extra' + (list.length > 1 ? 's' : '') : '') + '</span><b>' + fmt(Math.round(total * 100) / 100) + '</b></div>'
        + '<div><span>' + (full ? 'To pay today, the full amount' : other && oOk ? 'To pay today, the amount you chose' : 'To pay today' + (zd ? (today ? ' (airport extras)' : ', no deposit') : (today ? ' (deposit plus airport extras)' : ', your deposit'))) + '</span><b>' + fmt(Math.round((full ? total : dep) * 100) / 100) + '</b></div>'
        + (full ? '' : '<div><span>Balance to follow</span><b>' + fmt(Math.round((total - dep) * 100) / 100) + '</b></div>')
        + (list.length ? '<p class="small" style="margin:8px 0 0">Extras: ' + list.map(function (e) { return esc(xTitle(e)); }).join(', ') + '. Change them in <a href="#extras">Add extras</a>.</p>' : '');
      var dd = document.getElementById('bkDD'); if (dd) dd.hidden = full;
      var zpw = document.getElementById('bkPayNowWrap'), zhw = document.getElementById('bkHowWrap'), zpg = document.getElementById('bkPayGo');
      if (zpw) zpw.hidden = zd; if (zhw) zhw.hidden = zd && !today; if (zpg) zpg.closest('label').style.display = zd ? 'none' : '';
      if (PC && ddOK) {
        var pgl = document.getElementById('bkPayGoL'); if (pgl) pgl.textContent = 'Pay it by the due date, ' + payDue(x);
        /* zero deposit needs the direct debit; going back to the deposit leaves the choice open again */
        if (!zd && f.dataset.zd === '1') { var zw2 = document.getElementById('bkWantDD'); if (zw2) zw2.checked = false; }
        f.dataset.zd = zd ? '1' : '';
        var zn = document.getElementById('bkZdNote'); if (zn) zn.hidden = !zd;
      }
      if (zd) { var zwd = document.getElementById('bkWantDD'); if (zwd) zwd.checked = true; if (zpg) zpg.checked = false; }
      var ddp = document.getElementById('bkDDPlan'); if (ddp) { var dday = Number((f.querySelector('[name=ddDay]') || {}).value) || 1, pl2 = Q.departDate ? ddPlan(Math.max(0, total - dep), dOf(x), dday) : { ok: false }; ddp.textContent = pl2.ok ? 'Your balance of ' + fmt(Math.round((total - dep) * 100) / 100) + ' is ' + pl2.n + ' monthly payments of ' + money(pl2.each) + ', from ' + dmy(pl2.first) + ', with the final payment on ' + dmy(pl2.end) + '.' : ''; }
      var w = document.getElementById('bkWantDD'), ff = document.getElementById('bkDDFields'), pg = document.getElementById('bkPayGo'), nt = document.getElementById('bkDDNote'); if (w && ff) { ff.hidden = !w.checked; if (ddp) ddp.hidden = !w.checked; } if (pg && nt) nt.hidden = !pg.checked;
      if (!ddOK && dd) { var ob = dd.querySelector('.bkopts'); if (ob) ob.style.display = 'none'; if (ff) ff.hidden = true; if (ddp) ddp.hidden = true; if (nt) nt.hidden = false; }
      var opt = document.querySelector('input[name="payNow"][value="deposit"]'); if (opt && opt.nextSibling) opt.nextSibling.textContent = 'Just the deposit, ' + fmt(Math.round((deposit + today) * 100) / 100);
      var opt2 = document.querySelector('input[name="payNow"][value="full"]'); if (opt2 && opt2.nextSibling) opt2.nextSibling.textContent = 'The full amount, ' + fmt(Math.round(total * 100) / 100);
    }
    var bxe = document.getElementById('bkXtras');
    if (bxe) bxe.addEventListener('change', function (ev) {
      var t = ev.target; if (!t || !t.getAttribute) return;
      var qid = t.getAttribute('data-bxq');
      if (qid) {
        var xq = document.querySelector('[data-xq="' + qid + '"]');
        if (xq) { xq.value = t.value; xq.dispatchEvent(new Event('change', { bubbles: true })); }
        else { sel[qid] = Number(t.value) || 1; try { localStorage.setItem(SKEY, JSON.stringify(sel)); } catch (er) {} calc(); }
        sum(); return;
      }
      if (!t.getAttribute('data-bx')) return;
      var m = document.querySelector('[data-x="' + t.getAttribute('data-bx') + '"]');
      if (m) { m.checked = t.checked; m.dispatchEvent(new Event('change', { bubbles: true })); }
      sum();
    });
    if (hs) hs.addEventListener('change', function () { hIdx = Number(hs.value); calc(); var c = document.getElementById('cHotel'); if (c) c.value = hs.value; var fh = document.getElementById('fHotel'); if (fh) fh.value = hs.value; sum(); });
    f.addEventListener('change', function (ev) { var a = document.getElementById('bkWantDD'), b = document.getElementById('bkPayGo'); if (a && b) { if (ev.target === a && a.checked) b.checked = false; if (ev.target === b && b.checked) a.checked = false; } sum(); });
    document.addEventListener('taj-calc', function () { if (hs && Number(hs.value) !== hIdx) hs.value = String(hIdx); sum(); });
    /* rooms come from the option being booked: the hotel's own roomCount, else the quote's roomCount, else the rooms on the enquiry (Q.party), else one room */
    function roomsFor(x) {
      var party = Array.isArray(Q.party) ? Q.party : [];
      var n = Number((x && x.roomCount) || Q.roomCount || party.length || 1);
      return Math.max(1, Math.min(8, n));
    }
    function roomSizes(x, people) {
      var nr = roomsFor(x), party = Array.isArray(Q.party) ? Q.party : [], sizes = [];
      if (party.length === nr && !(x && x.roomCount)) sizes = party.map(function (r) { return Math.max(1, (Number(r.adults) || 0) + (Number(r.children) || 0)); });
      else { var base = Math.floor(people / nr), extra = people % nr; for (var k = 0; k < nr; k++) sizes.push(Math.max(1, base + (k < extra ? 1 : 0))); }
      return sizes;
    }
    /* families: the form asks for the number of travellers in the family being booked */
    var famFor = FAM && bkHotel() ? bkHotel().id : '';
    function syncFamily() {
      if (!FAM || !bkHotel() || bkHotel().id === famFor) return;
      famFor = bkHotel().id;
      var box = document.getElementById('bkPax'), want = Math.max(1, peopleOf(bkHotel()));
      for (var k = box.children.length; k > want; k--) box.removeChild(box.lastChild);
      for (; k < want; k++) document.getElementById('bkAdd').click();
    }
    function syncRooms() {
      var rows = document.querySelectorAll('#bkPax .paxrow'), sizes = roomSizes(bkHotel(), rows.length), many = sizes.length > 1, room = 1, left = sizes[0];
      Array.prototype.forEach.call(rows, function (r, idx) {
        while (left <= 0 && room < sizes.length) { room++; left = sizes[room - 1]; }
        r.setAttribute('data-room', many ? String(room) : '1'); left--;
        var tag = r.querySelector('.paxroom'); if (tag) tag.textContent = many ? 'Room ' + room + ' \u00b7 ' : '';
      });
    }
    document.getElementById('bkAdd').addEventListener('click', function () {
      var box = document.getElementById('bkPax'), i = box.children.length;
      var d = document.createElement('div'); d.innerHTML = '<div class="paxrow"><div class="paxn"><span class="paxroom"></span>Passenger ' + (i + 1) + ' <button type="button" class="paxdel" aria-label="Remove passenger">Remove</button></div><div class="paxg">' + titleSel() + '<label>First name<input type="text" name="first" required></label><label>Middle name (if any)<input type="text" name="middle"></label><label>Surname<input type="text" name="last" required></label><label>Date of birth<input type="date" name="dob" required></label></div></div>';
      box.appendChild(d.firstChild); syncRooms();
    });
    document.getElementById('bkPax').addEventListener('click', function (e) { if (e.target.classList.contains('paxdel')) e.target.closest('.paxrow').remove(); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = document.getElementById('bkErr'); err.hidden = true;
      var x = bkHotel(), pax = [];
      Array.prototype.forEach.call(document.querySelectorAll('#bkPax .paxrow'), function (r) {
        pax.push({ room: Number(r.getAttribute('data-room')) || 1, title: r.querySelector('[name=title]').value, first: r.querySelector('[name=first]').value.trim(), middle: r.querySelector('[name=middle]').value.trim(), last: r.querySelector('[name=last]').value.trim(), dob: r.querySelector('[name=dob]').value });
      });
      var g = function (n) { var el = f.querySelector('[name=' + n + ']'); return el ? el.value.trim() : ''; };
      var pnv = (document.querySelector('input[name="payNow"]:checked') || {}).value, full = fullOnly || pnv === 'full', isOther = !full && pnv === 'other';
      var otherAmt = isOther ? Math.round(parseFloat(document.getElementById('bkOtherAmt').value) * 100) / 100 : 0;
      var wantDD = ddOK && !full && !!document.getElementById('bkWantDD') && document.getElementById('bkWantDD').checked;
      var problems = [];
      if (isOther) { var minPay = depOf(bkHotel()) + paidToday(bkHotel()), totPay = bkHotel().total + xFor(bkHotel()).reduce(function (a, e) { return a + (xTotal(e, bkHotel()) || 0); }, 0); if (!(otherAmt >= minPay && otherAmt < totPay)) problems.push('an amount to pay today from ' + fmt(Math.round(minPay * 100) / 100) + ' up to just under the full price, or choose the full amount'); }
      if (pax.some(function (p) { return !p.first || !p.last || !p.dob; })) problems.push('every passenger needs a first name, surname and date of birth');
      if (!g('address') || !g('postcode')) problems.push('your home address and postcode');
      if (!/^\+?[\d\s]{10,15}$/.test(g('mobile'))) problems.push('a mobile number');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g('email'))) problems.push('a valid email address');
      if (ddOK && !full && document.getElementById('bkWantDD') && !wantDD && !document.getElementById('bkPayGo').checked) problems.push('how you would like to pay the balance ' + (PC ? '(by the due date or monthly direct debit)' : '(monthly direct debit or pay as you go)'));
      if (wantDD) {
        if (!g('ddName')) problems.push('the name on the bank account');
        if (!/^\d{6}$/.test(g('ddSort').replace(/\D/g, ''))) problems.push('a 6 digit sort code');
        if (!/^\d{8}$/.test(g('ddAcc').replace(/\D/g, ''))) problems.push('an 8 digit account number');
      }
      if (!document.getElementById('bkAgree').checked) problems.push('a tick to agree to the booking conditions');
      if (problems.length) { err.textContent = 'Please check: ' + problems.join(', ') + '.'; err.hidden = false; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      var list = xFor(x), ex = list.reduce(function (a, e) { var t = xTotal(e, x); return a + (t || 0); }, 0), deposit = depOf(x);
      var body = {
        slug: Q.slug, customer: Q.customer, title: Q.title, hotel: bName(x) + (hotels.length > 1 && !TRIP && x.package && !x.package.auto ? ' (' + (x.optionLabel || ('Option ' + (x.match || ''))) + ')' : ''), hotelTotal: x.total, extras: list.map(function (e) { return { title: xTitle(e), total: xTotal(e, x), separate: !!e.separate }; }),
        total: Math.round((x.total + ex) * 100) / 100, deposit: deposit, payToday: Math.round(((full ? x.total + ex : isOther ? otherAmt : deposit + paidToday(x))) * 100) / 100,
        payNow: full ? 'full' : isOther ? 'other' : 'deposit', depositChoice: zFits(x) ? (zeroDep ? 'zero' : 'deposit') : '', ddPlan: (wantDD && document.getElementById('bkDDPlan')) ? document.getElementById('bkDDPlan').textContent : '', payHow: (document.querySelector('input[name="payHow"]:checked') || {}).value || 'card',
        dd: wantDD ? { day: Number(g('ddDay')), name: g('ddName'), sort: g('ddSort').replace(/\D/g, ''), account: g('ddAcc').replace(/\D/g, '') } : null,
        passengers: pax, address: g('address'), postcode: g('postcode'), mobile: g('mobile'), email: g('email'), agreed: true, website: g('website'), departDate: dOf(x) || ''
      };
      var btn = document.getElementById('bkSend'); btn.disabled = true; btn.textContent = 'Sending…';
      fetch('https://travelagentjake.co.uk/api/quote-book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j.ok, j: j }; }); })
        .then(function (r) {
          if (!r.ok) throw new Error((r.j && r.j.error) || 'Something went wrong');
          f.hidden = true; var d = document.getElementById('bkDone'); d.hidden = false;
          d.innerHTML = '<h4>Thank you, ' + esc(pax[0].first) + '!</h4><p>Your booking details are with me. I will text ' + esc(body.mobile) + ' with a secure payment link for ' + fmt(body.payToday) + '. Nothing has been charged and your holiday is not confirmed yet. As soon as your payment is received I book everything with the tour operator, then send your confirmation, receipt and ATOL certificate.</p><p>A copy of what you sent (without any bank details) is on its way to ' + esc(body.email) + '.</p>';
          d.scrollIntoView({ behavior: 'smooth', block: 'start' });
        })
        .catch(function (e) { err.textContent = 'Sorry, that did not send (' + e.message + '). Please try again, or send me a WhatsApp and I will take the details there.'; err.hidden = false; btn.disabled = false; btn.textContent = 'Send my booking details to Jake'; });
    });
    sum();
  }
  bookWire();
  (function loadWeather() {
    if (!wxPlaces.length) return;
    var month = Number(Q.departDate.slice(5, 7));
    wxPlaces.forEach(function (w) {
      var el = document.querySelector('[data-wx="' + w.key.replace(/"/g, '') + '"]'); if (!el) return;
      fetch('https://travelagentjake.co.uk/api/quote-weather?place=' + encodeURIComponent(w.place) + '&country=' + encodeURIComponent(w.country) + '&month=' + (w.month || month))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) { el.remove(); wxEmpty(); return; }
          var stat = function (n, v, s, ic) { return '<div class="wxs"><i class="wxi" aria-hidden="true">' + (ic || '') + '</i><small>' + n + '</small><b>' + v + '</b>' + (s ? '<span>' + s + '</span>' : '') + '</div>'; };
          el.innerHTML = '<div class="wxh"><b>' + esc(w.label) + '</b><span>' + esc(d.monthName) + (w.hotels.length > 1 && wxPlaces.length > 1 ? ' · ' + esc(w.hotels.join(', ')) : '') + '</span></div>'
            + '<div class="wxg">' + stat('Daytime high', Math.round(d.high) + '°C', 'average', '☀️') + stat('Night low', Math.round(d.low) + '°C', 'average', '🌙')
            + stat('Sunshine', (d.sun != null ? Math.round(d.sun) + ' hrs' : 'n/a'), 'a day', '🌤️') + stat('Rain', d.rainDays + (d.rainDays === 1 ? ' day' : ' days'), d.tropical ? 'with a shower, mostly short bursts' : 'about ' + d.rainMm + 'mm', '🌧️')
            + (d.sea != null ? stat('Sea', Math.round(d.sea) + '°C', 'average', '🌊') : '') + '</div>'
            + '<ul class="wxa">' + (d.advice || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
        })
        .catch(function () { el.remove(); wxEmpty(); });
    });
    function wxEmpty() { var l = document.getElementById('wxList'); if (l && !l.children.length) { var sec = document.getElementById('weather'); if (sec) sec.remove(); var nl = document.querySelector('.snav a[href="#weather"]'); if (nl) nl.remove(); } }
  })();
  /* which option is picked decides what shows: the booking form, or the WhatsApp message box */
  function pickType(t, hotelId) {
    var r = document.querySelector('input[name="fbType"][value="' + t + '"]'); if (r) r.checked = true;
    var bk = document.getElementById('book'), fw = document.getElementById('fbWrap');
    if (bk) bk.hidden = t !== 'book';
    if (fw) fw.hidden = !(t === 'changes' || t === 'question');
    if (hotelId != null && hotelId !== '') { var i = -1; hotels.forEach(function (h, k) { if (h.id === hotelId) i = k; }); if (i >= 0) { hIdx = i; var c = document.getElementById('cHotel'); if (c) c.value = String(i); var fh = document.getElementById('fHotel'); if (fh) fh.value = String(i); var bh = document.getElementById('bkHotel'); if (bh) bh.value = String(i); calc(); } }
    var msg = document.getElementById('fbMsg'); if (msg && t !== 'book') msg.placeholder = t === 'changes' ? 'e.g. Could we add sea view rooms, or look at different dates?' : 'e.g. Can we get a price for airport parking?';
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name="fbType"]'), function (r) { r.addEventListener('change', function () { pickType(r.value); }); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-pick]'); if (!a) return;
    e.preventDefault(); pickType(a.dataset.pick, a.dataset.hotel);
    var box = document.getElementById('feedback'); if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  var fbBtn = document.getElementById('fbSend');
  if (fbBtn) fbBtn.addEventListener('click', function () {
    var t = (document.querySelector('input[name="fbType"]:checked') || {}).value || 'question';
    var hs = document.getElementById('fbHotel'), hotel = hs ? (hs.value || (TRIP ? 'The whole trip' : multi ? '' : hotels[0].name)) : '';
    var msg = document.getElementById('fbMsg').value.trim();
    var head = { changes: 'we would like some changes to our quote.', question: 'I have a question about our quote.' }[t];
    var text = 'Hi Jake, it\u2019s ' + who + ' (quote: quotes.travelagentjake.co.uk/' + Q.slug + '). ' + head
      + (hotel ? (TRIP ? '\nAbout: ' : '\nHotel: ') + hotel : '') + (xFor(null).length ? '\nExtras: ' + xFor(null).map(function (e) { return xTitle(e); }).join(', ') : '') + (msg ? '\n\n' + msg : '');
    window.open(wa(text), '_blank', 'noopener');
  });
  Array.prototype.forEach.call(document.querySelectorAll('#app a[href*="getyourguide."]'), function (a) { a.href = gygLink(a.href); a.rel = 'noopener sponsored'; a.target = '_blank'; });

  /* hotels, table, sorting */
  var sortKey = 'match', slidesOnly = false;
  var RMKEY = 'tajrm-' + Q.slug, removed = {};
  try { removed = JSON.parse(localStorage.getItem(RMKEY) || '{}') || {}; } catch (e) { removed = {}; }
  function saveRm() { try { localStorage.setItem(RMKEY, JSON.stringify(removed)); } catch (e) {} }
  /* options the customer has removed must also leave the hotel pickers in the cost box, calculator and booking form */
  function syncRemovedSel() {
    if (!pkgAll) return;
    var sels = document.querySelectorAll('#cHotel, #fHotel, #bkHotel'), changed = false;
    Array.prototype.forEach.call(sels, function (sl) {
      Array.prototype.forEach.call(sl.options, function (o) { var h = hotels[Number(o.value)]; var gone = !!(h && removed[h.id]); o.hidden = gone; o.disabled = gone; });
    });
    var cur = hotels[hIdx];
    if (cur && removed[cur.id]) {
      var ok = -1; hotels.forEach(function (h, i) { if (ok < 0 && !removed[h.id]) ok = i; });
      if (ok >= 0) { hIdx = ok; changed = true; }
    }
    Array.prototype.forEach.call(sels, function (sl) { if (String(sl.value) !== String(hIdx)) sl.value = String(hIdx); });
    if (changed) calc();
  }
  function ordered() {
    var list = hotels.filter(function (x) { return !(pkgAll && removed[x.id]); });
    list.sort(function (a, b) {
      if (sortKey === 'price') return a.total - b.total;
      if (sortKey === 'rating') return b.rating - a.rating || a.total - b.total;
      if (sortKey === 'transfer') return a.transfer - b.transfer;
      return (a.match || 0) - (b.match || 0);
    });
    return slidesOnly ? list.filter(function (x) { return x.slides; }) : list;
  }
  function optName(x) { if (FAM && x.optionLabel) return x.optionLabel + (x.package && x.package.short ? ': ' + x.package.short : ''); return 'Option ' + (x.match || '') + (x.package && !x.package.auto ? ': ' + (x.package.short || x.package.dates || '') : ''); }
  function optLine(x) { return x.package && !x.package.auto ? '<small class="optsm">' + esc(optName(x)) + '</small>' : ''; }
  function renderTable() {
    var t = document.getElementById('ctable'); if (!t) return;
    t.innerHTML = ordered().map(function (x) {
      return '<tr><td><a href="#h-' + esc(x.id) + '">' + esc(FAM ? optName(x) : x.name) + '</a>' + (FAM ? '<small class="optsm">' + esc(x.name) + '</small>' : optLine(x)) + '</td><td>' + esc(x.area) + '</td>' + (hideRating ? '' : '<td><span class="stars">' + (x.rating ? x.rating.toFixed(1) : '') + '</span>' + (x.rating ? ' / 5' : '') + '</td>') + (hideTransfer ? '' : '<td>' + mins(x.transfer) + '</td>')
        + (anySlides ? '<td>' + (x.slides ? '<span class="yes">Yes</span>' : '<span class="no">No</span>') + '</td>' : '') + '<td class="n"><b>' + gbp(x.total) + '</b></td><td class="n">' + gbp(x.pp) + (x.free ? '<br><small>' + x.free + ' kids free</small>' : '') + '</td></tr>';
    }).join('');
    /* phones get a stacked list instead of the wide table */
    var m = document.getElementById('cmob'); if (m) m.innerHTML = ordered().map(function (x) {
      return '<a class="crow" href="#h-' + esc(x.id) + '"><span class="cn"><b>' + esc(FAM ? optName(x) : x.name) + '</b>' + (FAM ? '<span class="cpk">' + esc(x.name) + '</span>' : x.package && !x.package.auto ? '<span class="cpk">' + esc(optName(x)) + '</span>' : '') + '<span>' + esc(x.area)
        + (x.rating ? ' &#183; ' + x.rating.toFixed(1) + '/5' : '') + (x.transfer && !hideTransfer ? ' &#183; ' + mins(x.transfer) + ' transfer' : '') + (anySlides && x.slides ? ' &#183; Slides' : '') + '</span></span>'
        + '<span class="cp"><b>' + gbp(x.total) + '</b>' + (x.pp ? '<span>' + gbp(x.pp) + 'pp' + (x.free ? ', ' + x.free + ' kids free' : '') + '</span>' : '') + '</span></a>';
    }).join('');
  }
  function pkgHtml(x) {
    var p = x.package; if (!p) return '';
    var legs = (p.flights && p.flights.legs) || [];
    var carrier = legs[0] && legs[0].carrier ? legs[0].carrier : '';
    var tshort = (p.transfer || '').split(',')[0];
    return '<div class="pkg"><div class="pkgsum"><div class="pkgsl"><b>' + esc(p.short || p.dates || '') + '</b><span>' + esc([((p.dates || '').match(/\d+ nights?/) || [''])[0], tshort].filter(Boolean).join(' \u00b7 ')) + '</span></div>'
      + '<button class="mbtn pb" type="button" data-tog="pkg" aria-expanded="false"><span class="m1">' + (p.timeline && p.timeline.length ? 'View your trip' : legs.length ? 'View flights' : 'View details') + '</span><span class="m2">' + (p.timeline && p.timeline.length ? 'Hide your trip' : legs.length ? 'Hide flights' : 'Hide details') + '</span></button></div>'
      + '<div class="pkgdet"><div class="pkgfl">' + (p.timeline && p.timeline.length ? p.timeline.map(function (s) {
        /* package.timeline (optional): the trip in order, mixing flights and stays, e.g. [{leg:0},{stay:{tag,date,name,text}},{stay:...},{leg:1}] */
        if (s.stay) return '<div class="pkgf"><div class="pkgtop"><span class="tg">' + esc(s.stay.tag || 'STAY') + '</span><b>' + esc(s.stay.date || '') + '</b></div><div class="pkgt">' + esc(s.stay.name || '') + '</div>' + (s.stay.text ? '<small>' + esc(s.stay.text) + '</small>' : '') + '</div>';
        return legHtml(legs[s.leg]);
      }).join('') : legs.map(legHtml).join('')) + '</div>'
      + (p.transfer ? '<div class="pkgr"><b>' + (p.hotelOnly ? 'Getting there' : 'Transfers') + '</b><span>' + esc(p.transfer) + '</span></div>' : '')
      + (p.note ? '<div class="pkgr"><b>Good to know</b><span>' + esc(p.note) + '</span></div>' : '')
      + (p.included && p.included.length ? '<div class="pkgr"><b>Included</b><span>' + p.included.map(esc).join(' &#183; ') + '</span></div>' : '')
      + '</div></div>';
    function legHtml(l) {
        if (!l) return '';
        return '<div class="pkgf"><div class="pkgtop"><span class="tg">' + esc(l.tag) + '</span><b>' + esc(l.date) + '</b></div><div class="pkgt">' + esc(l.fromCode) + ' ' + esc(l.dep) + ' &#8594; ' + esc(l.toCode) + ' ' + esc(l.arr) + '</div>'
          + '<small>' + esc(l.from) + ' to ' + esc(l.to) + (l.dur ? ' &#183; ' + esc(l.dur) : '') + (l.carrier ? ' &#183; ' + esc(l.carrier) : '') + '</small>'
          + (l.segments && l.segments.length ? '<ol class="pkgs">' + l.segments.map(function (g) { return g.wait ? '<li class="wait">' + esc(g.wait) + ' wait in ' + esc(g.at) + '</li>' : '<li>' + esc(g.flight || '') + ' ' + esc(g.dep) + ' ' + esc(g.from) + ' &#8594; ' + esc(g.arr) + ' ' + esc(g.to) + '</li>'; }).join('') + '</ol>' : '')
          + '</div>';
    }
  }
  function renderHotels() {
    var el = document.getElementById('hotelList'); if (!el) return;
    el.innerHTML = ordered().map(function (x, oi) {
      var base = x.variantOf ? hotel(x.variantOf) : null, pics = (x.imgs && x.imgs.length) ? x.imgs : (base && base.imgs) || [], hid = (x.imgs && x.imgs.length) ? x.id : (base ? base.id : x.id);
      var slides = pics.map(function (u, i) { return '<img loading="' + (i ? 'lazy' : 'eager') + '" src="' + esc(img(u, 1000)) + '" srcset="' + esc(img(u, 700)) + ' 700w, ' + esc(img(u, 1000)) + ' 1000w, ' + esc(img(u, 1400)) + ' 1400w" sizes="(max-width:900px) 100vw, 600px" alt="' + esc(x.name) + ' photo ' + (i + 1) + '" data-h="' + esc(hid) + '" data-i="' + i + '">'; }).join('');
      var noPic = !pics.length;
      if (TRIP) return '<article class="hotel pk tstopc" id="h-' + esc(x.id) + '"><div class="hotel-grid"><div class="slider"><div class="track">' + slides + '</div><span class="badge">' + esc(x.nights) + '</span>'
        + '<button class="arr l" type="button" aria-label="Previous photo" data-dir="-1">&#8249;</button><button class="arr r" type="button" aria-label="Next photo" data-dir="1">&#8250;</button>'
        + '<button class="zoom" type="button" data-zoom="' + esc(x.id) + '">View full screen</button><span class="count">1 / ' + pics.length + '</span></div>'
        + '<div class="hb"><div class="area">' + esc(x.area) + '</div><h3>' + esc(x.name) + '</h3><div class="tdates">' + esc(x.dates) + '</div>'
        + '<div class="rtype"><span class="rti" aria-hidden="true">\ud83d\udecf\ufe0f</span><span>' + esc(x.rooms) + (x.board ? '<em>' + esc(x.board) + '</em>' : '') + '</span></div>'
        + '<p class="story">' + esc(x.story) + '</p><div class="tgos">' + travelRows(x.arrive) + travelRows(x.leave) + '</div>'
        + '<div class="links"><button class="btn btn-y" type="button" data-tog="more">See the hotel and things to do</button></div></div></div></article>';
      return '<article class="hotel' + (x.variantOf ? ' variant' : '') + (x.package ? ' pk' : '') + (noPic ? ' nopic' : '') + (Q.flightsOnly && x.package ? ' xpkg' : '') + '" id="h-' + esc(x.id) + '"><div class="hotel-grid">' + (noPic ? '' : '<div class="slider"><div class="track">' + slides + '</div>'
        + (x.badge ? '<span class="badge">' + esc(x.badge) + '</span>' : '')
        + '<button class="arr l" type="button" aria-label="Previous photo" data-dir="-1">&#8249;</button><button class="arr r" type="button" aria-label="Next photo" data-dir="1">&#8250;</button>'
        + '<button class="zoom" type="button" data-zoom="' + esc(x.id) + '">View full screen</button><span class="count">1 / ' + (x.imgs || []).length + '</span></div>')
        + '<div class="hb">' + (noPic && x.badge ? '<span class="badge nb">' + esc(x.badge) + '</span>' : '') + (x.package && multi ? '<div class="optl">' + esc(x.optionLabel || ('Option ' + (x.match || oi + 1))) + '</div>' + (x.variantOf && x.badge ? '<div class="vbadge">' + esc(x.badge) + '</div>' : '') : '') + '<div class="area">' + esc(x.area) + (x.country ? ', ' + esc(x.country) : '') + '</div><h3>' + esc(x.name) + '</h3>'
        /* the room type sits right under the hotel name on every card (clients asked for it): roomShort if given, else rooms, plus the board */
        + ((x.roomShort || x.rooms) ? '<div class="rtype"><span class="rti" aria-hidden="true">' + (x.roomIcon || '\ud83d\udecf\ufe0f') + '</span><span>' + esc(x.roomShort || x.rooms) + (x.board ? '<em>' + esc(String(x.board).charAt(0).toUpperCase() + String(x.board).slice(1)) + '</em>' : '') + '</span></div>' : '')
        + (x.rating ? '<div class="rating">' + dots(x.rating) + '<span><b>' + x.rating.toFixed(1) + '</b> on Tripadvisor' + (x.reviews ? ', ' + esc(x.reviews) + ' reviews' : '') + '</span></div>' : '')
        + '<p class="why">' + esc(x.why) + '</p>' + ((x.story || (base && base.story)) ? '<p class="story">' + esc(x.story || base.story) + '</p>' : '') + (x.package && !Q.flightsOnly ? '<button class="mbtn" type="button" data-tog="more" aria-expanded="false"><span class="m1">About the resort</span><span class="m2">About the resort</span></button>' : '')
        + '<div class="feat">' + (x.feats || []).map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + (x.transfer ? '<span>Transfer ' + mins(x.transfer) + '</span>' : '') + '</div>'
        + (x.rooms ? '<p class="rooms"><b>Your rooms:</b> ' + esc(x.rooms) + (x.board ? ', ' + esc(x.board) : '') + '</p>' : '')
        + '<div class="price"><div><small>TOTAL FOR ' + esc(partyOf(x).toUpperCase()) + '</small><div class="big">' + gbp(x.total) + '</div></div><div class="r">' + (x.pp ? gbp(x.pp) + (x.free ? ' per paying person<br><span class="freec">' + x.free + ' free child place' + (Number(x.free) === 1 ? '' : 's') + ' included</span><br>' : ' per person<br>') : '') + (zFits(x) ? (PC ? '\u00a30 deposit if you pay by monthly direct debit' : '\u00a30 deposit with a monthly direct debit, or ' + gbp(Number(x.depositAmt != null ? x.depositAmt : Q.depositTotal || 0)) + ' deposit') : esc(x.deposit || '')) + (function () { if (!Q.departDate) return ''; if (PC && zFits(x)) { var z0 = ddPlan(x.total, dOf(x), 1), zd = Number(x.depositAmt != null ? x.depositAmt : Q.depositTotal || 0); return (z0.ok ? ', <a href="#calc" class="monthly">about ' + money(z0.each) + ' a month</a>' : '') + (zd ? '<br>Or ' + gbp(zd) + ' deposit, then the balance by ' + payDue(x) + ' or monthly' : ''); } var mp = ddPlan(Math.max(0, x.total - depOf(x)), dOf(x), 1); return (ddOK && mp.ok) ? '<br>' + (PC ? payLine(x, mp.each) : '<a href="#calc" class="monthly">then about ' + money(mp.each) + ' a month</a>') : ''; })() + '</div>' + (taxText(x) ? '<p class="tax">' + esc(taxText(x)) + '</p>' : '') + '</div>'
        /* optional in-card upgrade, e.g. a resort's deluxe collection: { title, text, perks: [], options: [{ name, price }], note } */
        /* upgrade.button (optional): the upgrade box stays closed behind a button on the card. option.extra links an option to an extras id so it can be added straight from the card */
        + (x.upgrade && x.upgrade.options && x.upgrade.options.length && x.upgrade.button ? '<button class="btn btn-upg" type="button" data-upg="' + esc(x.id) + '" aria-expanded="false">' + esc(x.upgrade.button) + ' <span class="upgc" aria-hidden="true">&#9662;</span></button>' : '')
        + (x.upgrade && x.upgrade.options && x.upgrade.options.length ? '<div class="upg"' + (x.upgrade.button ? ' id="upg-' + esc(x.id) + '" hidden' : '') + '><div class="upgh">' + esc(x.upgrade.title || 'Upgrade option') + '</div>' + (x.upgrade.text ? '<p>' + esc(x.upgrade.text) + '</p>' : '')
          + (x.upgrade.perks && x.upgrade.perks.length ? '<ul>' + x.upgrade.perks.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul>' : '')
          + x.upgrade.options.map(function (o) { return '<div class="upo"><span class="un">' + esc(o.name) + (o.extra ? '<button class="upadd' + (sel[o.extra] ? ' on' : '') + '" type="button" data-upgadd="' + esc(o.extra) + '" data-hid="' + esc(x.id) + '">' + (sel[o.extra] ? 'Added, tap to remove' : 'Add to my holiday') + '</button>' : '') + '</span><span class="up"><b>+' + gbp(o.price) + '</b><small>total ' + gbp(Math.round((Number(x.total) + Number(o.price)) * 100) / 100) + ' for ' + esc(party) + '</small></span></div>'; }).join('')
          + (x.upgrade.note ? '<p class="upn">' + esc(x.upgrade.note) + '</p>' : '') + '</div>' : '')
        + '<div class="links"><a class="btn btn-y bk" href="#feedback" data-pick="book" data-hotel="' + esc(x.id) + '">' + (x.package ? (FAM ? 'Book for this family' : 'Book this one') : 'I like this one') + '</a>' + (x.package && multi && !FAM ? '<button type="button" class="rmopt" data-rm="' + esc(x.id) + '">Remove this option</button>' : '')
        + (x.site ? '<a class="btn btn-o" target="_blank" rel="noopener" href="' + esc(x.site) + '">Hotel website</a>' : '') + '</div></div></div>' + pkgHtml(x) + '</article>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.slider'), function (s) {
      var track = s.querySelector('.track'), count = s.querySelector('.count'), n = track.children.length;
      function idx() { return Math.round(track.scrollLeft / track.clientWidth); }
      track.addEventListener('scroll', function () { count.textContent = (idx() + 1) + ' / ' + n; }, { passive: true });
      Array.prototype.forEach.call(s.querySelectorAll('.arr'), function (b) {
        b.addEventListener('click', function () { var i = (idx() + Number(b.dataset.dir) + n) % n; track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' }); });
      });
    });
  }
  var sSel = document.getElementById('sortSel');
  if (sSel) sSel.addEventListener('change', function () { sortKey = sSel.value; Array.prototype.forEach.call(document.querySelectorAll('[data-sort]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.sort === sortKey)); }); renderTable(); renderHotels(); if (typeof deckRefresh === 'function') deckRefresh(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-sort]'), function (b) {
    b.addEventListener('click', function () { sortKey = b.dataset.sort; if (sSel) sSel.value = sortKey; Array.prototype.forEach.call(document.querySelectorAll('[data-sort]'), function (x) { x.setAttribute('aria-pressed', String(x === b)); }); renderTable(); renderHotels(); if (typeof deckRefresh === 'function') deckRefresh(); });
  });
  var so = document.getElementById('slidesOnly');
  if (so) so.addEventListener('click', function () { slidesOnly = !slidesOnly; so.setAttribute('aria-pressed', String(slidesOnly)); renderTable(); renderHotels(); });
  renderTable(); renderHotels();
  /* area guides: written once, matched to a hotel by its name and area. A hotel can override with areaKey, or with its own resort details. */
  var AREA_GUIDES = [
    { k: 'agadir', m: /agadir|founty|taghazout/, t: 'Agadir, Morocco', i: 'A relaxed beach city on Morocco\'s Atlantic coast, rebuilt after an earthquake in 1960, so the streets are wide and modern. The beach runs for about nine kilometres with a palm lined promenade behind it, and the hotel area is around 25 minutes from the airport.',
      eat: ['Fresh fish near the port and around the marina', 'Tagines, couscous and mint tea at the local restaurants', 'Cafes and ice cream along the promenade'],
      feel: ['Easy going and family friendly, with a long flat promenade', 'Orange petit taxis are cheap for short trips, just check the meter is on', 'The Atlantic is cooler than the Med and can have waves, so look for the lifeguard flags'],
      near: [['about 10 mins', 'Agadir marina', 'Boats, cafes and restaurants at the end of the beach'], ['about 15 mins', 'Kasbah Agadir Oufella', 'The old hilltop fort, with a cable car to the top'], ['about 25 mins', 'Taghazout', 'A small surf town with beach cafes'], ['about 45 mins', 'Paradise Valley', 'Palm groves and rock pools in the foothills of the Atlas']] },
    { k: 'benidorm', m: /benidorm|climia 2sleep|santa faz|el faro by mc/, t: 'Benidorm, Costa Blanca', i: 'The sunniest, liveliest town on the Costa Blanca, with two long golden beaches, Levante and Poniente, joined by the pretty Old Town on its headland. The seafront promenades are wide and flat, lined with cafes, bars and benches, and there is entertainment every night, from cabaret shows to quiet tapas on the Old Town lanes.',
      eat: ['Tapas Alley in the Old Town, a lane of little tapas bars', 'Seafront cafes and restaurants all along Levante and Poniente', 'Proper British breakfasts and Sunday roasts if you fancy a taste of home'],
      feel: ['Busy and fun, with something on every night', 'Wide, flat seafront promenades that are easy to stroll, with plenty of benches and shade', 'Taxis are easy to find and the land train runs along the seafront'],
      near: [['a short walk', 'Balcon del Mediterraneo', 'The famous lookout point between the two beaches'], ['about 10 mins', 'Benidorm Palace', 'A big night out with dinner and a cabaret show'], ['about 20 mins', 'Altea', 'A whitewashed old town with a blue domed church'], ['about 35 mins', 'Guadalest', 'A mountain village and castle above a turquoise lake']] },
    { k: 'playablanca', m: /playa blanca|elba lanzarote/, t: 'Playa Blanca, Lanzarote', i: 'A calm, sunny resort right on the southern tip of Lanzarote, looking across the water to Fuerteventura. A long, flat seafront promenade links small sandy beaches, the old fishing village area and the smart Marina Rubicon, and the famous Papagayo beaches are close by. It is relaxed and family friendly rather than loud.',
      eat: ['Seafront restaurants and ice cream along the promenade', 'Fresh fish and Canarian dishes like papas arrugadas with mojo sauce', 'Cafes and restaurants around Marina Rubicon'],
      feel: ['Relaxed and family friendly, with no big party strip', 'A long, flat promenade that is easy to walk or cycle', 'Taxis are easy, and boats leave the harbour for the Papagayo beaches and Fuerteventura'],
      near: [['about 15 mins', 'Papagayo beaches', 'Golden coves with calm, clear water, by road or by boat'], ['about 10 mins', 'Marina Rubicon', 'Boats, shops and a Wednesday and Saturday market'], ['about 30 mins', 'Timanfaya National Park', 'Volcanic landscapes, geysers and a coach ride through the Fire Mountains'], ['about 35 mins', 'Ferry to Fuerteventura', 'A short crossing to the dunes and beaches of Corralejo']] },
    { k: 'costateguise', m: /costa teguise|los zocos/, t: 'Costa Teguise, Lanzarote', i: 'A friendly family resort on Lanzarote\'s sunny east coast, around 20 minutes from the airport. It has several sheltered sandy beaches, with Playa de las Cucharas the main one, and a pretty little square called Pueblo Marinero where families gather in the evenings. It is easy going and well set up for children without feeling crowded.',
      eat: ['Restaurants and cafes around Pueblo Marinero square, with live music most nights', 'Seafood and Canarian dishes along the Las Cucharas seafront', 'Ice cream and an evening stroll by the beach'],
      feel: ['Relaxed and family friendly, with a gentle evening buzz', 'Sheltered sandy beaches with calm water', 'Taxis and local buses run to Arrecife and around the island'],
      near: [['a short walk', 'Pueblo Marinero', 'A pretty square with bars, restaurants and craft stalls'], ['about 10 mins', 'Lanzarote Aquarium', 'Sharks, rays and colourful fish, a calm hour out of the sun'], ['about 15 mins', 'Cesar Manrique Foundation', 'The artist\'s house built into volcanic bubbles'], ['about 30 mins', 'Jameos del Agua', 'A lava cave with a lake, tiny white crabs and gardens']] },
    { k: 'matagorda', m: /matagorda|puerto del carmen|sol lanzarote/, t: 'Matagorda and Puerto del Carmen, Lanzarote', i: 'A quieter stretch at the airport end of Lanzarote\'s main resort, Puerto del Carmen. A long, flat seafront promenade runs past golden sandy beaches with calm water, and the old harbour of Puerto del Carmen, with its fish restaurants, is a short ride away. Being so close to the airport means you are by the pool very soon after landing.',
      eat: ['Beachside cafes and restaurants along the promenade', 'Fresh fish around the old harbour in Puerto del Carmen', 'Plenty of family restaurants and ice cream on the Avenida de las Playas'],
      feel: ['Calm in Matagorda, livelier towards the centre of Puerto del Carmen', 'Wide sandy beaches with gentle water, and a long, flat promenade', 'Taxis and buses run along the seafront'],
      near: [['about 10 mins', 'Rancho Texas Lanzarote Park', 'An animal park with sea lion and bird shows'], ['about 15 mins', 'Puerto del Carmen old harbour', 'Fishing boats and seafood restaurants'], ['about 15 mins', 'Puerto Calero marina', 'Smart cafes and boat trips'], ['about 30 mins', 'Timanfaya National Park', 'Volcanic landscapes and the Fire Mountains']] },
    { k: 'moraitika', m: /moraitika|messonghi|canvas by mitsis/, t: 'Moraitika and Messonghi, Corfu', i: 'Two friendly, traditional villages side by side on Corfu\'s green south east coast, with olive covered hills behind and a long beach of sand and shingle in front. There are tavernas, little shops and a gentle river running into the sea at Messonghi. It is laid back and family friendly, with Corfu Town close enough for a day out.',
      eat: ['Family run Greek tavernas in both villages', 'Gyros, souvlaki and fresh fish by the sea', 'Ice cream and a stroll along the village streets in the evening'],
      feel: ['Relaxed and traditional, with no big party strip', 'Easy to walk to both villages from the hotels here', 'Taxis and local buses run up the coast to Corfu Town'],
      near: [['a short walk', 'Moraitika and Messonghi villages', 'Tavernas, little shops and the river at Messonghi'], ['about 15 mins', 'Boukari', 'A tiny fishing harbour known for its seafood'], ['about 25 mins', 'Achilleion Palace', 'The Empress Sisi\'s summer palace and gardens'], ['about 40 mins', 'Corfu Town', 'Old streets, two fortresses and lots of cafes']] },
    { k: 'agiosioanniscorfu', m: /agios ioannis|valmar/, t: 'Agios Ioannis, Corfu', i: 'A peaceful little seaside spot on Corfu\'s green east coast, south of Corfu Town, with wooded hills behind and calm sea views in front. It is quiet and relaxed, with a few tavernas nearby, and the hotel runs a shuttle bus into Corfu Town for a day of exploring.',
      eat: ['The hotel\'s own restaurants and beach bar', 'Greek tavernas in the nearby villages', 'Cafes and restaurants in Corfu Town on a day out'],
      feel: ['Quiet and peaceful, ideal for switching off', 'A beachfront setting, so the sea is right there', 'A hotel shuttle runs to Corfu Town, and taxis are easy'],
      near: [['a short walk', 'Agios Ioannis', 'A small, relaxed seaside spot'], ['a short drive', 'Benitses', 'A pretty fishing village with a harbour and tavernas'], ['a short drive', 'Achilleion Palace', 'The Empress Sisi\'s summer palace and gardens'], ['by the hotel shuttle', 'Corfu Town', 'Old streets, two fortresses and lots of cafes']] },
    { k: 'portocristo', m: /porto cristo|cala mandia|cala estany|punta reina/, t: 'Porto Cristo and Cala Mandia, Majorca', i: 'A peaceful stretch of Majorca\'s east coast, made up of small sandy coves with calm, clear water and pine trees running down to the sea. Cala Mandia and Cala Estany d\'en Mas are both a short stroll from the hotels here, and the little harbour town of Porto Cristo is only a few minutes away, with its sheltered beach, marina and seafront cafes. It is a calm, family friendly part of the island without the big nightlife strips.',
      eat: ['Seafront cafes and ice cream parlours around Porto Cristo harbour', 'Paella and fresh fish at the family run restaurants in Porto Cristo', 'A quiet drink at the beach bars by Cala Mandia'],
      feel: ['Quiet and relaxed, with no big party strip', 'Small sandy coves with gentle, shallow water', 'Taxis and local buses run into Porto Cristo, and the hotels are spread out with plenty of space'],
      near: [['about 10 mins', 'Caves of Drach', 'Huge caves with an underground lake, a short classical concert and a boat ride across the water'], ['about 10 mins', 'Porto Cristo', 'A pretty harbour town with a sheltered sandy beach and a marina'], ['about 20 mins', 'Manacor', 'A real Majorcan market town, home of the Rafa Nadal Museum'], ['about 1 hour', 'Palma', 'The island capital, with its huge cathedral, old town and aquarium']] },
    { k: 'puertopollensa', m: /puerto pollensa|port de pollen|pollensa park/, t: 'Puerto Pollensa, Majorca', i: 'A gentle, upmarket resort in the north of Majorca, set on a wide sheltered bay with mountains behind it. The long sandy beach shelves very gently into calm water, perfect for children, and the Pine Walk promenade runs along the seafront past cafes and little shops. It is a favourite with families who want a calm, pretty base rather than a lively one.',
      eat: ['Cafes and restaurants along the seafront and the Pine Walk', 'Fresh fish and seafood around the marina', 'Ice cream and a stroll along the promenade in the evening'],
      feel: ['Calm, classy and family friendly, with no big nightlife', 'Flat and easy to walk along the seafront', 'Buses run to Pollensa old town and Alcudia, and boat trips leave from the harbour'],
      near: [['about 10 mins', 'Pollensa old town', 'A pretty town with the famous 365 Calvari steps and a Sunday market'], ['about 15 mins', 'Alcudia old town', 'Medieval walls, narrow streets and a busy market on Tuesdays and Sundays'], ['about 30 mins', 'Cap de Formentor', 'Dramatic cliffs, a lighthouse and amazing views, or take the boat to Formentor beach'], ['about 1 hour', 'Palma', 'The island capital, with its huge cathedral, old town and aquarium']] },
    { k: 'calador', m: /cala d'or|cala dor|cala gran|gavimar/, t: 'Cala d\'Or, Majorca', i: 'A pretty, white walled resort on Majorca\'s south east coast, built around a string of small sandy coves with clear, calm water and pine trees. It has a smart little marina and a compact centre with shops, cafes and restaurants, but it stays relaxed and family friendly rather than loud, and it is easy to find a quiet spot.',
      eat: ['Cafes, ice cream and restaurants around the marina and the small resort centre', 'Paella, tapas and fresh fish at the seafront restaurants', 'An evening stroll along the marina when it cools down'],
      feel: ['Relaxed and family friendly, with no big party strip', 'Small sandy coves with calm water, some only a short walk apart', 'A little road train links the coves and the marina, and taxis are easy'],
      near: [['a short walk', 'Cala Gran and Cala Esmeralda', 'Two of the resort\'s sandy coves, with calm water for swimming'], ['about 15 mins', 'Mondrago Natural Park', 'Pine woods and two picture perfect coves'], ['about 15 mins', 'Santanyi', 'A golden stone town with a lovely Wednesday and Saturday market'], ['about 40 mins', 'Caves of Drach', 'Huge caves with an underground lake, a short concert and a boat ride']] },
    { k: 'portopetro', m: /porto petro|portopetro|cala mondrago|cala barca/, t: 'Porto Petro and Cala Mondrago, Majorca', i: 'A quiet, unspoilt corner of Majorca\'s south east coast. Porto Petro is a small, peaceful harbour village with a handful of restaurants by the water, and right next door is the Mondrago Natural Park, with pine woods and two beautiful sandy coves with calm turquoise water. The marina town of Cala d\'Or is just up the road when you want a little more going on.',
      eat: ['Harbourside restaurants in Porto Petro', 'Cafes, restaurants and ice cream around Cala d\'Or marina', 'A drink at the little beach bar in Cala Mondrago'],
      feel: ['Peaceful and natural, with no big nightlife strip', 'Lovely sheltered coves with calm, clear water', 'Taxis and a local road train link Porto Petro and Cala d\'Or'],
      near: [['about 10 mins', 'Mondrago Natural Park', 'Easy walking paths through the pines to two picture perfect coves'], ['about 10 mins', 'Cala d\'Or', 'A marina town with shops, cafes and pretty little beaches'], ['about 20 mins', 'Santanyi', 'A golden stone town with a lovely Wednesday and Saturday market'], ['about 35 mins', 'Caves of Drach', 'Huge caves with an underground lake, a short concert and a boat ride']] },
    { k: 'hurghada', m: /hurghada|aldau|al dau|aqua magic|village road|mamsha/, t: 'Hurghada, Egypt', i: 'Hurghada stretches for miles along Egypt\'s Red Sea coast, with desert mountains behind it and some of the clearest water you will find anywhere. The south end, around Village Road and the Mamsha promenade, is where the big beach hotels sit, about 10 to 20 minutes from the airport. The reefs just offshore are the big draw, and boat trips to the Giftun Islands leave every morning.',
      eat: ['Cafes, shisha bars and restaurants along the Mamsha promenade and Village Road', 'Fresh fish and seafood at Hurghada Marina, about 15 minutes away by taxi', 'Egyptian grills, koshari and mint tea in El Dahar, the old part of town'],
      feel: ['Warm and sunny right through the winter months', 'Most people stay in their hotel and head out for a trip or two', 'Use the hotel taxis or a tour desk for days out, and agree a taxi fare before you set off'],
      near: [['about 15 mins', 'Hurghada Marina', 'Restaurants, cafes and boats along the waterfront, lovely in the evening'], ['about 25 mins', 'El Dahar and the old souk', 'The old town with its spice stalls, mosques and everyday Egyptian life'], ['about 45 mins by boat', 'Giftun Islands', 'White sand and coral reefs, the best snorkelling near Hurghada'], ['about 4 hours', 'Luxor', 'Karnak Temple and the Valley of the Kings, a long day out but well worth it']] },
    { k: 'montegobay', m: /montego bay|caribbean cay|royal caribbean|rose hall/, t: 'Montego Bay, Jamaica', i: 'Jamaica\'s main resort area on the north west coast, and only minutes from Sangster International Airport, so you are on the beach soon after you land. Montego Bay mixes white sand beaches and calm turquoise water with real Jamaican life, from the jerk stalls and rum bars to the famous Hip Strip, with lush green hills rising behind the coast.',
      eat: ['Jerk chicken and pork straight off the grill at the roadside jerk centres', 'Gloucester Avenue, the Hip Strip, for bars, restaurants and souvenir shops', 'Rum punch and a Red Stripe at a beach bar, with reggae playing'],
      feel: ['Warm, friendly and full of rhythm, with plenty to do on your doorstep', 'Most guests stay in their resort and take a trip or two out', 'Use licensed taxis or your resort\'s tour desk for days out'],
      near: [['about 15 mins', 'The Hip Strip and Doctor\'s Cave Beach', 'Montego Bay\'s best known beach, with bars and shops along the road'], ['about 25 mins', 'Rose Hall Great House', 'A grand 18th century plantation house with a famous ghost story'], ['about 45 mins', 'Martha Brae river', 'A gentle bamboo raft ride through the rainforest'], ['about 1 hour 30 mins', 'Negril and Ocho Rios', 'Seven Mile Beach and Rick\'s Cafe one way, Dunn\'s River Falls the other']] },
    { k: 'seminyak', m: /seminyak|petitenget|double six|double-six/, t: 'Seminyak, Bali', i: 'The stylish heart of Bali\'s south west coast. Seminyak runs along a long golden beach famous for its sunsets, with laid back beach clubs, boutique shops, spas and some of the best restaurants on the island all within a short walk or taxi ride. It is lively without being wild, and a lovely, easy place to land and get over the journey.',
      eat: ['Eat Street (Jalan Kayu Aya) and Petitenget for everything from Balinese warungs to smart dinners', 'Nasi goreng, satay and fresh seafood at the beachside cafes', 'Sunset drinks at the beach clubs along Seminyak and Double Six beach'],
      feel: ['Relaxed and stylish, with plenty going on in the evenings', 'Beach, pool and spa by day, sunset and dinner by night', 'Taxis and ride hailing apps are cheap and easy, traffic can be slow at busy times'],
      near: [['about 5 to 15 mins', 'Seminyak Beach', 'Wide golden sand and some of the best sunsets in Bali'], ['about 10 mins', 'Seminyak Square and Eat Street', 'Boutiques, cafes, spas and restaurants'], ['about 45 mins', 'Tanah Lot', 'The famous sea temple on a rock, best at sunset'], ['about 1 hour 15 mins', 'Ubud', 'Rice terraces, the Monkey Forest and Bali\'s arts and culture']] },
    { k: 'lesvosnorth', m: /petra|anaxos|molivos|molyvos/, t: 'Petra and Anaxos, Lesvos', i: 'The north west coast of Lesvos, a green, unspoilt Greek island in the north Aegean. Petra is a pretty, traditional village on a long beach, set beneath a huge rock topped by a little church, and Anaxos is a small, relaxed resort with a sandy bay just along the coast. Both face west, so the sunsets over the sea are something special.',
      eat: ['Family run tavernas along the seafront in Petra and Anaxos', 'Fresh fish, grilled octopus and meze with a glass of local ouzo', 'Harbourside restaurants in Molivos for a special evening'],
      feel: ['Laid back and traditional, no big nightlife strip', 'Beach by day, a stroll and a taverna by night', 'Buses and taxis link the villages, or hire a car to explore the island'],
      near: [['about 5 mins', 'Petra rock church', 'Climb the steps to the church on the rock for views over the bay'], ['about 10 mins', 'Molivos', 'A hillside village with a castle on top and a lovely little harbour'], ['about 20 mins', 'Eftalou hot springs', 'Natural thermal baths right by the sea'], ['about 1 hour 15 mins', 'Mytilene', 'The island capital, with a castle, museums and waterfront cafes']] },
    { k: 'skalakallonis', m: /skala kallonis|kalloni/, t: 'Skala Kallonis, Lesvos', i: 'A small, friendly seaside village on the shores of the Gulf of Kalloni, right in the middle of Lesvos. It has a long, gently shelving beach, a little fishing harbour and a handful of tavernas, and it is well placed for exploring the whole island. The salt pans nearby are famous with nature lovers, and flamingos are often spotted there.',
      eat: ['Tavernas around the little harbour and along the beach', 'The local sardines, a speciality of the Gulf of Kalloni', 'Meze and ouzo, the island is famous for its ouzo'],
      feel: ['Quiet and relaxed, ideal for unwinding', 'Flat and easy to walk around', 'A central base, so day trips around the island are easy'],
      near: [['about 5 mins', 'Kalloni salt pans', 'Wetlands where flamingos and other birds gather'], ['about 5 mins', 'Kalloni town', 'A local market town with shops and cafes'], ['about 30 mins', 'Petra and Molivos', 'Pretty villages, a castle and a harbour on the north coast'], ['about 50 mins', 'Mytilene', 'The island capital, with a castle, museums and waterfront cafes']] },
    { k: 'costamujeres', m: /costa mujeres|isla blanca|playa mujeres/, t: 'Costa Mujeres, Mexico', i: 'A newer stretch of the Mexican Caribbean just north of Cancun, with long, wide beaches of soft white sand and calm turquoise water. It is quieter than the Cancun hotel zone, with big modern resorts spread out along the shore and Cancun close enough for an evening out.',
      eat: ['Resort restaurants and a la carte dining for most meals', 'Tacos, ceviche and fresh seafood in Cancun and Isla Mujeres', 'Plenty more restaurants along the Cancun hotel zone'],
      feel: ['Peaceful and spacious, a proper beach escape', 'Most evenings are spent at the resort, with shows and live music', 'Taxis and excursions are easy to arrange from the hotel'],
      near: [['about 15 mins', 'Puerto Juarez ferry', 'Boats across to Isla Mujeres'], ['about 30 mins', 'Cancun downtown', 'Local markets, shops and Mexican restaurants'], ['about 40 mins', 'Cancun hotel zone', 'Malls, beach clubs, bars and restaurants'], ['around 2.5 hours', 'Chichen Itza', 'The world famous Mayan pyramid, as a day trip']] },
    { k: 'xcaret', m: /xcaret/, t: 'Xcaret, Riviera Maya', i: 'A stretch of jungle, rivers and coves on the Riviera Maya coast, home to the famous Xcaret eco parks. It sits between Playa del Carmen and Puerto Aventuras, so you are surrounded by nature but close to a lively town.',
      eat: ['Resort restaurants for most meals', 'Tacos, street food and Mexican dishes along Fifth Avenue in Playa del Carmen', 'Beach bars and seafood restaurants in Playa del Carmen'],
      feel: ['Natural and adventurous, with jungle all around', 'Evenings are mostly at the resort, with shows and live music', 'A great base for eco parks, cenotes and Mayan ruins'],
      near: [['about 10 mins', 'Xcaret Park', 'Underground rivers, wildlife and a spectacular evening show'], ['about 15 mins', 'Playa del Carmen', 'Fifth Avenue for shopping, bars and restaurants'], ['about 15 mins', 'Cozumel ferry', 'Boats across to the island for snorkelling and beaches'], ['about 45 mins', 'Tulum', 'Mayan ruins on a clifftop above the sea']] },
    { k: 'playacar', m: /playacar|playa del carmen/, t: 'Playacar, Playa del Carmen', i: 'A leafy, gated area of beachfront hotels right on the edge of Playa del Carmen, one of the liveliest towns on the Riviera Maya. You get a calm beach on your doorstep with Fifth Avenue and its shops, bars and restaurants a short walk or taxi away.',
      eat: ['Resort restaurants for most evenings', 'Tacos, street food and Mexican dishes along Fifth Avenue', 'Beach bars and seafood restaurants in Playa del Carmen'],
      feel: ['Relaxed by day, with a buzzing town on your doorstep', 'Fifth Avenue is lively in the evenings, with lots for teenagers to see', 'Great base for eco parks, cenotes and Mayan ruins'],
      near: [['about 5 mins', 'Fifth Avenue', 'Shops, cafes, bars and restaurants along a long pedestrian street'], ['about 10 mins', 'Cozumel ferry', 'Boats across to the island for snorkelling and beaches'], ['about 15 mins', 'Xcaret', 'A huge eco park with underground rivers, wildlife and an evening show'], ['about 50 mins', 'Tulum', 'Mayan ruins on a clifftop above the sea']] },
    { k: 'prague', m: /prague|praha/, t: 'Prague, Czech Republic', i: 'One of the most beautiful cities in Europe, with a fairytale skyline of spires, a castle on the hill and the Vltava river running through the middle. The Old Town Square, Charles Bridge and Wenceslas Square are all close together, and the cobbled lanes in between are full of cosy pubs, cafes and restaurants.',
      eat: ['Hearty Czech plates like roast pork with dumplings, goulash and svickova in the traditional pubs', 'Trdelnik, the sugary chimney cake, and hot mulled wine from the street stalls', 'World famous Czech beer, from historic beer halls to tiny microbreweries'],
      feel: ['Compact and very walkable, most sights are 10 to 20 minutes apart on foot', 'Romantic and atmospheric, especially with the castle lit up at night', 'Cold in February, so pack warm layers, gloves and comfy shoes for the cobbles'],
      near: [['about 10 mins walk', 'Old Town Square', 'The Astronomical Clock, Tyn Church and pastel coloured houses'], ['about 15 mins walk', 'Charles Bridge', 'The famous stone bridge lined with statues over the Vltava'], ['about 25 mins walk', 'Prague Castle', 'The huge castle complex and St Vitus Cathedral above the city'], ['about 30 mins', 'Vaclav Havel Airport', 'By taxi from the centre']] },
    { k: 'krakow', m: /krakow|krak\u00f3w|cracow/, t: 'Krakow Old Town, Poland', i: 'One of the best preserved medieval old towns in Europe, ringed by the leafy Planty park. Everything centres on the Main Market Square, with the Cloth Hall and St Mary\'s Basilica, and the cobbled streets around it are packed with cellar bars, cafes and restaurants. Wawel Castle and the Kazimierz quarter are an easy walk away.',
      eat: ['Pierogi, zurek soup and hearty Polish plates in the milk bars and cellar restaurants', 'Zapiekanka, the famous open baguette, from the hatches in Kazimierz', 'Hot mulled wine and grilled oscypek cheese in winter'],
      feel: ['Compact and very walkable, you rarely need a taxi in the centre', 'Brilliant nightlife, from vodka bars to live jazz in vaulted cellars', 'Cold in January, so pack warm layers, a hat and comfy boots'],
      near: [['about 10 mins walk', 'Wawel Castle', 'The royal castle and cathedral on the hill above the river'], ['about 15 mins walk', 'Kazimierz', 'The old Jewish quarter, full of quirky bars and street food'], ['about 30 mins', 'Wieliczka Salt Mine', 'Underground chapels and lakes carved from salt'], ['about 1.5 hours', 'Auschwitz Birkenau', 'The memorial and museum, best visited on a guided tour']] },
    { k: 'ovacik', m: /ovacik|hisaronu|oludeniz/, t: 'Ovacik and Oludeniz, Turkey', i: 'A hillside village a few minutes inland from the famous Oludeniz lagoon, with its own little strip of shops, restaurants and bars. It is greener and calmer than the beach resorts, with mountain views all around.',
      eat: ['Turkish grills, pide and gozleme in the village restaurants', 'Fresh fish and sea view dinners down at Oludeniz', 'Turkish tea, baklava and ice cream from the village cafes'],
      feel: ['Relaxed and friendly, with a lively little strip for the evenings', 'Hilly, so most people use the dolmus minibus or a taxi to reach the beach', 'Mountain scenery and cooler evenings than the coast'],
      near: [['about 10 mins', 'Oludeniz Blue Lagoon', 'A sheltered turquoise lagoon and one of the best beaches in Turkey'], ['about 15 mins', 'Hisaronu', 'Busier bars, shops and restaurants for a night out'], ['about 25 mins', 'Fethiye', 'Harbour, markets and boat trips to the islands'], ['about 30 mins', 'Butterfly Valley', 'A hidden beach reached by boat, with a waterfall walk']] },
    { k: 'marmaris', m: /marmaris|icmeler/, t: 'Marmaris, Turkey', i: 'A lively harbour town on a wide bay ringed by pine covered mountains. There is a pretty old town with a castle above the marina, a big bazaar and a long seafront promenade, with calmer Icmeler just around the headland.',
      eat: ['Fish and meze restaurants along the harbour and promenade', 'Kebabs, pide and fresh Turkish bread in the old town', 'Bazaar cafes for Turkish coffee and baklava'],
      feel: ['A real town rather than a resort, so there is plenty going on', 'Famous Bar Street for lively nights if you want them, easy to avoid if you do not', 'Easy to get around by dolmus minibus and water taxi'],
      near: [['about 10 mins', 'Marmaris Old Town and castle', 'Whitewashed lanes, the bazaar and views over the bay'], ['about 15 mins', 'Icmeler', 'A smaller, calmer beach resort with a promenade of restaurants'], ['about 40 mins', 'Turunc', 'A pretty bay reached by road or boat'], ['around 1.5 hours', 'Dalyan', 'River boat to the Lycian rock tombs and Iztuzu turtle beach']] },
    { k: 'protaras', m: /protaras|paralimni|ayia napa|agia napa/, t: 'Protaras, Cyprus', i: 'A relaxed resort on the east coast of Cyprus, built around a string of sandy bays with clear, shallow water, including Fig Tree Bay and Sunrise Beach. It is lively without being rowdy, with a promenade of shops, restaurants and bars.',
      eat: ['Cypriot meze of halloumi, grilled meats and fresh fish in the seafront tavernas', 'Casual beach cafes at Fig Tree Bay for lunch and ice cream', 'Wider choice of restaurants in nearby Ayia Napa'],
      feel: ['Easy going and very family friendly', 'Evenings are friendly rather than wild, much quieter than Ayia Napa', 'Flat and walkable along the seafront'],
      near: [['about 5 mins', 'Fig Tree Bay', 'A sheltered golden beach and one of the island favourites'], ['about 15 mins', 'Cape Greco', 'Sea caves, cliff walks and snorkelling in a national park'], ['about 15 mins', 'Ayia Napa', 'Beaches, the harbour and a busier choice of bars and restaurants'], ['about 25 mins', 'Deryneia viewpoint', 'A look across to the abandoned beach town of Varosha']] },
    { k: 'hersonissos', m: /hersonissos|chersonissos|koutouloufari|piskopiano|stalis|anissaras/, t: 'Hersonissos, Crete', i: 'One of the best known resorts on the north coast of Crete, about 25km east of Heraklion. The lively centre runs along a seafront promenade and a pretty old harbour, while the hillside villages of Koutouloufari and Piskopiano just above are calmer, with traditional tavernas and lovely views.',
      eat: ['Cretan dishes like dakos, lamb and fresh fish in the harbour and village tavernas', 'Koutouloufari and Piskopiano for a quieter, traditional dinner with a view', 'Beach bars and cafes along Star Beach and the promenade'],
      feel: ['Busy and full of energy in summer, with plenty for teenagers to do', 'The main strip gets lively late at night, but the hillside villages stay relaxed', 'Walkable seafront, with buses and taxis to nearby resorts'],
      near: [['about 10 mins', 'Acqua Plus waterpark', 'Slides and pools set in landscaped gardens'], ['about 15 mins', 'Malia', 'Long sandy beaches and the Minoan palace ruins'], ['about 30 mins', 'Palace of Knossos', 'The legendary home of the Minotaur myth'], ['about 30 mins', 'Heraklion', 'Venetian harbour, old town shops and the archaeological museum']] },
    { k: 'limassol', m: /limassol/, t: 'Limassol, Cyprus', i: 'Cyprus\'s lively second city, with a long seafront promenade, a smart marina and a pretty old town. The hotels sit along the beach strip, so you are never far from restaurants, bars and shops.',
      eat: ['Cypriot meze in the old town tavernas', 'Fish restaurants and waterfront cafes along the promenade', 'Limassol Marina for a wider choice of restaurants'],
      feel: ['A proper city with a resort strip, so there is always something to do', 'Good evenings out, from relaxed tavernas to cocktail bars', 'Pebbly and sandy mix on the beaches, with calm water'],
      near: [['about 15 mins', 'Limassol Old Town and castle', 'Narrow streets, markets and the medieval castle'], ['about 15 mins', 'Limassol Marina', 'Restaurants, bars and boats along the waterfront'], ['about 25 mins', 'Kourion', 'Ancient Greek and Roman ruins above the sea'], ['about 40 mins', 'Aphrodite\'s Rock', 'The legendary birthplace of Aphrodite, on a dramatic stretch of coast']] },
    { k: 'paphos', m: /paphos|pafos/, t: 'Paphos, Cyprus', i: 'A relaxed seaside town on the west coast of Cyprus, with a pretty harbour, a medieval fort and some of the best ancient ruins on the island. Kato Paphos is the tourist area by the sea, with restaurants, bars and shops all within an easy walk.',
      eat: ['Fish tavernas and meze restaurants around the harbour', 'Souvlaki, halloumi and slow cooked kleftiko in the village style tavernas', 'Harbour cafes for sunset drinks'],
      feel: ['Laid back and good for couples and families', 'Plenty of history on the doorstep as well as beaches', 'Easy to walk or take a short taxi between areas'],
      near: [['about 10 mins', 'Paphos Archaeological Park', 'Roman mosaics and ruins, a UNESCO World Heritage Site'], ['about 10 mins', 'Tombs of the Kings', 'Grand underground tombs carved into the rock by the sea'], ['about 30 mins', 'Aphrodite\'s Rock', 'A famous sea stack and swimming spot'], ['about 45 mins', 'Akamas and the Blue Lagoon', 'Boat trips and snorkelling at the tip of the peninsula']] },
    { k: 'ari', m: /ari atoll|villa park|sun island/, t: 'South Ari Atoll, Maldives', i: 'You stay on your own small island in the middle of the atoll, ringed by white sand, a shallow turquoise lagoon and a coral reef. There are no cars or crowds, just barefoot days and spectacular sunsets.',
      eat: ['Buffet and a la carte dining at the island restaurants', 'Fresh Maldivian tuna, curries and mas huni at breakfast', 'Sunset drinks at the beach bar'],
      feel: ['Quiet, barefoot and very relaxing', 'The evenings are at the hotel, with live music and themed nights', 'Warm sea all year, with the best snorkelling right from the beach'],
      near: [['on the island', 'House reef snorkelling', 'Colourful fish and often turtles just off the beach'], ['half day trip', 'Sandbank picnic', 'A tiny sandbank in the middle of the ocean by boat'], ['half day trip', 'Dolphin cruise', 'Boat trips at sunset to spot dolphins'], ['full day trip', 'Whale shark snorkelling', 'South Ari Atoll is one of the best places in the world to see whale sharks']] },
    { k: 'lhaviyani', m: /lhaviyani|kuredu/, t: 'Lhaviyani Atoll, Maldives', i: 'One of the larger resort islands in the Maldives, a long strip of white sand surrounded by a reef and a calm lagoon. It is known for its diving and snorkelling, and for being relaxed, friendly and good value for the Maldives.',
      eat: ['Buffet restaurants and a la carte dining on the island', 'Fresh seafood and Maldivian curries', 'Beach bars for cocktails at sunset'],
      feel: ['Barefoot and easy going, with space to spread out', 'Great for snorkelling, diving and water sports', 'Evenings are at the resort with entertainment and bars'],
      near: [['on the island', 'House reef', 'Snorkel straight from the beach, with turtles and reef sharks often seen'], ['half day trip', 'Local island visit', 'See everyday Maldivian life and the village shops'], ['half day trip', 'Dolphin and sunset cruise', 'A boat trip over the lagoon at golden hour'], ['full day trip', 'Diving and snorkelling trips', 'Some of the best reef sites in the Maldives']] },
    { k: 'kantaoui', m: /kantaoui/, t: 'Port El Kantaoui, Tunisia', i: 'A purpose built resort a short way north of Sousse, centred on a pretty marina lined with cafes, restaurants and shops. It feels smarter and calmer than most of Tunisia\'s resorts, with golf courses and long sandy beaches close by.',
      eat: ['Marina restaurants serving fresh fish, grills and couscous', 'Tunisian pastries and mint tea at the harbour cafes', 'Pizza and international food along the promenade'],
      feel: ['Safe, tidy and easy to stroll around', 'Calm evenings, with a few bars and live music along the marina', 'A little train and taxis link the hotels with the marina'],
      near: [['about 5 mins', 'Port El Kantaoui marina', 'Boats, restaurants and a lovely evening walk'], ['about 15 mins', 'Sousse Medina', 'A walled old town with a fortress, souks and a great mosque'], ['about 30 mins', 'Monastir', 'A seaside town with a huge ribat fortress and the Bourguiba Mausoleum'], ['about 1 hour', 'El Jem', 'A spectacular Roman amphitheatre, almost as big as the Colosseum']] },
    { k: 'sousse', m: /sousse/, t: 'Sousse, Tunisia', i: 'Tunisia\'s liveliest holiday city, with a long sandy beach, a UNESCO listed old town and a busy hotel strip. There is plenty to do in the evenings, and the medina is only a short taxi ride away.',
      eat: ['Tunisian dishes such as brik, couscous and grilled fish in the medina', 'Seafront restaurants along the beach', 'Fresh pastries, mint tea and strong coffee at the cafes'],
      feel: ['Busy and lively, with lots of choice for nights out', 'Best to take taxis after dark, which are cheap', 'A good mix of beach days and sightseeing'],
      near: [['about 10 mins', 'Sousse Medina', 'A walled old town with a fortress, souks and a great mosque'], ['about 10 mins', 'Port El Kantaoui', 'A pretty marina with cafes, restaurants and boat trips'], ['about 30 mins', 'Monastir', 'A seaside town with a huge ribat fortress and the Bourguiba Mausoleum'], ['about 1 hour', 'El Jem', 'A spectacular Roman amphitheatre, almost as big as the Colosseum']] },
    { k: 'monastir', m: /monastir|skanes/, t: 'Skanes and Monastir, Tunisia', i: 'A quieter hotel zone on a long, wide sandy beach just outside Monastir, beside the lagoon at Skanes. The old town of Monastir is close by, with a big seafront fortress, and the airport is only minutes away.',
      eat: ['Tunisian grills, couscous and fish in Monastir town', 'Cafes for mint tea and pastries on the seafront', 'Most hotels have several restaurants to choose from'],
      feel: ['Calm and relaxed, with a hotel zone feel', 'Evenings are mostly at the hotel, with taxis into Monastir', 'A long sandy beach with plenty of space'],
      near: [['about 10 mins', 'Monastir Old Town and Ribat', 'A sea fortress where parts of Life of Brian were filmed'], ['about 10 mins', 'Bourguiba Mausoleum', 'A grand golden domed tomb at the heart of the town'], ['about 20 mins', 'Sousse', 'The medina, souks and a lively seafront'], ['about 1 hour', 'El Jem', 'A spectacular Roman amphitheatre']] },
    { k: 'hammamet', m: /hammamet/, t: 'Hammamet, Tunisia', i: 'Tunisia\'s original beach resort, set on a sweeping bay lined with white sand, jasmine and orange blossom. It has a pretty walled medina right on the sea and a modern marina at Yasmine Hammamet.',
      eat: ['Fish and seafood restaurants in the old town and marina', 'Tunisian couscous, brik and grills', 'Cafes for mint tea and pastries'],
      feel: ['A softer, more upmarket resort feel than Sousse', 'Good evenings in the medina and marina', 'Easy to explore by taxi'],
      near: [['about 10 mins', 'Hammamet Medina and Kasbah', 'A fortress and old town right on the seafront'], ['about 10 mins', 'Yasmine Hammamet', 'A modern marina with bars, restaurants and boat trips'], ['about 20 mins', 'Nabeul', 'Famous for its pottery and Friday market'], ['about 1 hour', 'Tunis and Carthage', 'The capital and its ancient Roman ruins']] },
    { k: 'mahdia', m: /mahdia/, t: 'Mahdia, Tunisia', i: 'A calm, authentic coastal town on a narrow peninsula, with a fishing harbour, a walled old town and a long sandy beach. It is much quieter than Sousse or Hammamet, so it suits a gentler holiday.',
      eat: ['Fresh grilled fish by the fishing harbour', 'Tunisian pastries and mint tea in the old town cafes', 'Hotel restaurants for relaxed evenings'],
      feel: ['Peaceful, with a local feel', 'Evenings are quiet, mostly at the hotel or a short taxi into town', 'A long, uncrowded beach'],
      near: [['about 10 mins', 'Mahdia Old Town', 'The old gate, the fishing harbour and the fortress'], ['about 10 mins', 'Cemetery by the sea', 'A beautiful cliff top spot for sunset'], ['about 45 mins', 'El Jem', 'A spectacular Roman amphitheatre'], ['about 1 hour', 'Monastir', 'A seaside town with a famous ribat fortress']] },
    { k: 'miches', m: /miches/, t: 'Miches, Dominican Republic', i: 'A quiet, unspoilt stretch of the north east coast, far from the crowds of Punta Cana. Think long empty beaches, palm trees, lagoons and green hills, with a very peaceful feel.',
      eat: ['Fresh seafood and Dominican dishes such as mofongo and la bandera', 'Local beach cafes for fried fish', 'Resort restaurants for most evening meals'],
      feel: ['Remote and peaceful, a true escape', 'Evenings are at the resort, with little else around', 'Best for people who want to relax rather than go out'],
      near: [['about 15 mins', 'Miches town', 'A small local town with simple restaurants'], ['about 30 mins', 'Laguna Redonda and Laguna Limon', 'Peaceful lagoons ringed by mangroves and beach'], ['about 1 hour', 'Los Haitises National Park', 'Boat trips among caves, mangroves and wildlife'], ['about 1.5 hours', 'Punta Cana', 'The airport and the main resort area']] },
    { k: 'uveroalto', m: /uvero alto/, t: 'Uvero Alto, Punta Cana', i: 'A quieter stretch of the Coconut Coast north of Bavaro, with long beaches of soft white sand backed by palm trees and only a handful of big resorts. It feels peaceful and away from it all, so most days are spent at the resort, with Bavaro and the day trips a drive away.',
      eat: ['Resort buffets and a la carte restaurants included in your stay', 'Dominican food such as mofongo, la bandera and fresh seafood', 'More choice in Bavaro, about 40 minutes away'],
      feel: ['Calm and spacious, a proper beach escape', 'Evenings are at the resort, with shows and live music', 'Taxis and excursions are easy to arrange from the hotel'],
      near: [['about 30 mins', 'Macao Beach', 'A wild, unspoilt beach known for surfing and buggy tours'], ['about 40 mins', 'Bavaro', 'Beach bars, shops and the Palma Real shopping village'], ['about 1 hour 10 mins', 'Punta Cana airport', 'Your arrival and departure airport'], ['full day trip', 'Saona Island', 'A catamaran trip to a white sand island and natural pool']] },
    { k: 'khaolak', m: /khao lak|khaolak/, t: 'Khao Lak, Thailand', i: 'A long, quiet stretch of golden beaches on the Andaman coast about 90 minutes north of Phuket, backed by jungle covered hills. It is much calmer than Phuket, with big beachfront resorts, a small town strip of restaurants and markets, and national parks on the doorstep.',
      eat: ['Thai curries, noodles and fresh seafood at local restaurants for a few pounds a dish', 'Night markets in Bang Niang and Khao Lak town', 'Hotel restaurants for relaxed evenings'],
      feel: ['Peaceful and spacious, with long uncrowded beaches', 'Evenings are quiet, with markets, beach bars and massage shops', 'Hotel shuttles, tuk tuks and taxis for getting around'],
      near: [['about 15 mins', 'Khao Lak town and Bang Niang market', 'Restaurants, shops and a lively night market'], ['about 20 mins', 'Lam Ru National Park', 'Jungle trails and a waterfall'], ['about 1 hour 15 mins', 'Khao Sok National Park', 'Rainforest, lakes and limestone peaks'], ['about 1 hour 30 mins', 'Phuket airport', 'Your arrival and departure airport']] },
    { k: 'aonang', m: /ao ?nang|krabi/, t: 'Ao Nang, Krabi', i: 'Krabi\'s busiest little beach resort, set beneath dramatic limestone cliffs on the Andaman coast. The beachfront walking street is lined with restaurants, cafes and shops, and longtail boats leave from the beach for Railay and the islands.',
      eat: ['Thai and seafood restaurants along the beachfront and walking street', 'Ao Nang night market for street food', 'Plenty of Western favourites and cafes too'],
      feel: ['Lively but relaxed, with lots to do in the evenings', 'Easy to walk around, with the beach and restaurants close together', 'Longtail boats to Railay and the islands leave from the beach'],
      near: [['about 10 mins by boat', 'Railay Beach', 'Famous cliffs, caves and a gorgeous bay'], ['about 30 mins by boat', 'Poda and Chicken Islands', 'Snorkelling and white sand on island hopping trips'], ['about 25 mins', 'Krabi Town', 'Riverside town with a weekend walking street market'], ['about 2 hours 15 mins', 'Phuket airport', 'Your arrival and departure airport']] },
    { k: 'chaweng', m: /chaweng/, t: 'Chaweng Beach, Koh Samui', i: 'Koh Samui\'s longest and liveliest beach, a long curve of soft white sand on the island\'s east coast. The northern end is calmer, while central Chaweng has the island\'s best choice of restaurants, markets, shops and nightlife.',
      eat: ['Thai street food at Chaweng\'s night markets for a few pounds a dish', 'Beachfront seafood restaurants with tables on the sand', 'Cafes and Western favourites along Chaweng Beach Road'],
      feel: ['Lively in the centre, peaceful at the northern end', 'Evenings are spent at beach bars, markets and restaurants', 'Taxis and songthaews make getting around easy'],
      near: [['about 10 mins', 'Koh Samui airport', 'Your arrival and departure airport'], ['about 15 mins', 'Fisherman\'s Village, Bophut', 'Old shophouses, restaurants and the Friday night market'], ['about 15 mins', 'Big Buddha', 'A golden hilltop Buddha with views over the bay'], ['about 20 mins', 'Lamai and the Grandmother and Grandfather Rocks', 'Another lovely beach and a famous viewpoint']] },
    { k: 'laemyai', m: /laem yai|mai samui/, t: 'Laem Yai Beach, Koh Samui', i: 'A peaceful stretch of coast on Koh Samui\'s north west side, facing the Ang Thong islands and known for beautiful sunsets. It is quiet and green, with Fisherman\'s Village and the busier beaches a short taxi ride away.',
      eat: ['Resort restaurants and beach bars for relaxed evenings', 'Local Thai restaurants in nearby Nathon and Mae Nam', 'Fisherman\'s Village in Bophut for more choice'],
      feel: ['Calm and spacious, a proper island escape', 'Evenings are quiet, with sunsets over the sea', 'Taxis are easy to arrange from the hotel'],
      near: [['about 15 mins', 'Mae Nam', 'A long, quiet beach with a weekly walking street market'], ['about 25 mins', 'Fisherman\'s Village, Bophut', 'Old shophouses, restaurants and the Friday night market'], ['about 35 mins', 'Koh Samui airport', 'Your arrival and departure airport'], ['full day trip', 'Ang Thong Marine Park', 'Island hopping, kayaking and an emerald lagoon']] },
    { k: 'kata', m: /kata/, t: 'Kata Beach, Phuket', i: 'A pretty, curving bay on Phuket\'s west coast with soft sand, gentle evenings and a relaxed, family friendly feel. The small town behind the beach is full of restaurants, cafes, massage shops and night markets, all within an easy walk.',
      eat: ['Thai street food and night markets for a few pounds a dish', 'Beachfront seafood restaurants around Kata and Karon', 'Cafes, pizza and Western favourites along the main roads'],
      feel: ['Laid back and friendly, busy enough without being rowdy', 'Evenings are spent at local restaurants, markets and beach bars', 'Tuk tuks and Grab taxis make getting around easy'],
      near: [['about 5 mins', 'Karon Beach', 'One of Phuket\'s longest beaches, with a big night market'], ['about 10 mins', 'Karon Viewpoint', 'A view over three bays, lovely at sunset'], ['about 15 mins', 'Big Buddha', 'A huge white marble statue with views across the island'], ['about 25 mins', 'Patong', 'Phuket\'s liveliest resort, with Bangla Road and big shopping centres']] },
    { k: 'bangtao', m: /bang ?tao|laguna/, t: 'Bang Tao Beach, Phuket', i: 'A long, quiet sweep of golden sand on Phuket\'s north west coast, around 25 minutes from the airport. It is calmer than the busier resorts further south, with beach clubs, cafes and the Laguna area for restaurants and shopping.',
      eat: ['Beachside Thai and seafood restaurants along the sand', 'Boat Avenue and Porto de Phuket for cafes and restaurants', 'Cherng Talay market for cheap, tasty street food'],
      feel: ['Peaceful and spacious, a proper beach escape', 'Evenings are relaxed, at beach clubs, cafes and the hotel', 'Taxis and Grab are easy for trips further afield'],
      near: [['about 10 mins', 'Laguna and Boat Avenue', 'Restaurants, shops and a weekend market'], ['about 15 mins', 'Surin Beach', 'A pretty, sheltered bay with beach cafes'], ['about 25 mins', 'Phuket airport', 'Your arrival and departure airport'], ['about 35 mins', 'Phuket Old Town', 'Colourful old streets, cafes and a Sunday walking market']] },
    { k: 'karon', m: /karon|kata beach/, t: 'Karon Beach, Phuket', i: 'One of the longest beaches on Phuket\'s west coast, a wide sweep of soft sand with a relaxed, family friendly feel. It is calmer than Patong next door but still has plenty of restaurants, bars, night markets and massage shops within an easy walk.',
      eat: ['Thai street food and night markets for a few pounds a dish', 'Beachfront seafood restaurants along Karon and Kata', 'Western favourites and cafes along the main road'],
      feel: ['Relaxed and friendly, busy enough without being rowdy', 'Evenings are spent at local restaurants, markets and bars', 'Tuk tuks and Grab taxis make getting around easy'],
      near: [['about 10 mins', 'Kata Beach', 'A pretty bay with cafes and gentle evenings'], ['about 15 mins', 'Patong', 'Phuket\'s liveliest resort, with Bangla Road and big shopping centres'], ['about 20 mins', 'Big Buddha', 'A huge white marble statue with views across the island'], ['about 30 mins', 'Phuket Old Town', 'Colourful old streets, cafes and a Sunday walking market']] },
    { k: 'bavaro', m: /bavaro|punta cana/, t: 'Bavaro, Punta Cana', i: 'Mile after mile of white sand and palm trees, with the warm Caribbean on one side and the big all inclusive resorts spread along the coast. Most things you need are inside the resort, with shops, restaurants and day trips a short drive away.',
      eat: ['Resort restaurants and a la carte dining included in your stay', 'Dominican food such as mofongo, la bandera and fresh seafood', 'Beach bars and restaurants in Bavaro town'],
      feel: ['Relaxed and sociable, with an all inclusive feel', 'Most evenings are at the resort, with shows and live music', 'Taxis and excursions are easy to arrange'],
      near: [['about 10 mins', 'Palma Real Shopping Village', 'An open air centre with shops and restaurants'], ['about 20 mins', 'Bavaro town', 'Beach bars, shops and local restaurants'], ['full day trip', 'Saona Island', 'A catamaran trip to a white sand island and natural pool'], ['about 1 hour', 'Altos de Chavon', 'A recreated Mediterranean village with an amphitheatre']] },
    { k: 'akumal', m: /akumal|riviera maya|tulum/, t: 'Akumal, Riviera Maya', i: 'A small, laid back bay on the Mexican Caribbean, whose name means place of the turtles. It is quiet and green, with a calm bay for swimming and snorkelling and the busier towns of the Riviera Maya close by.',
      eat: ['Fresh seafood, tacos and Mexican dishes at the beach cafes', 'Resort restaurants for most evenings', 'More choice in Playa del Carmen and Tulum'],
      feel: ['Peaceful, with a Caribbean beach town feel', 'Evenings are quiet, mostly at the resort', 'Great for nature, snorkelling and day trips'],
      near: [['about 5 mins', 'Akumal Bay', 'Snorkel with green turtles in the shallows'], ['about 15 mins', 'Xel-Ha', 'A natural water park with snorkelling and rivers'], ['about 25 mins', 'Tulum ruins', 'A Mayan city on a cliff above the sea'], ['about 35 mins', 'Playa del Carmen', 'Fifth Avenue for shopping, bars and restaurants']] },
    { k: 'cancun', m: /cancun/, t: 'Cancun, Mexico', i: 'A long, thin strip of land between the Caribbean and a lagoon, packed with beaches, resorts, restaurants and nightlife. It is lively, with the airport close and some of Mexico\'s best day trips within reach.',
      eat: ['Mexican tacos, ceviche and fresh seafood at lagoon side restaurants', 'Large choice of restaurants along the hotel zone', 'Resort dining for most meals'],
      feel: ['Lively and well set up for visitors', 'Good nightlife, with Coco Bongo the famous party show', 'Buses and taxis run along the hotel zone'],
      near: [['about 10 mins', 'Hotel zone shops and restaurants', 'Malls, bars and beach clubs along the strip'], ['about 25 mins', 'Isla Mujeres', 'Ferry to a laid back island with clear water'], ['about 30 mins', 'Cancun downtown', 'Local markets and Mexican restaurants'], ['around 2.5 hours', 'Chichen Itza', 'The world famous Mayan pyramid, as a day trip']] },
    { k: 'sliema', m: /sliema|gzira|tigne/, t: 'Sliema, Malta', i: 'Sliema sits on a headland just across the water from Valletta, with a long seafront promenade running all the way round to St Julian\'s. The shoreline is rocky, with lidos and swimming platforms instead of sand, and the ferry to Valletta leaves from the Strand every half hour or so.',
      eat: ['Pastizzi, ftira and fresh fish from the local cafes', 'Seafront restaurants and bars along Tower Road and the Strand', 'The Point and The Plaza shopping centres for shops and cafes'],
      feel: ['Busy in the day with shoppers and walkers on the promenade', 'Relaxed evenings, with St Julian\'s close by if you want a later night', 'Very easy to get around on foot, by ferry or by bus'],
      near: [['about 10 mins by ferry', 'Valletta', 'The capital, with St John\'s Co-Cathedral, Upper Barrakka Gardens and the harbour'], ['about 20 mins walk', 'St Julian\'s and Spinola Bay', 'Restaurants on the water and Paceville for nightlife'], ['about 25 mins', 'Mdina', 'The walled silent city on the hill in the middle of the island'], ['about 30 mins', 'The Three Cities', 'Birgu, Senglea and Cospicua across the Grand Harbour']] },
    { k: 'qawra', m: /qawra|bugibba|st paul/, t: 'Qawra and Bugibba, Malta', i: 'A lively seaside resort on the north east coast of Malta, with a long promenade of restaurants, shops and bars. The sea here is clear and the shoreline is rocky, with lidos and swimming platforms rather than sandy beaches.',
      eat: ['Maltese dishes such as rabbit stew, pastizzi and fresh fish', 'Promenade restaurants overlooking the bay', 'Bugibba Square for a wide choice of restaurants and bars'],
      feel: ['Busy and sociable, with plenty going on in the evenings', 'Very easy to walk along the seafront', 'Buses to Valletta and the rest of the island are frequent'],
      near: [['about 5 mins', 'National Aquarium', 'A big aquarium right on the Qawra seafront'], ['about 25 mins', 'Mdina', 'The silent city, a walled medieval town with rooftop views'], ['about 40 mins', 'Valletta', 'The capital, with palaces, churches and harbour views'], ['about 45 mins', 'Gozo', 'Ferry from Cirkewwa to the greener, quieter sister island']] },
    { k: 'alanya', m: /alanya|antalya|konakli|okurcalar/, t: 'The Alanya coast, Turkey', i: 'A long stretch of the Turkish Riviera, with sandy beaches, mountains behind and a lively harbour town at its heart. The hotels are mostly big, well equipped resorts, so most days are spent by the pool or on the beach.',
      eat: ['Turkish kebabs, pide and gozleme', 'Fresh fish in the harbour restaurants', 'Baklava, Turkish ice cream and strong tea in the cafes'],
      feel: ['Relaxed and very family friendly', 'Evenings are mostly at the resort, with shows and entertainment', 'Alanya town has lots to choose from for a night out'],
      near: [['about 30 mins', 'Alanya Castle', 'A hilltop fortress with views over the whole coast'], ['about 30 mins', 'Cleopatra Beach', 'A golden beach with calm water in Alanya'], ['about 45 mins', 'Side', 'Roman ruins beside a pretty harbour'], ['about 1 hour', 'Manavgat Waterfall', 'A waterfall with a river boat trip nearby']] },
    { k: 'praia', m: /praia da rocha|algarve|portimao/, t: 'Praia da Rocha, Algarve', i: 'One of the Algarve\'s most famous beaches, a wide golden bay backed by red cliffs and rock formations. The resort is lively but never rowdy, with a promenade of cafes and restaurants overlooking the sea.',
      eat: ['Grilled sardines, cataplana seafood stew and piri piri chicken', 'Clifftop restaurants with sea views', 'Pastel de nata and coffee in the beach cafes'],
      feel: ['Relaxed and friendly, with good evenings out', 'The strip has bars and restaurants all within walking distance', 'Wide, sandy beach with plenty of space'],
      near: [['about 5 mins', 'Portimao', 'A busy town with a fishing quay and sardine restaurants'], ['about 25 mins', 'Lagos', 'A pretty old town, beaches and boat trips'], ['about 30 mins', 'Benagil Caves', 'A boat or kayak trip into the famous sea cave'], ['about 35 mins', 'Albufeira', 'The Algarve\'s liveliest resort, with a busy old town']] },
    { k: 'faliraki', m: /faliraki|rhodes/, t: 'Faliraki, Rhodes', i: 'Rhodes\'s liveliest resort, with a long sandy beach, a huge water park and a busy strip of bars and restaurants. There is plenty to do for families by day and for a lively night out after dark.',
      eat: ['Greek tavernas for souvlaki, moussaka and Greek salad', 'Fresh fish along the beach', 'Cafes for frappe and Greek ice cream'],
      feel: ['Lively and sociable, with lots going on', 'Easy to dip in and out of the busy strip', 'Buses and taxis make Rhodes Town easy to reach'],
      near: [['about 5 mins', 'Faliraki Water Park', 'One of the biggest water parks in Greece'], ['about 10 mins', 'Kallithea Springs', 'A restored 1920s spa with a swimming bay'], ['about 20 mins', 'Rhodes Old Town', 'A medieval walled city with the Palace of the Grand Master'], ['about 40 mins', 'Lindos', 'A whitewashed village below an ancient acropolis']] },
    { k: 'adeje', m: /adeje|tenerife/, t: 'Costa Adeje, Tenerife', i: 'The smartest resort on Tenerife\'s sunny south coast, with a long seafront promenade, calm beaches and lots of restaurants. It is polished, safe and family friendly, with Siam Park, one of the world\'s best water parks, close by.',
      eat: ['Fresh fish and Canarian dishes such as papas arrugadas with mojo sauce', 'Restaurants along the promenade and at Playa del Duque', 'Puerto Colon marina for waterside dining'],
      feel: ['Polished and calm, with a lot of choice', 'Good for families and couples', 'Easy to walk along the promenade between the beaches'],
      near: [['about 10 mins', 'Siam Park', 'A top rated water park with wave pools and slides'], ['about 10 mins', 'Puerto Colon', 'Marina with boat trips to see whales and dolphins'], ['about 1 hour', 'Masca', 'A dramatic mountain village with walking trails'], ['about 1.25 hours', 'Mount Teide', 'Spain\'s highest peak, with cable car and volcanic scenery']] },
    { k: 'jerseycity', m: /jersey city/, t: 'Jersey City, New Jersey', i: 'Just across the Hudson River from Manhattan, with some of the best skyline views anywhere. It is a lively city in its own right, with great restaurants, a waterfront walk and a fast train into New York.',
      eat: ['Great pizza, Indian and Latin restaurants, often much cheaper than Manhattan', 'Grove Street Plaza for lots of places in one spot', 'Waterfront cafes with views of the skyline'],
      feel: ['Lively and friendly, with a local feel', 'The skyline views at night are fantastic', 'Quieter and better value than staying in Manhattan'],
      near: [['about 10 mins', 'PATH train to Manhattan', 'Straight to the World Trade Center or Midtown'], ['about 10 mins', 'Liberty State Park', 'Ferries to the Statue of Liberty and Ellis Island'], ['about 10 mins', 'Hudson River waterfront walk', 'A lovely walk with skyline views'], ['about 20 mins', 'Hoboken', 'A pretty town with bars, restaurants and Frank Sinatra\'s birthplace']] },
    { k: 'timessquare', m: /times square|midtown manhattan|marriott marquis/, t: 'Times Square, Midtown Manhattan', i: 'The bright, buzzing heart of New York, surrounded by Broadway theatres, giant screens and some of the city\'s most famous sights. You can walk to Central Park, the Rockefeller Center and Fifth Avenue, and the subway takes you anywhere else in minutes.',
      eat: ['Restaurant Row on West 46th Street, a whole street of pre theatre restaurants', 'Classic New York pizza slices, bagels and diners on every corner', 'Hell\'s Kitchen, a few minutes west, for great value food from all over the world'],
      feel: ['Lively day and night, with the lights at their best after dark', 'Very walkable, and you are close to almost everything', 'Busy around Times Square itself, calmer a block or two away'],
      near: [['about 5 mins walk', 'Broadway theatres', 'Most of the big shows are a short stroll from your hotel'], ['about 10 mins walk', 'Rockefeller Center and Top of the Rock', 'Amazing views over Central Park and the Empire State Building'], ['about 15 mins walk', 'Central Park', 'Walk up Seventh Avenue to the south end of the park'], ['about 15 mins', 'Empire State Building', 'A short walk or one stop on the subway']] },
    { k: 'weehawken', m: /weehawken|lincoln harbor/, t: 'Lincoln Harbor, Weehawken', i: 'A smart waterfront district on the Hudson, directly across from Midtown Manhattan. The skyline views are among the best, and a short ferry takes you straight into the city.',
      eat: ['Waterfront restaurants along the harbour walk', 'More choice in nearby Hoboken', 'Manhattan is a short ferry ride away for dinner'],
      feel: ['Quiet and tidy, with a waterfront walk', 'Great views of the Manhattan skyline', 'A calm base to come back to after busy days in New York'],
      near: [['about 10 mins', 'Ferry to Midtown', 'A short ride across the river to West 39th Street'], ['about 10 mins', 'Port Imperial waterfront', 'A long riverside walk with restaurants'], ['about 15 mins', 'Hoboken', 'A pretty town with bars, restaurants and parks'], ['about 25 mins', 'Times Square', 'Straight into the heart of New York']] },
    { k: 'orlando', m: /international drive|orlando/, t: 'International Drive, Orlando', i: 'Orlando\'s busiest tourist strip, packed with restaurants, shops and attractions, with the big theme parks close by. It is well set up for families, with free trolleys and a huge choice of food.',
      eat: ['Huge choice of restaurants, from burgers and steaks to Asian and Italian', 'Restaurant Row on Sand Lake Road for something special', 'ICON Park and Pointe Orlando for evening meals'],
      feel: ['Busy, lively and very well set up for visitors', 'Plenty of shops and attractions within a short ride', 'A hire car or taxi helps for the parks, though free trolleys run along International Drive'],
      near: [['about 10 mins', 'ICON Park', 'A giant observation wheel, shops and restaurants'], ['about 10 mins', 'SeaWorld Orlando', 'Rides, shows and marine life'], ['about 15 mins', 'Universal Orlando', 'Harry Potter, Volcano Bay and thrill rides'], ['about 25 mins', 'Walt Disney World', 'Magic Kingdom, EPCOT, Animal Kingdom and Hollywood Studios']] },
    { k: 'sunnybeachnorth', m: /secrets sunny beach|dreams sunny beach|sveti vlas|st vlas/, t: 'North Sunny Beach and St Vlas, Bulgaria', i: 'The quieter, smarter northern end of Sunny Beach, where the long golden beach meets the leafy hills of St Vlas. It is calm and relaxed here, with the beach right on the doorstep, but the bars, restaurants and nightlife of central Sunny Beach are only a short taxi ride along the coast, and the old town of Nessebar is close by too.',
      eat: ['Beach bars and seafood restaurants along the northern promenade', 'Smart restaurants and cafes around St Vlas marina', 'Traditional Bulgarian taverns in Nessebar old town, try shopska salad and grilled fish'],
      feel: ['Calm and grown up, away from the busy party strip', 'A long, flat beach promenade for evening strolls', 'Taxis are easy and cheap, and boats run along the coast to Nessebar in summer'],
      near: [['about 10 mins', 'Central Sunny Beach', 'Bars, restaurants and nightlife along the main strip'], ['about 10 mins', 'St Vlas marina', 'Yachts, cafes and a pretty seafront'], ['about 20 mins', 'Nessebar old town', 'Cobbled streets and ancient churches on a peninsula'], ['about 1 hour', 'Sozopol', 'A charming old fishing town with sandy coves']] },
  ];
  function areaGuideFor(x) {
    if (x.areaKey) { var g = AREA_GUIDES.filter(function (a) { return a.k === x.areaKey; })[0]; if (g) return g; }
    var text = ((x.area || '') + ' ' + (x.name || '')).toLowerCase();
    for (var i = 0; i < AREA_GUIDES.length; i++) if (AREA_GUIDES[i].m.test(text)) return AREA_GUIDES[i];
    return null;
  }
  /* turn a hotel's own resort details into the same shape, so Madeira and others can use their own */
  function areaGuideFromResort(x, r) {
    var eat = (r.eat || []).concat(r.bars || []);
    return { t: 'The area around ' + x.name, i: r.town || '', eat: eat, feel: [], near: (r.nearby || []).map(function (n) { return ['', n, '']; }) };
  }
  function areaGuideHtml(g) {
    if (!g) return '';
    var h = '<div class="ag"><h3>' + esc(g.t) + '</h3><div class="agh">The area around your hotel</div>';
    if (g.i) h += '<p class="agi">' + esc(g.i) + '</p>';
    var cols = [];
    if (g.eat && g.eat.length) cols.push('<div class="agb"><h4>Eat and drink</h4><ul>' + g.eat.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>');
    if (g.feel && g.feel.length) cols.push('<div class="agb safe"><h4>What it is like</h4><ul>' + g.feel.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>');
    if (cols.length) h += '<div class="aggrid' + (cols.length === 1 ? ' one' : '') + '">' + cols.join('') + '</div>';
    if (g.near && g.near.length) h += '<div class="agnb"><h4>Nearby, for a day out</h4><div class="nbl">' + g.near.map(function (n) { return '<div class="nbr">' + (n[0] ? '<span class="nbt">' + esc(n[0]) + '</span>' : '') + '<div><b class="nbn">' + esc(n[1]) + '</b>' + (n[2] ? '<span class="nbd">' + esc(n[2]) + '</span>' : '') + '</div></div>'; }).join('') + '</div></div>';
    return h + '</div>';
  }

  /* swipe through mode for package quotes: intro, one option at a time (stay, things to do, weather, extras, pay), then decide */
  function deck() {
    function A() { return Array.prototype.slice.call(document.querySelectorAll('#hotelList article.hotel')); }
    if (!A().length) return;
    var N = A().length, view = 0, tab = 'stay', body = document.body, XP = TRIP ? 1 : 0, LAST = N + 2 + XP; /* XP: multi stop trips have their own price page before the last one */
    function sync() { N = A().length; LAST = N + 2 + XP; }
    body.classList.add('deck');
    function hIndex(art) { var id = art.id.replace(/^h-/, ''), r = 0; hotels.forEach(function (h, i) { if (h.id === id) r = i; }); return r; }
    var bar = document.createElement('div'); bar.id = 'dbar';
    bar.innerHTML = '<button type="button" class="dback" id="dBack"></button><div class="dmid" id="dMid"></div><button type="button" class="dnext" id="dNext"></button>';
    document.body.appendChild(bar);
    var tabs = document.createElement('div'); tabs.className = 'dtabs'; tabs.id = 'dTabs';
    var anyCruise = hotels.some(function (h) { return h.cruise; });
    var TABS = [['stay', Q.flightsOnly ? 'Flights' : 'Package', Q.flightsOnly ? 'Your flights' : hotelOnlyAll ? 'Package: stay and tickets' : 'Package: stay and flights'], ['about', 'About', 'About this holiday'], ['extras', 'Extras', 'Extras'], ['more', Q.moreTab || 'More', Q.moreTabTitle || Q.moreTab || 'More info'], ['pay', 'Price', 'Price and payments']];
    if (anyCruise) TABS.splice(1, 0, ['cruise', 'Itinerary', 'Your cruise and stay, day by day']);
    var anySki = hotels.some(function (h) { return h.ski; });
    if (anySki) TABS.splice(1, 0, ['ski', 'Ski', 'Your skiing: lift pass, hire and the ski area']);
    var anyRooms = hotels.some(function (h) { return h.roomChoice; });
    if (anyRooms) { TABS.splice(TABS.map(function (t) { return t[0]; }).indexOf('about'), 0, ['rooms', 'Rooms', 'Rooms and upgrades']); tabs.classList.add('hasrooms'); }
    if (TRIP) TABS = [['stay', 'Your stay', 'Your stay'], ['about', 'Hotel and things to do', 'The hotel, the area and things to do']];
    tabs.innerHTML = TABS.map(function (t) { return '<button type="button" data-dt="' + t[0] + '" aria-label="' + t[2] + '">' + t[1] + '</button>'; }).join('');
    var KNOWN = ['compare', 'hotels', 'trip', 'weather', 'todo', 'extras', 'next'];
    Array.prototype.forEach.call(document.querySelectorAll('#app > section'), function (s) { if (KNOWN.indexOf(s.id) < 0 && !s.querySelector('.custom .ag')) s.classList.add('xsec'); });
    var hasMore = !!document.querySelector('.xsec');
    var hs = document.getElementById('hotels'); hs.parentNode.insertBefore(tabs, hs);
    var prog = document.createElement('div'); prog.className = 'dprog'; prog.id = 'dProg'; bar.insertBefore(prog, bar.firstChild);
    /* about the resort panel: the hotel's own write up, resort information and things to do */
    var about = document.createElement('div'); about.id = 'aboutR'; about.className = 'aboutr';
    var todo = document.getElementById('weather') || document.getElementById('todo'); if (todo) todo.parentNode.insertBefore(about, todo); else hs.parentNode.insertBefore(about, hs.nextSibling);
    var areaG = document.createElement('div'); areaG.id = 'areaG'; areaG.className = 'areag';
    var cg = document.querySelector('.custom .ag'), cgs = cg ? cg.closest('section') : null;
    if (cgs) { cgs.classList.add('areag'); areaG = cgs; }
    var anchor = document.getElementById('todo') || document.getElementById('weather') || about;
    if (!cgs || anchor) anchor.parentNode.insertBefore(areaG, anchor.nextSibling);
    var gtk = document.createElement('div'); gtk.id = 'goodToKnow'; gtk.className = 'areag gtk'; gtk.hidden = true; areaG.parentNode.insertBefore(gtk, areaG.nextSibling);

    /* cruise and stay quotes: an Itinerary tab built from hotels[].cruise and hotels[].stay.
       cruise: { title, ship, nights, dates, order ('cruise' first or 'stay' first), summary, plan: [[when, what, detail]],
                 days: [{ day, date, port, country, arrive, depart, sea, note, img }],
                 cabin: { name, deck, size, balcony, beds, bathroom, sleeps, text, imgs: [[url, caption]], plans: [[url, caption]] },
                 board: { name, items: [], extra },
                 shipText, shipFacts: [], shipImgs: [[url, caption]] }
       stay: { hotel, place, dates, nights, room, board, transfer, text, room_items: [], hotel_items: [], meals: [], imgs: [[url, caption]] } */
    function czStrip(list, cls) { return list && list.length ? '<div class="agstrip' + (cls ? ' ' + cls : '') + '">' + list.map(function (p) { return '<figure><img src="' + esc(img(p[0], 1200)) + '" alt="' + esc(p[1] || '') + '" loading="lazy">' + (p[1] ? '<figcaption>' + esc(p[1]) + '</figcaption>' : '') + '</figure>'; }).join('') + '</div>' : ''; }
    function czTiles(list) { list = list.filter(function (f) { return f && f[2]; }); return list.length ? '<div class="czf">' + list.map(function (f) { return '<div class="czt"><span class="czi" aria-hidden="true">' + f[0] + '</span><span><small>' + esc(f[1]) + '</small><b>' + esc(f[2]) + '</b></span></div>'; }).join('') + '</div>' : ''; }
    function czList(t, items) { return items && items.length ? '<div class="agb"><h4>' + esc(t) + '</h4><ul>' + items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul></div>' : ''; }
    function cruiseHtml(x) {
      var c = x.cruise, st = x.stay || {}, h = '';
      if (c.plan && c.plan.length) h += '<div class="czb"><h3>Your ' + esc(String(c.nightsTotal || '')) + (c.nightsTotal ? ' nights' : 'holiday') + ' in order</h3><p class="czs">' + esc(c.orderText || '') + '</p><div class="czsteps">' + c.plan.map(function (p, i) { return '<div class="czstep"><small>' + esc(p[0]) + '</small><b>' + esc(p[1]) + '</b><span>' + esc(p[2] || '') + '</span></div>'; }).join('') + '</div></div>';
      var cr = '<div class="czb"><span class="czpill">Your cruise</span><h3>' + esc(c.title) + '</h3><p class="czs">' + esc([c.ship, c.nights ? c.nights + ' nights' : '', c.dates].filter(Boolean).join(', ')) + '</p>'
        + (c.summary ? '<p>' + esc(c.summary) + '</p>' : '')
        + '<ol class="czdays">' + (c.days || []).map(function (d) {
            var tm = d.sea ? 'A day at sea' : [d.arrive ? 'Arrive ' + d.arrive : '', d.depart ? 'Depart ' + d.depart : ''].filter(Boolean).join(', ');
            return '<li class="czd' + (d.sea ? ' sea' : '') + '"><span class="czn"><small>Day</small><b>' + esc(String(d.day)) + '</b></span><div class="czc">' + (d.img ? '<img src="' + esc(img(d.img, 400)) + '" alt="' + esc(d.port) + '" loading="lazy">' : '') + '<div><span class="czdt">' + esc(d.date) + '</span><b class="czp">' + esc(d.port) + (d.country ? ', ' + esc(d.country) : '') + '</b>' + (tm ? '<span class="cztm">' + esc(tm) + '</span>' : '') + (d.note ? '<span class="czx">' + esc(d.note) + '</span>' : '') + '</div></div></li>';
          }).join('') + '</ol></div>';
      var cb = c.cabin || {};
      if (cb.name) cr += '<div class="czb"><span class="czpill">Included in your price</span><h3>Your cabin: ' + esc(cb.name) + '</h3><p class="czs">' + esc(c.ship || '') + '</p>' + czStrip(cb.imgs)
        + czTiles([['🛳️', 'Deck', cb.deck], ['📐', 'Cabin size', cb.size], ['🌅', 'Balcony', cb.balcony], ['🛏️', 'Beds', cb.beds], ['🚿', 'Bathroom', cb.bathroom], ['👥', 'Sleeps', cb.sleeps]])
        + (cb.text ? '<p>' + esc(cb.text) + '</p>' : '') + (cb.plans && cb.plans.length ? '<h4 class="czh4">Cabin layout and deck plan</h4>' + czStrip(cb.plans, 'czplan') : '') + '</div>';
      var bd = c.board || {};
      if (bd.items || c.shipFacts) cr += '<div class="czb"><span class="czpill">On board</span><h3>Your ship: ' + esc(c.ship || '') + '</h3>' + (c.shipText ? '<p class="czs" style="font-weight:500;color:inherit">' + esc(c.shipText) + '</p>' : '') + czStrip(c.shipImgs)
        + '<div class="aggrid">' + czList(bd.name || 'Included on board', bd.items) + czList('About the ship', c.shipFacts) + '</div>' + (bd.extra ? '<p class="czsm">' + esc(bd.extra) + '</p>' : '') + '</div>';
      var sy = '';
      if (st.hotel) sy = '<div class="czb"><span class="czpill">Your hotel stay</span><h3>' + esc(st.hotel) + '</h3><p class="czs">' + esc([st.place, st.dates].filter(Boolean).join(', ')) + '</p>' + czStrip(st.imgs)
        + czTiles([['📅', 'Dates', st.dates], ['🌙', 'Nights', st.nights], ['🛏️', 'Your room', st.room], ['🍽️', 'Board', st.board], ['🚌', 'Transfers', st.transfer]])
        + (st.text ? '<p>' + esc(st.text) + '</p>' : '') + '<div class="aggrid">' + czList('In your room', st.room_items) + czList('At the hotel', st.hotel_items) + czList('Meals', st.meals) + '</div></div>';
      return h + (c.order === 'stay' ? sy + cr : cr + sy);
    }
    var cruiseP = null;
    if (anyCruise) {
      cruiseP = document.createElement('div'); cruiseP.id = 'cruiseP'; cruiseP.className = 'cruisep custom';
      cruiseP.innerHTML = hotels.map(function (x) { return x.cruise ? '<div class="czw" data-cz="' + esc(x.id) + '">' + cruiseHtml(x) + '</div>' : ''; }).join('');
      hs.parentNode.insertBefore(cruiseP, hs.nextSibling);
    }
    /* ski holidays: a Ski tab built from hotels[].ski
       ski: { area, summary, top, bottom, resortAlt, km, blue, red, black, routes, lifts, glacier, snowmaking, season, slopes (distance from the hotel), bus,
              included: [[icon, title, detail]], notIncluded: [], snowNote, snowReport, pisteMap, liveLifts, facts: [], tips: [] } */
    function skiHtml(x) {
      var k = x.ski, h = '';
      if (k.included && k.included.length) h += '<div class="czb"><span class="czpill">Included in your price</span><h3>Your ski pack</h3>' + (k.packNote ? '<p class="czs">' + esc(k.packNote) + '</p>' : '')
        + czTiles(k.included.map(function (i) { return [i[0], i[1], i[2]]; }))
        + (k.notIncluded && k.notIncluded.length ? '<p class="czsm">Not included: ' + esc(k.notIncluded.join(', ')) + '.</p>' : '') + '</div>';
      var tot = (k.blue || 0) + (k.red || 0) + (k.black || 0) + (k.routes || 0);
      var bar = tot ? '<div class="skbar" aria-label="Pistes by difficulty">' + [['b', k.blue, 'Blue'], ['r', k.red, 'Red'], ['k', k.black, 'Black'], ['o', k.routes, 'Ski routes']].filter(function (p) { return p[1]; }).map(function (p) { return '<span class="sk' + p[0] + '" style="flex:' + p[1] + '"><b>' + p[1] + 'km</b> ' + p[2] + '</span>'; }).join('') + '</div>' : '';
      h += '<div class="czb"><span class="czpill">The skiing</span><h3>' + esc(k.area || '') + '</h3>' + (k.summary ? '<p>' + esc(k.summary) + '</p>' : '')
        + czTiles([['⛰️', 'Highest skiing', k.top], ['🏘️', 'Resort height', k.resortAlt], ['📏', 'Pistes', k.km], ['🚡', 'Lifts', k.lifts], ['🧊', 'Glacier', k.glacier], ['❄️', 'Snowmaking', k.snowmaking], ['🎿', 'To the slopes', k.slopes], ['🚌', 'Ski bus', k.bus]])
        + bar + (k.facts && k.facts.length ? czList('Good to know for skiers', k.facts) : '') + '</div>';
      var btns = [[k.snowReport, 'Live snow report'], [k.pisteMap, 'Piste map'], [k.liveLifts, 'Lifts and pistes open today']].filter(function (b) { return b[0]; });
      h += '<div class="czb"><span class="czpill">Snow</span><h3>Snow and conditions</h3>' + (k.snowNote ? '<p>' + esc(k.snowNote) + '</p>' : '')
        + (k.tips && k.tips.length ? czList('Jake’s tips', k.tips) : '')
        + (btns.length ? '<div class="gkbtns">' + btns.map(function (b) { return '<a class="btn btn-y gkbtn" href="' + esc(b[0]) + '" target="_blank" rel="noopener">' + esc(b[1]) + '</a>'; }).join('') + '</div><p class="czsm">These open the ski area’s own official pages, so you can check the snow, the piste map and which lifts are open right up until you fly.</p>' : '') + '</div>';
      return h;
    }
    var skiP = null;
    if (anySki) {
      skiP = document.createElement('div'); skiP.id = 'skiP'; skiP.className = 'cruisep custom';
      skiP.innerHTML = hotels.map(function (x) { return x.ski ? '<div class="czw" data-sk="' + esc(x.id) + '">' + skiHtml(x) + '</div>' : ''; }).join('');
      hs.parentNode.insertBefore(skiP, hs.nextSibling);
    }
    /* rooms tab built from hotels[].roomChoice: the room in the price, then each upgrade with photos, an overview and a button that ticks its extra */
    var roomsP = null;
    function roomExtra(id) { return extras.filter(function (e) { return e.id === id; })[0]; }
    function roomsHtml(x) {
      var rc = x.roomChoice, opts = (rc.options || []).filter(function (o) { return roomExtra(o.extra); });
      var card = function (o, e) {
        return '<div class="czb rmc" data-rmc="' + esc(e ? e.id : '') + '"><span class="czpill">' + (e ? 'Upgrade' : 'Included in your price') + '</span><h3>' + esc(o.name) + '</h3>'
          + '<p class="czs">' + (e ? fmt(xTotal(e, x)) + ' extra' + (e.unit ? ' ' + esc(e.unit) : '') : 'No extra to pay') + '</p>' + czStrip(o.imgs)
          + '<p>' + esc(o.text) + '</p>' + (o.facts && o.facts.length ? '<div class="feat">' + o.facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' : '')
          + '<div class="rmf"><span class="rmt">Holiday total with this room <b>' + fmt(Math.round((x.total + (e ? xTotal(e, x) : 0)) * 100) / 100) + '</b></span><button type="button" class="btn btn-y rmb" data-rmpick="' + esc(e ? e.id : '') + '" data-rmh="' + esc(x.id) + '" aria-pressed="false">Choose this room</button></div></div>';
      };
      return '<div class="rmi"><h2 class="h2">' + esc(rc.title || 'Choose your room') + '</h2>' + (rc.intro ? '<p class="intro">' + esc(rc.intro) + '</p>' : '') + '</div>'
        + (rc.base ? card(rc.base, null) : '') + opts.map(function (o) { return card(o, roomExtra(o.extra)); }).join('') + (rc.note ? '<p class="small">' + esc(rc.note) + '</p>' : '');
    }
    function roomsSync() {
      if (!roomsP) return;
      hotels.forEach(function (x) {
        if (!x.roomChoice) return;
        var cur = ''; (x.roomChoice.options || []).forEach(function (o) { if (sel[o.extra]) cur = o.extra; });
        Array.prototype.forEach.call(roomsP.querySelectorAll('[data-rmh="' + x.id + '"]'), function (b) {
          var on = b.dataset.rmpick === cur; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Your room' : 'Choose this room';
          b.closest('.rmc').classList.toggle('on', on);
        });
      });
    }
    if (anyRooms) {
      roomsP = document.createElement('div'); roomsP.id = 'roomsP'; roomsP.className = 'cruisep custom';
      roomsP.innerHTML = hotels.map(function (x) { return x.roomChoice ? '<div class="czw" data-rm-hotel="' + esc(x.id) + '">' + roomsHtml(x) + '</div>' : ''; }).join('');
      hs.parentNode.insertBefore(roomsP, hs.nextSibling);
      roomsP.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rmpick]'); if (!b) return;
        var x = hotels.filter(function (h) { return h.id === b.dataset.rmh; })[0], want = b.dataset.rmpick;
        x.roomChoice.options.forEach(function (o) {
          var c = document.querySelector('[data-x="' + o.extra + '"]'); if (!c || c.checked === (o.extra === want)) return;
          c.checked = o.extra === want; c.dispatchEvent(new Event('change', { bubbles: true }));
        });
        roomsSync();
      });
      document.addEventListener('taj-calc', roomsSync); roomsSync();
    }
    function has(id) { var s = document.getElementById(id); return !!s && !s.hidden; }

    /* useful facts by country (new quotes switch this on with "travelFacts" in the quote data) */
    var CF = {
      bulgaria: ['Bulgaria', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Bulgarian, English is widely spoken in resorts', 'bulgaria'],
      spain: ['Spain', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Spanish', 'spain'],
      portugal: ['Portugal', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Portuguese', 'portugal'],
      greece: ['Greece', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Greek', 'greece'],
      turkey: ['Turkey', 'Turkish lira (TRY)', 'Type C and F, 230V', 'Right', 'Turkish', 'turkey'],
      cyprus: ['Cyprus', 'Euro (€)', 'UK style Type G, 240V', 'Left', 'Greek and Turkish, English is widely spoken', 'cyprus'],
      malta: ['Malta', 'Euro (€)', 'UK style Type G, 230V', 'Left', 'Maltese and English', 'malta'],
      poland: ['Poland', 'Polish zloty (PLN)', 'Type C and E, 230V', 'Right', 'Polish, English is widely spoken in Krakow', 'poland'],
      czech: ['Czech Republic', 'Czech koruna (CZK)', 'Type E, 230V', 'Right', 'Czech, English is widely spoken in Prague', 'czech-republic'],
      italy: ['Italy', 'Euro (€)', 'Type C, F and L, 230V', 'Right', 'Italian', 'italy'],
      france: ['France', 'Euro (€)', 'Type C and E, 230V', 'Right', 'French', 'france'],
      croatia: ['Croatia', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Croatian', 'croatia'],
      montenegro: ['Montenegro', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Montenegrin', 'montenegro'],
      andorra: ['Andorra', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Catalan, with Spanish and French widely spoken', 'andorra'],
      netherlands: ['the Netherlands', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Dutch, English is widely spoken', 'netherlands'],
      belgium: ['Belgium', 'Euro (€)', 'Type C and E, 230V', 'Right', 'Dutch, French and German', 'belgium'],
      germany: ['Germany', 'Euro (€)', 'Type C and F, 230V', 'Right', 'German', 'germany'],
      austria: ['Austria', 'Euro (€)', 'Type C and F, 230V', 'Right', 'German', 'austria'],
      finland: ['Finland', 'Euro (€)', 'Type C and F, 230V', 'Right', 'Finnish and Swedish', 'finland'],
      switzerland: ['Switzerland', 'Swiss franc (CHF)', 'Type C and J, 230V', 'Right', 'German, French and Italian', 'switzerland'],
      norway: ['Norway', 'Norwegian krone (NOK)', 'Type C and F, 230V', 'Right', 'Norwegian', 'norway'],
      iceland: ['Iceland', 'Icelandic krona (ISK)', 'Type C and F, 230V', 'Right', 'Icelandic', 'iceland'],
      tunisia: ['Tunisia', 'Tunisian dinar (TND)', 'Type C and E, 230V', 'Right', 'Arabic, with French widely spoken', 'tunisia'],
      egypt: ['Egypt', 'Egyptian pound (EGP)', 'Type C and F, 220V', 'Right', 'Arabic', 'egypt'],
      morocco: ['Morocco', 'Moroccan dirham (MAD)', 'Type C and E, 220V', 'Right', 'Arabic and Berber, with French widely spoken', 'morocco'],
      maldives: ['the Maldives', 'Maldivian rufiyaa (MVR), US dollars are widely accepted at resorts', 'UK style Type G is common, some Type D, 230V', 'Left', 'Dhivehi, English is widely spoken at resorts', 'maldives'],
      'dominican republic': ['the Dominican Republic', 'Dominican peso (DOP), US dollars are widely accepted at resorts', 'Type A and B (US style), 110V', 'Right', 'Spanish', 'dominican-republic'],
      mexico: ['Mexico', 'Mexican peso (MXN)', 'Type A and B (US style), 127V', 'Right', 'Spanish', 'mexico'],
      usa: ['the USA', 'US dollar (USD)', 'Type A and B (US style), 120V', 'Right', 'English', 'usa'],
      canada: ['Canada', 'Canadian dollar (CAD)', 'Type A and B (US style), 120V', 'Right', 'English and French', 'canada'],
      uae: ['the United Arab Emirates', 'UAE dirham (AED)', 'UK style Type G, 230V', 'Right', 'Arabic, English is widely spoken', 'united-arab-emirates'],
      oman: ['Oman', 'Omani rial (OMR), UAE dirhams are often accepted in Musandam', 'UK style Type G, 240V', 'Right', 'Arabic, English is widely spoken in hotels', 'oman'],
      thailand: ['Thailand', 'Thai baht (THB)', 'Type A, B, C and O, 230V', 'Left', 'Thai', 'thailand'],
      indonesia: ['Indonesia', 'Indonesian rupiah (IDR)', 'Type C and F, 230V', 'Left', 'Indonesian', 'indonesia'],
      malaysia: ['Malaysia', 'Malaysian ringgit (MYR)', 'UK style Type G, 240V', 'Left', 'Malay, English is widely spoken', 'malaysia'],
      singapore: ['Singapore', 'Singapore dollar (SGD)', 'UK style Type G, 230V', 'Left', 'English, Malay, Mandarin and Tamil', 'singapore'],
      japan: ['Japan', 'Japanese yen (JPY)', 'Type A and B (US style), 100V', 'Left', 'Japanese', 'japan'],
      jamaica: ['Jamaica', 'Jamaican dollar (JMD)', 'Type A and B (US style), 110V', 'Left', 'English', 'jamaica'],
      barbados: ['Barbados', 'Barbados dollar (BBD)', 'Type A and B (US style), 115V', 'Left', 'English', 'barbados'],
      australia: ['Australia', 'Australian dollar (AUD)', 'Type I, 230V', 'Left', 'English', 'australia'],
      'new zealand': ['New Zealand', 'New Zealand dollar (NZD)', 'Type I, 230V', 'Left', 'English and Maori', 'new-zealand'],
      mauritius: ['Mauritius', 'Mauritian rupee (MUR)', 'Type C and G, 230V', 'Left', 'English, French and Creole', 'mauritius'],
      seychelles: ['the Seychelles', 'Seychelles rupee (SCR)', 'UK style Type G, 240V', 'Left', 'Creole, English and French', 'seychelles'],
      kenya: ['Kenya', 'Kenyan shilling (KES)', 'UK style Type G, 240V', 'Left', 'English and Swahili', 'kenya'],
      tanzania: ['Tanzania', 'Tanzanian shilling (TZS)', 'Type D and G, 230V', 'Left', 'Swahili and English', 'tanzania'],
      'south africa': ['South Africa', 'South African rand (ZAR)', 'Type M and N, 230V', 'Left', 'English and several other national languages', 'south-africa'],
      'cape verde': ['Cape Verde', 'Cape Verdean escudo (CVE)', 'Type C and F, 230V', 'Right', 'Portuguese and Creole', 'cape-verde'],
      'antigua and barbuda': ['Antigua', 'Eastern Caribbean dollar (XCD), US dollars are widely accepted', 'Type A and B (US style), mostly 110V', 'Left', 'English', 'antigua-and-barbuda'],
      'sri lanka': ['Sri Lanka', 'Sri Lankan rupee (LKR)', 'Type D, G and M, 230V', 'Left', 'Sinhala and Tamil, English is widely spoken', 'sri-lanka'],
      india: ['India', 'Indian rupee (INR)', 'Type C, D and M, 230V', 'Left', 'Hindi and English', 'india']
    };
    /* extra facts: [time vs UK, tap water, tipping, emergency number] */
    var CF2 = {
      bulgaria: ['Usually 2 hours ahead of the UK', 'Safe to drink in most places, though bottled is widely preferred', 'Around 10% in restaurants for good service', '112'],
      spain: ['Usually 1 hour ahead of the UK (mainland and islands except the Canaries, which match the UK)', 'Safe to drink, though many visitors prefer bottled for taste', 'Not expected. Rounding up or 5 to 10% for great service is appreciated', '112'],
      portugal: ['Same time as the UK (the Azores are 1 hour behind)', 'Safe to drink, though many visitors prefer bottled', 'Not expected. Rounding up or about 5 to 10% in restaurants', '112'],
      greece: ['Usually 2 hours ahead of the UK', 'Safe in most places, but bottled is widely preferred on the islands', 'Round up or leave 5 to 10% in restaurants', '112'],
      turkey: ['Usually 2 hours ahead of the UK', 'Bottled water is recommended', 'Around 10% in restaurants is customary, and small tips for hotel staff', '112'],
      cyprus: ['Usually 2 hours ahead of the UK', 'Safe to drink, though many prefer bottled', 'Around 10% in restaurants if service is not included', '112'],
      malta: ['Usually 1 hour ahead of the UK', 'Safe to drink but bottled is popular for taste', 'Around 10% in restaurants for good service', '112'],
      italy: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Not expected. Round up or leave a few euros, and check for a cover charge (coperto)', '112'],
      france: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Service is included, so a little extra is optional', '112'],
      croatia: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Round up or about 10% in restaurants', '112'],
      montenegro: ['Usually 1 hour ahead of the UK', 'Bottled water is recommended', 'Around 10% in restaurants', '112'],
      netherlands: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Round up or about 5 to 10% for good service', '112'],
      belgium: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Service is included, so tipping is optional', '112'],
      germany: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Round up or about 5 to 10% in restaurants', '112'],
      austria: ['Usually 1 hour ahead of the UK', 'Safe to drink, and excellent in the mountains', 'Round up or about 5 to 10% in restaurants', '112'],
      finland: ['Usually 2 hours ahead of the UK', 'Safe to drink', 'Not expected', '112'],
      switzerland: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Service is included, so rounding up is enough', '112'],
      norway: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Service is included, rounding up is enough', '112'],
      iceland: ['Same time as the UK all year', 'Safe to drink and very good', 'Not expected', '112'],
      usa: ['Between 5 and 8 hours behind the UK depending on the state', 'Safe to drink', 'Expected. Around 18 to 20% in restaurants and bars, and a few dollars for hotel and taxi staff', '911'],
      canada: ['Between 3.5 and 8 hours behind the UK depending on the province', 'Safe to drink', 'Expected. Around 15 to 20% in restaurants', '911'],
      mexico: ['Usually 6 hours behind the UK in most resort areas', 'Bottled water only', 'Around 10 to 15% in restaurants, and small tips for resort staff', '911'],
      'dominican republic': ['Usually 4 or 5 hours behind the UK', 'Bottled water only', 'Around 10% is often added, with small extra tips for staff appreciated', '911'],
      uae: ['4 hours ahead of the UK in summer and 4 hours ahead in winter, so usually 3 to 4 hours', 'Safe to drink, though bottled is common', 'Around 10 to 15% if service is not included', '999'],
      oman: ['4 hours ahead of the UK in winter and 3 hours in the UK summer', 'Bottled water is recommended', 'Around 10% if service is not included', '9999'],
      thailand: ['6 or 7 hours ahead of the UK', 'Bottled water only', 'Not expected, but small tips are appreciated', ''],
      japan: ['8 or 9 hours ahead of the UK', 'Safe to drink', 'Not expected and can cause confusion, so do not tip', '110 police, 119 ambulance'],
      malaysia: ['7 or 8 hours ahead of the UK', 'Bottled water is recommended', 'Not expected, a service charge is often added', '999'],
      singapore: ['7 or 8 hours ahead of the UK', 'Safe to drink', 'Not expected, a 10% service charge is usually added', '999 police, 995 ambulance'],
      australia: ['Between 8 and 11 hours ahead of the UK depending on the state', 'Safe to drink', 'Not expected, but a small tip for great service is welcome', '000'],
      'new zealand': ['Usually 11 to 13 hours ahead of the UK', 'Safe to drink', 'Not expected', '111'],
      barbados: ['Usually 4 or 5 hours behind the UK', 'Safe to drink', 'A 10% service charge is often added, otherwise leave around 10 to 15%', ''],
      jamaica: ['Usually 5 hours behind the UK', 'Bottled water is recommended', 'Around 10 to 15% if service is not included', ''],
      maldives: ['Usually 4 or 5 hours ahead of the UK', 'Resorts provide safe drinking water, usually bottled or filtered', 'A service charge is usually added, small tips for staff are appreciated', ''],
      egypt: ['Usually 1 or 2 hours ahead of the UK', 'Bottled water only', 'Tipping (baksheesh) is expected for most services, so carry small notes', ''],
      morocco: ['Usually 0 or 1 hour from the UK, check at the time of travel', 'Bottled water only', 'Around 10% in restaurants and small tips for guides and porters', ''],
      tunisia: ['Usually 1 hour ahead of the UK', 'Bottled water only', 'Around 10% in restaurants, small tips for hotel staff', ''],
      mauritius: ['3 or 4 hours ahead of the UK', 'Safe in most places, bottled is common', 'Not expected, but appreciated', '112'],
      seychelles: ['4 hours ahead of the UK', 'Safe to drink', 'Not expected, a service charge is often added', ''],
      kenya: ['Usually 2 or 3 hours ahead of the UK', 'Bottled water only', 'Tips are expected for guides and drivers on safari', '999'],
      tanzania: ['Usually 2 or 3 hours ahead of the UK', 'Bottled water only', 'Tips are expected for guides and drivers on safari', ''],
      'south africa': ['Usually 1 or 2 hours ahead of the UK', 'Safe in most cities, bottled is common elsewhere', 'Around 10 to 15% in restaurants, and tips for guides and fuel attendants', ''],
      'cape verde': ['Usually 1 hour behind the UK', 'Bottled water only', 'Around 10% in restaurants', ''],
      'antigua and barbuda': ['4 hours behind the UK in winter and 5 hours in the UK summer', 'Bottled water is recommended', 'A 10% service charge is often added, a little extra for great service is appreciated', '911'],
      'sri lanka': ['Usually 4 or 5 hours ahead of the UK', 'Bottled water only', 'Around 10% if no service charge is added', '119'],
      india: ['Usually 4.5 or 5.5 hours ahead of the UK', 'Bottled water only', 'Around 10% in restaurants, and tips for drivers and guides', '112'],
      indonesia: ['Between 6 and 8 hours ahead of the UK, depending on the island', 'Bottled water only', 'Around 10% if service is not included', ''],
      andorra: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Not expected, round up in restaurants', '112'],
      poland: ['Usually 1 hour ahead of the UK', 'Safe to drink, though many visitors prefer bottled for taste', 'Around 10% in restaurants for good service', '112'],
      czech: ['Usually 1 hour ahead of the UK', 'Safe to drink', 'Around 10% in restaurants for good service, check the bill as some add it already', '112']
    };
    var GHIC = { bulgaria: 1, czech: 1, poland: 1, spain: 1, portugal: 1, greece: 1, cyprus: 1, malta: 1, italy: 1, france: 1, croatia: 1, netherlands: 1, belgium: 1, germany: 1, austria: 1, finland: 1, switzerland: 1, norway: 1, iceland: 1 };
    var CF_ALIAS = { antigua: 'antigua and barbuda', barbuda: 'antigua and barbuda', 'czech republic': 'czech', czechia: 'czech', prague: 'czech', 'united states': 'usa', 'united states of america': 'usa', us: 'usa', america: 'usa', florida: 'usa', california: 'usa', 'new jersey': 'usa', 'new york': 'usa', orlando: 'usa', 'las vegas': 'usa', nevada: 'usa', hawaii: 'usa', madeira: 'portugal', azores: 'portugal', algarve: 'portugal', tenerife: 'spain', lanzarote: 'spain', fuerteventura: 'spain', 'gran canaria': 'spain', 'canary islands': 'spain', mallorca: 'spain', majorca: 'spain', menorca: 'spain', ibiza: 'spain', 'costa del sol': 'spain', crete: 'greece', rhodes: 'greece', corfu: 'greece', kos: 'greece', zante: 'greece', zakynthos: 'greece', santorini: 'greece', bali: 'indonesia', 'united arab emirates': 'uae', dubai: 'uae', 'abu dhabi': 'uae', musandam: 'oman', 'zighy bay': 'oman', 'sultanate of oman': 'oman', 'the maldives': 'maldives', 'the netherlands': 'netherlands', 'the usa': 'usa', cabo: 'mexico', cancun: 'mexico' };
    function cfFor(x) {
      var raw = String((x && x.country) || '').toLowerCase().trim(), k = CF_ALIAS[raw] || raw;
      if (!CF[k]) { var a = String((x && x.area) || '').toLowerCase(); for (var n in CF_ALIAS) if (a.indexOf(n) > -1) { k = CF_ALIAS[n]; break; } }
      return CF[k] ? { k: k, d: CF[k] } : null;
    }
    function travelFactsHtml(x) {
      var T = BASE.travelFacts; if (T === false) return ''; if (!T) T = {};
      var c = cfFor(x), o = (T === true ? {} : T), by = (o.byCountry && ((c && o.byCountry[c.k]) || o.byCountry[x.country])) || {};
      var d = c ? { place: c.d[0], currency: c.d[1], plug: c.d[2], drive: c.d[3], language: c.d[4], fcdo: c.d[5] } : {}; var c2 = c && CF2[c.k]; if (c2) { d.time = c2[0]; d.water = c2[1]; d.tip = c2[2]; d.emergency = c2[3]; } if (c) d.health = GHIC[c.k] ? 'Take your free UK GHIC card for state healthcare, and still have travel insurance with medical cover.' : 'Travel insurance with medical cover is essential. Check your policy covers any activities you plan to do.';
      ['place', 'currency', 'plug', 'drive', 'language', 'time', 'water', 'tip', 'emergency', 'health', 'fcdo', 'entry', 'extra'].forEach(function (f) { if (o[f] != null) d[f] = o[f]; if (by[f] != null) d[f] = by[f]; });
      if (!d.place) d.place = x.country || 'your destination';
      var tile = function (ic, t, v) { return v ? '<div class="gk"><span class="gki" aria-hidden="true">' + ic + '</span><div><b>' + esc(t) + '</b><span>' + esc(v) + '</span></div></div>' : ''; };
      var h = '<div class="ag"><h3>Good to know before you go</h3><div class="agh">' + esc(d.place) + '</div><div class="gkgrid">'
        + tile('💱', 'Currency', d.currency) + tile('🔌', 'Plugs and voltage', d.plug) + tile('🚗', 'Drives on the', d.drive) + tile('🗣️', 'Language', d.language) + tile('⏰', 'Time difference', d.time) + tile('🚰', 'Tap water', d.water) + tile('💝', 'Tipping', d.tip) + tile('🆘', 'Emergency number', d.emergency) + tile('🩺', 'Healthcare', d.health) + '</div>'
        + (d.extra && d.extra.length ? '<div class="gkgrid">' + d.extra.map(function (e) { return tile('ℹ️', e[0], e[1]); }).join('') + '</div>' : '')
        + (d.entry ? '<div class="agb safe gkent"><h4>Entry requirements</h4><p>' + esc(d.entry) + '</p></div>' : '');
      if (d.fcdo) { var fb = 'https://www.gov.uk/foreign-travel-advice/' + encodeURIComponent(d.fcdo); h += '<div class="gkbtns"><a class="btn btn-y gkbtn" href="' + fb + '/entry-requirements" target="_blank" rel="noopener">Entry requirements on GOV.UK</a><a class="btn btn-y gkbtn" href="' + fb + '" target="_blank" rel="noopener">Current travel advice on GOV.UK</a></div>'; }
      return h + '</div>';
    }
    /* ski quotes: hotels[].ski = { resort, altitude, area, pistes, lifts, beginners, slopes, liftPass: {name, days, included}, hire: {items, days, included}, tuition, snow }
       shown at the top of About this holiday. Quotes without ski are unchanged. */
    function skiHtml(x) {
      var k = x.ski; if (!k) return '';
      var inc = function (o) { return o && o.included === false ? 'Optional' : 'Included in your price'; };
      var h = '<div class="agb skib"><h3>' + esc(k.packTitle || 'Your snowboard package') + '</h3>'
        + czTiles([['🏔️', 'Resort', k.resort], ['⛰️', 'Altitude', k.altitude], ['🗺️', 'Ski area', k.area], ['🎿', 'Pistes', k.pistes], ['🚡', 'Lifts', k.lifts], ['🏂', 'Getting to the slopes', k.slopes]]);
      var items = [];
      if (k.liftPass) items.push('<li><b>Lift pass:</b> ' + esc(k.liftPass.name) + (k.liftPass.days ? ', ' + esc(k.liftPass.days) : '') + '. ' + inc(k.liftPass) + '</li>');
      if (k.hire) items.push('<li><b>Equipment hire:</b> ' + esc(k.hire.items) + (k.hire.days ? ', ' + esc(k.hire.days) : '') + '. ' + inc(k.hire) + '</li>');
      if (k.tuition) items.push('<li><b>Lessons:</b> ' + esc(k.tuition) + '</li>');
      if (items.length) h += '<ul class="skil">' + items.join('') + '</ul>';
      if (k.beginners) h += '<p>' + esc(k.beginners) + '</p>';
      if (k.snow) h += '<p class="czs">' + esc(k.snow) + '</p>';
      return h + '</div>';
    }
    function aboutHtml(x) {
      var bs = x.variantOf ? hotel(x.variantOf) : null, r = x.resort || (bs && bs.resort) || {}, h = skiHtml(x) + '<div class="abt"><h3>About ' + esc(String(x.name).replace(/,\s*\d+ nights from.*$/, '')) + '</h3><p>' + esc(x.about || (bs && bs.about) || x.why || '') + '</p>';
      if (x.feats && x.feats.length) h += '<div class="feat">' + x.feats.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>';
      if (x.rooms) h += '<div class="pkgr"><b>Your room</b><span>' + esc(x.rooms) + (x.board ? ', ' + esc(x.board) : '') + '</span></div>';
      if (TRIP && x.fees) h += '<div class="pkgr"><b>Local taxes</b><span>' + x.fees.map(esc).join('. ') + '. These are estimates and subject to change.</span></div>';
      return h + '</div>';
    }
    function render() {
      sync();
      var isOpt = view >= 2 && view <= N + 1, isPrice = !!TRIP && view === N + 2;
      if (isPrice) tab = 'pay';
      body.setAttribute('data-v', view === 0 ? 'welcome' : view === 1 ? 'glance' : isOpt || isPrice ? 'opt' : 'final');
      tabs.hidden = isPrice;
      body.setAttribute('data-tab', tab);
      if (isOpt) {
        var art = A()[view - 2], x = hotels[hIndex(art)];
        A().forEach(function (a, i) { a.hidden = i !== view - 2; });
        hIdx = hIndex(art); var c = document.getElementById('cHotel'); if (c) c.value = String(hIdx); calc();
        about.innerHTML = aboutHtml(x);
        if (!cgs) { var rs = x.resort || (x.variantOf && hotel(x.variantOf) ? hotel(x.variantOf).resort : null); areaG.innerHTML = areaGuideHtml(rs && rs.town ? areaGuideFromResort(x, rs) : areaGuideFor(x.variantOf && hotel(x.variantOf) ? hotel(x.variantOf) : x)); areaG.hidden = !areaG.innerHTML; }
        gtk.innerHTML = travelFactsHtml(x); gtk.hidden = !gtk.innerHTML || (!!TRIP && x !== hotels[0]);
        var wsec = document.getElementById('weather'); if (wsec) wsec.classList.toggle('wxnone', !document.querySelector('#wxList > *:not([hidden])'));
        /* custom area guides: show only the one for this option's hotel (hotel areaId, or its id) */
        var akey = 'ag-' + (x.areaId || x.variantOf || x.id), ags = document.querySelectorAll('.custom .ag[id^="ag-"]'), hit = !!document.getElementById(akey);
        Array.prototype.forEach.call(ags, function (g) { g.hidden = hit && g.id !== akey; });
        Array.prototype.forEach.call(document.querySelectorAll('.custom .agjump'), function (j) { j.hidden = hit; });
        var lk = art.querySelector('.links'), mb = art.querySelector('[data-tog=more]'); if (lk && mb && mb.parentNode !== lk) lk.appendChild(mb);
        wxPlaces.forEach(function (w) { var el = document.querySelector('[data-wx="' + w.key.replace(/"/g, '') + '"]'); if (el) el.hidden = w.hotels.indexOf(x.name) < 0; });
        /* other dates grouped by hotel: only show this option's own dates, and hide the section when it has none */
        var dsec = document.getElementById('dates');
        if (dsec) {
          var dgs = dsec.querySelectorAll('[data-dgrp]'), dgrouped = Array.prototype.some.call(dgs, function (g) { return !!g.getAttribute('data-dgrp'); });
          if (dgrouped) {
            var dany = false;
            Array.prototype.forEach.call(dgs, function (g) { var on = g.getAttribute('data-dgrp') === x.id; g.hidden = !on; if (on) dany = true; });
            dsec.hidden = !dany;
            var dct = dsec.querySelector('.ctrl'); if (dct) dct.hidden = true;
          }
        }
        /* custom sections can belong to some options only (sections[].hotels): show them only on those options */
        Array.prototype.forEach.call(document.querySelectorAll('#app > section[data-hotels]'), function (sx) { sx.hidden = (' ' + sx.getAttribute('data-hotels') + ' ').indexOf(' ' + x.id + ' ') < 0; });
        var moreNow = hasMore && Array.prototype.some.call(document.querySelectorAll('.xsec'), function (s) { return !s.hidden; });
        var avail = { stay: true, rooms: !!x.roomChoice, cruise: !!x.cruise, ski: !!x.ski, about: !Q.flightsOnly, extras: has('extras'), more: moreNow, pay: true };
        if (TRIP) avail = { stay: true, about: true };
        if (skiP) Array.prototype.forEach.call(skiP.children, function (sk) { sk.hidden = sk.getAttribute('data-sk') !== x.id; });
        if (roomsP) Array.prototype.forEach.call(roomsP.children, function (rm) { rm.hidden = rm.getAttribute('data-rm-hotel') !== x.id; });
        if (cruiseP) Array.prototype.forEach.call(cruiseP.children, function (cz) { cz.hidden = cz.getAttribute('data-cz') !== x.id; });
        Array.prototype.forEach.call(document.querySelectorAll('#todo .areacard[data-hotels]'), function (c) { c.hidden = (' ' + c.getAttribute('data-hotels') + ' ').indexOf(' ' + x.id + ' ') < 0; });
        if (typeof evenTodo === 'function') evenTodo();
        if (!avail[tab]) tab = 'stay'; body.setAttribute('data-tab', tab);
        Array.prototype.forEach.call(tabs.children, function (b) { b.hidden = !avail[b.dataset.dt]; b.classList.toggle('on', b.dataset.dt === tab); });
      }
      prog.innerHTML = Array.apply(null, Array(LAST + 1)).map(function (_, i) { return '<i class="' + (i === view ? 'on' : i < view ? 'done' : '') + '" data-go="' + i + '"></i>'; }).join('');
      var back = document.getElementById('dBack'), next = document.getElementById('dNext'), mid = document.getElementById('dMid');
      back.hidden = view === 0; next.hidden = view === LAST;
      back.innerHTML = '&#8249; ' + (view === 1 ? 'Welcome' : view === 2 ? 'All options' : view === LAST ? 'Options' : view === 0 ? '' : 'Option ' + (view - 2));
      next.innerHTML = (view === 0 ? (N === 1 ? 'See your holiday' : 'See your options') : view === 1 ? 'Option 1' : view === N + 1 ? 'Decide' : 'Option ' + (view - 0)) + ' &#8250;';
      mid.textContent = view === 0 ? '' : view === 1 ? 'At a glance' : view === LAST ? '' : (N === 1 ? 'Your holiday' : 'Option ' + (view - 1) + ' of ' + N);
      if (FAM) {
        var fl = function (i) { return esc(A()[i] && hotels[hIndex(A()[i])] ? hotels[hIndex(A()[i])].optionLabel : ''); };
        back.innerHTML = '&#8249; ' + (view <= 1 ? 'Welcome' : view === 2 ? 'Everyone' : 'Back');
        next.innerHTML = (view === 0 ? 'See your trip' : view <= N ? fl(view - 1) : 'Next steps') + ' &#8250;';
        mid.textContent = view === 0 || view === LAST ? '' : view === 1 ? 'At a glance' : 'Family ' + (view - 1) + ' of ' + N;
      }
      if (TRIP) {
        var pl = function (i) { return esc(hotels[i].place || hotels[i].area); };
        back.innerHTML = '&#8249; ' + (view <= 1 ? 'Welcome' : view === 2 ? 'Your trip' : view === LAST ? 'Price' : pl(view - 3));
        next.innerHTML = (view === 0 ? 'See your trip' : view <= N ? pl(view - 1) : view === N + 1 ? 'Price' : 'Decide') + ' &#8250;';
        mid.textContent = view === 0 || view === LAST ? '' : view === 1 ? 'At a glance' : isPrice ? 'Your price' : hotels[view - 2].nights;
      }
    }
    /* make the photo as big as the screen allows so the whole card fits above the bottom bar */
    function fitPhoto() {
      if (view < 2 || view > N + 1 || tab !== 'stay') return;
      var art = A()[view - 2]; if (!art) return; var im = art.querySelector('.track img'); if (!im) return;
      art.style.setProperty('--ph', '150px');
      var top = art.getBoundingClientRect().top + window.scrollY - window.scrollY, avail = bar.getBoundingClientRect().top - top - 10;
      var rest = art.getBoundingClientRect().height - art.querySelector('.slider').getBoundingClientRect().height;
      art.style.setProperty('--ph', Math.max(150, Math.min(340, Math.floor(avail - rest))) + 'px');
    }
    window.addEventListener('resize', fitPhoto);
    /* keep the bottom bar on the visible screen when the browser bars hide */
    function dockBar() {
      var vv = window.visualViewport; if (!vv) return;
      var d = Math.round(vv.offsetTop + vv.height - document.documentElement.clientHeight);
      bar.style.transform = Math.abs(d) > 2 ? 'translateY(' + d + 'px)' : '';
    }
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', dockBar); window.visualViewport.addEventListener('scroll', dockBar); }
    window.addEventListener('scroll', dockBar, { passive: true }); window.addEventListener('resize', dockBar);
    setTimeout(dockBar, 300);
    /* open like an app when saved to the home screen */
    (function () {
      function meta(n, c) { if (document.querySelector('meta[name="' + n + '"]')) return; var m = document.createElement('meta'); m.name = n; m.content = c; document.head.appendChild(m); }
      meta('apple-mobile-web-app-capable', 'yes'); meta('mobile-web-app-capable', 'yes'); meta('apple-mobile-web-app-status-bar-style', 'black-translucent'); meta('apple-mobile-web-app-title', 'Your holiday quote'); meta('theme-color', '#004AAD');
      var vp = document.querySelector('meta[name="viewport"]'); if (vp && vp.content.indexOf('viewport-fit') < 0) vp.content += ', viewport-fit=cover';
      try {
        if (!document.querySelector('link[rel="manifest"]')) {
          var mf = { name: (Q.title || 'Your holiday quote'), short_name: 'Holiday quote', start_url: location.href.split('#')[0], scope: location.origin + '/', display: 'standalone', background_color: '#004AAD', theme_color: '#004AAD' };
          var l = document.createElement('link'); l.rel = 'manifest'; l.href = URL.createObjectURL(new Blob([JSON.stringify(mf)], { type: 'application/manifest+json' })); document.head.appendChild(l);
        }
      } catch (e) {}
    })();
    /* things to do: two columns on desktop, so show an even number (the last one drops out if the count is odd) */
    function evenTodo() {
      var cs = Array.prototype.filter.call(document.querySelectorAll('#todo .areacard'), function (c) { return !c.hidden; }), wide = window.innerWidth > 900;
      Array.prototype.forEach.call(cs, function (c) { c.classList.remove('evenhide'); });
      if (wide && cs.length % 2) cs[cs.length - 1].classList.add('evenhide');
    }
    window.addEventListener('resize', evenTodo); evenTodo();
    var stage = document.getElementById('app');
    function go(v, dir) {
      v = Math.max(0, Math.min(LAST, v)); dir = dir || (v > view ? 1 : -1);
      if (v === 1 && N === 1) v = dir > 0 ? 2 : 0; view = v; tab = 'stay';
      stage.classList.remove('dgor', 'dgol'); void stage.offsetWidth; stage.classList.add(dir > 0 ? 'dgor' : 'dgol');
      render(); window.scrollTo(0, 0); fitPhoto();
    }
    function setTab(t) { tab = t; render(); window.scrollTo(0, 0); fitPhoto(); }
    document.getElementById('dBack').addEventListener('click', function () { go(view - 1); });
    document.getElementById('dNext').addEventListener('click', function () { go(view + 1); });
    tabs.addEventListener('click', function (e) { var b = e.target.closest('[data-dt]'); if (b) setTab(b.dataset.dt); });
    prog.addEventListener('click', function (e) { var d = e.target.closest('[data-go]'); if (d) go(Number(d.dataset.go)); });
    var toast = document.createElement('div'); toast.id = 'dtoast'; toast.hidden = true; document.body.appendChild(toast); var toastT = null;
    /* a note on the enquiry when the customer removes an option (sent a few seconds later, so an Undo cancels it) */
    var tellT = {}, tellF = {};
    window.addEventListener('pagehide', function () { Object.keys(tellF).forEach(function (k) { if (tellF[k]) { clearTimeout(tellT[k]); tellF[k](); tellF[k] = null; } }); });
    function tellJake(ev, id) {
      try { if (localStorage.getItem('taj-jake') === '1' || /[?&]jake/.test(location.search)) return; } catch (e) {}
      var send = function () {
        var h = hotels.filter(function (z) { return z.id === id; })[0];
        if (ev === 'remove' && (!h || !removed[id])) return;
        var body = JSON.stringify({ slug: Q.slug, event: ev, hotel: h ? h.name : '' });
        try { if (navigator.sendBeacon && navigator.sendBeacon('https://travelagentjake.co.uk/api/quote-view', new Blob([body], { type: 'text/plain' }))) return; } catch (e) {}
        try { fetch('https://travelagentjake.co.uk/api/quote-view', { method: 'POST', body: body, mode: 'no-cors', keepalive: true }); } catch (e) {}
      };
      if (ev === 'remove') { clearTimeout(tellT[id]); tellF[id] = send; tellT[id] = setTimeout(function () { tellF[id] = null; send(); }, 6000); } else send();
    }
    function showToast(msg, undoId) {
      toast.innerHTML = '<span>' + esc(msg) + '</span>' + (undoId ? '<button type="button" data-undo="' + esc(undoId) + '">Undo</button>' : '');
      toast.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { toast.hidden = true; }, 5000);
    }
    function refreshAll(toView) {
      renderTable(); renderHotels(); sync(); fixTitle(); syncRemovedSel();
      var rl = document.getElementById('rmNote');
      var n = Object.keys(removed).length;
      if (rl) { rl.hidden = !n; rl.innerHTML = n ? n + ' option' + (n > 1 ? 's' : '') + ' removed. <button type="button" data-restore="1">Show them again</button>' : ''; }
      view = Math.max(0, Math.min(LAST, toView)); render(); fitPhoto(); window.scrollTo(0, 0);
    }
    function fixTitle() { var W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'], t = document.querySelector('#compare .h2'); if (t && N >= 1 && N < 9) t.textContent = t.textContent.replace(/\b(one|two|three|four|five|six|seven|eight)\b/, W[N]); }
    var rmNote = document.createElement('p'); rmNote.id = 'rmNote'; rmNote.className = 'rmnote'; rmNote.hidden = true;
    var cmpWrap = document.querySelector('#compare .wrap'); if (cmpWrap) cmpWrap.appendChild(rmNote);
    document.addEventListener('click', function (e) {
      var rb = e.target.closest('[data-rm]'), ub = e.target.closest('[data-undo]'), rs = e.target.closest('[data-restore]');
      if (rb) {
        if (N <= 1) { showToast('You need to keep at least one option.'); return; }
        var id = rb.dataset.rm; removed[id] = 1; saveRm(); toast.hidden = true;
        tellJake('remove', id);
        refreshAll(view); showToast('Option removed', id); return;
      }
      if (ub) { delete removed[ub.dataset.undo]; saveRm(); refreshAll(1); toast.hidden = true; return; }
      if (rs) { removed = {}; saveRm(); tellJake('restore'); refreshAll(1); return; }
    }, true);
    fixTitle(); syncRemovedSel(); var n0 = Object.keys(removed).length; if (n0) { var rl0 = rmNote; rl0.hidden = false; rl0.innerHTML = n0 + ' option' + (n0 > 1 ? 's' : '') + ' removed. <button type="button" data-restore="1">Show them again</button>'; }
    document.addEventListener('click', function (e) {
      var a = e.target.closest('a[href]'); var p = e.target.closest('[data-pick]'); var ab = e.target.closest('[data-tog=more]');
      if (ab) { e.stopImmediatePropagation(); setTab('about'); return; }
      if (p) { setTimeout(function () { go(LAST, 1); }, 0); return; }
      if (!a) return; var h = a.getAttribute('href') || '';
      if (/^#h-/.test(h)) { e.preventDefault(); var id = h.slice(3), k = -1; A().forEach(function (r, i) { if (r.id === 'h-' + id) k = i; }); if (k >= 0) go(k + 2, 1); }
      else if (h === '#extras') { e.preventDefault(); if (view >= 2 && view <= N + 1) setTab('extras'); }
      else if (TRIP && (h === '#fullCost' || h === '#calc')) { e.preventDefault(); go(N + 2, 1); }
      else if (h === '#fullCost' || h === '#calc') { e.preventDefault(); if (view >= 2 && view <= N + 1) setTab('pay'); }
      else if (h === '#feedback') { e.preventDefault(); go(LAST, 1); }
    }, true);
    document.addEventListener('keydown', function (e) { if (/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return; if (e.key === 'ArrowRight') go(view + 1); else if (e.key === 'ArrowLeft') go(view - 1); });
    var sx = null, sy = null;
    document.addEventListener('touchstart', function (e) { var t = e.touches[0]; sx = t.clientX; sy = t.clientY; if (e.target.closest('.track,.areas,.lb,select,input,textarea,table,.dtabs,.pkgfl')) sx = null; }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (sx == null) return; var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; sx = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) go(view + (dx < 0 ? 1 : -1));
    }, { passive: true });
    deckRefresh = function () { render(); fitPhoto(); };
    render(); fitPhoto();
  }
  var deckRefresh = null;
  if (pkgAll) deck();

  /* lightbox */
  var lbH = null, lbI = 0;
  function hotel(id) { for (var i = 0; i < hotels.length; i++) if (hotels[i].id === id) return hotels[i]; }
  var lbG = null; /* custom photo galleries (area guides) use their own list */
  function lbShow() { if (lbG) { var g = lbG[lbI], gi = document.getElementById('lbImg'); gi.src = g.src; gi.alt = g.cap; document.getElementById('lbCap').textContent = g.cap + '  ' + (lbI + 1) + ' / ' + lbG.length; return; } var x = hotel(lbH); var im = document.getElementById('lbImg'); im.src = img(x.imgs[lbI], 1800); im.alt = x.name + ' photo ' + (lbI + 1); document.getElementById('lbCap').textContent = x.name + '  ' + (lbI + 1) + ' / ' + x.imgs.length; }
  function lbOpen(id, i) { lbG = null; lbH = id; lbI = i || 0; lbShow(); document.getElementById('lb').classList.add('on'); document.body.style.overflow = 'hidden'; }
  function lbClose() { document.getElementById('lb').classList.remove('on'); document.body.style.overflow = ''; }
  function lbStep(d) { var n = lbG ? lbG.length : hotel(lbH).imgs.length; lbI = (lbI + d + n) % n; lbShow(); }
  var list = document.getElementById('hotelList');
  function upgSync() { Array.prototype.forEach.call(document.querySelectorAll('[data-upgadd]'), function (b) { var on = !!sel[b.dataset.upgadd]; b.classList.toggle('on', on); b.textContent = on ? 'Added, tap to remove' : 'Add to my holiday'; }); }
  if (list) list.addEventListener('click', function (e) {
    var tg = e.target.closest('[data-tog]');
    if (tg) { var art = tg.closest('.hotel'), cl = tg.dataset.tog === 'pkg' ? 'xpkg' : 'xmore'; art.classList.toggle(cl); tg.setAttribute('aria-expanded', String(art.classList.contains(cl))); return; }
  });
  if (list) list.addEventListener('click', function (e) {
    var ub = e.target.closest('[data-upg]');
    if (ub) { var box = document.getElementById('upg-' + ub.dataset.upg); if (box) { box.hidden = !box.hidden; ub.setAttribute('aria-expanded', String(!box.hidden)); } return; }
    var ua = e.target.closest('[data-upgadd]');
    if (ua) {
      var hi = -1; hotels.forEach(function (h, i) { if (h.id === ua.dataset.hid) hi = i; });
      if (hi >= 0) { hIdx = hi; var ch = document.getElementById('cHotel'); if (ch) ch.value = hi; }
      var cb = document.querySelector('[data-x="' + ua.dataset.upgadd + '"]');
      if (cb) { cb.checked = !sel[ua.dataset.upgadd]; cb.dispatchEvent(new Event('change')); }
      upgSync(); return;
    }
  });
  document.addEventListener('change', function (e) { if (e.target && e.target.dataset && e.target.dataset.x) upgSync(); });
  if (list) list.addEventListener('click', function (e) {
    var z = e.target.closest('[data-zoom]'); if (z) { var tr = z.parentNode.querySelector('.track'); lbOpen(z.dataset.zoom, Math.round(tr.scrollLeft / tr.clientWidth)); return; }
    var im = e.target.closest('.track img'); if (im) lbOpen(im.dataset.h, Number(im.dataset.i));
  });
  document.getElementById('lbX').addEventListener('click', lbClose);
  document.getElementById('lbP').addEventListener('click', function () { lbStep(-1); });
  document.getElementById('lbN').addEventListener('click', function () { lbStep(1); });
  document.getElementById('lb').addEventListener('click', function (e) { if (e.target.id === 'lb') lbClose(); });
  document.addEventListener('keydown', function (e) { if (!document.getElementById('lb').classList.contains('on')) return; if (e.key === 'Escape') lbClose(); if (e.key === 'ArrowLeft') lbStep(-1); if (e.key === 'ArrowRight') lbStep(1); });
  (function () { var x0 = null, el = document.getElementById('lb');
    el.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', function (e) { if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) lbStep(dx < 0 ? 1 : -1); x0 = null; }, { passive: true }); })();

  /* photo strips inside custom sections (area guides): arrows to flick through, tap a photo for full screen */
  Array.prototype.forEach.call(document.querySelectorAll('.custom .agstrip'), function (st) {
    var wrap = document.createElement('div'); wrap.className = 'agwrap'; st.parentNode.insertBefore(wrap, st); wrap.appendChild(st);
    ['l', 'r'].forEach(function (side) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'arr ' + side; b.setAttribute('aria-label', side === 'l' ? 'Previous photo' : 'Next photo'); b.innerHTML = side === 'l' ? '&#8249;' : '&#8250;';
      b.addEventListener('click', function () {
        var f = st.querySelector('figure'), w = f ? f.offsetWidth + 10 : 300, max = st.scrollWidth - st.clientWidth, nx = st.scrollLeft + (side === 'l' ? -w : w);
        if (nx > max + 5) nx = 0; else if (nx < -5) nx = max;
        st.scrollTo({ left: nx, behavior: 'smooth' });
      });
      wrap.appendChild(b);
    });
    var pics = Array.prototype.map.call(st.querySelectorAll('img'), function (im) { return { src: im.currentSrc || im.src, cap: im.alt }; });
    Array.prototype.forEach.call(st.querySelectorAll('img'), function (im, i) {
      im.style.cursor = 'zoom-in';
      im.addEventListener('click', function () { lbG = pics; lbI = i; lbShow(); document.getElementById('lb').classList.add('on'); document.body.style.overflow = 'hidden'; });
    });
  });

  /* GetYourGuide widgets load after the page is built */

  /* view counter: lets Jake see when the quote is opened. Jake's own devices are skipped once he opens any quote with ?jake=1 */
  (function () {
    try {
      var q = new URLSearchParams(location.search);
      if (q.has('jake')) localStorage.setItem('taj-jake', '1');
      if (localStorage.getItem('taj-jake') === '1') return;
      var k = 'tajqv-' + Q.slug, last = Number(localStorage.getItem(k) || 0);
      if (Date.now() - last < 30 * 60 * 1000) return;
      localStorage.setItem(k, String(Date.now()));
    } catch (e) {}
    var body = JSON.stringify({ slug: Q.slug, ref: (document.referrer || '').slice(0, 200) });
    var url = 'https://travelagentjake.co.uk/api/quote-view';
    try { if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) return; } catch (e) {}
    try { fetch(url, { method: 'POST', body: body, mode: 'no-cors', keepalive: true }); } catch (e) {}
  })();
  }
})();

/* Accessibility menu: text size, high contrast, calmer view and Listen (read aloud). Works on every quote. */
(function () {
  var KEY = 'taj-a11y', st = { size: 0, hc: false, calm: false };
  try { var sv = JSON.parse(localStorage.getItem(KEY) || '{}'); if (sv) { st.size = Number(sv.size) || 0; st.hc = !!sv.hc; st.calm = !!sv.calm; } } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  var ZOOMS = [1, 1.15, 1.3], canZoom = false;
  try { canZoom = !!(window.CSS && CSS.supports && CSS.supports('zoom', '1.2')); } catch (e) {}
  var root = document.documentElement;
  function app() { return document.getElementById('app') || document.body; }
  function apply() {
    root.classList.toggle('a11y-hc', st.hc); root.classList.toggle('a11y-calm', st.calm);
    var z = ZOOMS[st.size] || 1; var a = app(); if (a) a.style.zoom = (canZoom && z !== 1) ? String(z) : '';
    var btns = document.querySelectorAll('#a11yPanel [data-size]');
    Array.prototype.forEach.call(btns, function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.size) === st.size)); });
    var h = document.getElementById('a11yHC'), c = document.getElementById('a11yCalm');
    if (h) h.setAttribute('aria-pressed', String(st.hc)); if (c) c.setAttribute('aria-pressed', String(st.calm));
  }
  var speaking = false, queue = [], tts = ('speechSynthesis' in window) ? window.speechSynthesis : null;
  function stop() { speaking = false; queue = []; try { if (tts) tts.cancel(); } catch (e) {} var l = document.getElementById('a11yListen'); if (l) { l.textContent = 'Listen to this page'; l.setAttribute('aria-pressed', 'false'); } }
  function pageText() {
    var a = app(), t = (a.innerText || '');
    t = t.replace(/[←-⇿■-➿⬀-⯿️]/g, ' ').replace(/[\uD83C-\uD83E][\uDC00-\uDFFF]/g, ' ').replace(/\s*\n\s*/g, '. ').replace(/\.\s*\./g, '.').replace(/\s+/g, ' ').trim();
    return t;
  }
  function chunks(t) { var out = [], parts = (t.match(/[^.!?]+[.!?]*\s*/g) || [t]).map(function (x) { return x.trim(); }).filter(Boolean), cur = ''; parts.forEach(function (p) { if ((cur + ' ' + p).length > 180 && cur) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p; }); if (cur) out.push(cur); return out; }
  /* pick the most natural sounding British English voice the device has (enhanced, premium or neural ones first) */
  function bestVoice() {
    var vs = []; try { vs = tts.getVoices() || []; } catch (e) {} var best = null, bs = -99;
    vs.forEach(function (v) {
      var n = (v.name || '') + ' ' + (v.voiceURI || ''), l = String(v.lang || '').replace('_', '-').toLowerCase(), sc = -50;
      if (l === 'en-gb') sc = 0; else if (l.indexOf('en') === 0) sc = -20; else return;
      if (/premium|enhanced|neural|natural|siri|online/i.test(n)) sc += 12;
      if (/google uk english|microsoft (sonia|libby|ryan|maisie)|serena|daniel|kate|stephanie|martha|arthur|oliver|jenny/i.test(n)) sc += 6;
      if (/compact|espeak|novelty|bad news|bubbles|cellos|whisper|zarvox|trinoids|organ|bells|boing|albert|junior|ralph|fred|good news|hysterical/i.test(n)) sc -= 30;
      if (sc > bs) { bs = sc; best = v; }
    });
    return best;
  }
  try { if (tts && tts.addEventListener) tts.addEventListener('voiceschanged', function () {}); } catch (e) {}
  function next() {
    if (!speaking || !queue.length) { stop(); return; }
    var u = new SpeechSynthesisUtterance(queue.shift()); u.lang = 'en-GB'; u.rate = 0.95; var v = bestVoice(); if (v) u.voice = v;
    u.onend = next; u.onerror = function () { stop(); }; tts.speak(u);
  }
  function listen() {
    if (!tts) return;
    if (speaking) { stop(); return; }
    queue = chunks(pageText()); if (!queue.length) return; speaking = true;
    var l = document.getElementById('a11yListen'); l.textContent = 'Stop listening'; l.setAttribute('aria-pressed', 'true'); next();
  }
  function build() {
    if (document.getElementById('a11yBtn')) return;
    var b = document.createElement('button'); b.id = 'a11yBtn'; b.type = 'button'; b.setAttribute('aria-label', 'Accessibility options: text size, contrast and listen'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'a11yPanel'); b.innerHTML = '<span aria-hidden="true">Aa</span>';
    var p = document.createElement('div'); p.id = 'a11yPanel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Accessibility options'); p.hidden = true;
    p.innerHTML = '<h2>Make this easier to read</h2>'
      + '<div class="a11yrow"><span id="a11yTs">Text size</span><div class="a11ysz" role="group" aria-labelledby="a11yTs">' + (canZoom ? '<button type="button" data-size="0" aria-label="Normal text">A</button><button type="button" data-size="1" aria-label="Large text">A+</button><button type="button" data-size="2" aria-label="Extra large text">A++</button>' : '<span class="a11ysm">Use your browser or phone settings to enlarge text.</span>') + '</div></div>'
      + '<button type="button" id="a11yHC" class="a11yt" aria-pressed="false">High contrast</button>'
      + '<button type="button" id="a11yCalm" class="a11yt" aria-pressed="false">Calmer view (no animation)</button>'
      + (tts ? '<button type="button" id="a11yListen" class="a11yt a11yl" aria-pressed="false">Listen to this page</button>' : '')
      + '<button type="button" id="a11yClose" class="a11yx">Close</button>';
    document.body.appendChild(b); document.body.appendChild(p);
    function close() { p.hidden = true; b.setAttribute('aria-expanded', 'false'); }
    b.addEventListener('click', function () { var o = p.hidden; p.hidden = !o; b.setAttribute('aria-expanded', String(o)); if (o) { var f = p.querySelector('button'); if (f) f.focus(); } });
    p.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.dataset.size != null) { st.size = Number(t.dataset.size); save(); apply(); }
      else if (t.id === 'a11yHC') { st.hc = !st.hc; save(); apply(); }
      else if (t.id === 'a11yCalm') { st.calm = !st.calm; save(); apply(); }
      else if (t.id === 'a11yListen') listen();
      else if (t.id === 'a11yClose') { close(); b.focus(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !p.hidden) { close(); b.focus(); } });
    document.addEventListener('click', function (e) { if (!p.hidden && !p.contains(e.target) && !b.contains(e.target)) close(); });
    try { new MutationObserver(function () { if (speaking) stop(); syncTabs(); }).observe(document.body, { attributes: true, attributeFilter: ['data-v', 'data-tab'] }); } catch (e) {}
    apply(); syncTabs();
  }
  function syncTabs() {
    var tabs = document.querySelectorAll('#dTabs button, #dTabs a'); Array.prototype.forEach.call(tabs, function (t) { t.setAttribute('aria-current', t.classList.contains('on') || t.classList.contains('active') || t.getAttribute('aria-pressed') === 'true' ? 'page' : 'false'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
  window.addEventListener('pageshow', apply);
})();
