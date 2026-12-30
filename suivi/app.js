"use strict";
/* Mon suivi d'épargne. Aucun montant personnel ici : tout vient du fichier importé, gardé dans le navigateur. */
const KEY = "suivi-epargne-v1", MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100, sum = a => r2(a.reduce((x, y) => x + y, 0));
const isM = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || "");
const mi = s => { const [y, m] = s.split("-").map(Number); return y * 12 + m - 1; }, ms = i => Math.floor(i / 12) + "-" + String(i % 12 + 1).padStart(2, "0");
const mName = i => MOIS[i % 12] + " " + Math.floor(i / 12), cap = s => s[0].toUpperCase() + s.slice(1);
const eur = n => { n = r2(n) || 0; return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n).replace(/\u202f/g, "\u00a0"); };
const eur0 = n => eur(Math.round(n));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
// Texte du plan : échappé, sans couper un montant en fin de ligne.
const txt = s => esc(s).replace(/(\d) (?=\d{3}|€)/g, "$1\u00a0");
const num = s => { s = String(s).replace(/[\s\u00a0\u202f€]/g, "").replace(",", "."); return /^\d+(\.\d+)?$/.test(s) ? r2(Number(s)) : NaN; };
const icon = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, CHECK = icon("M5 12.5l4.5 4.5L19 7.5");
const COLORS = ["blue", "green", "violet", "orange", "slate", "ink"], color = c => `--c:var(--${COLORS.includes(c) ? c : "ink"})`;

/* ---------- Données ---------- */
let S = null; // { btc: { "2027-01": { bull, price, avg, day, final } }, plan, done: { "2027-01": { ligne: { a: montant, m: { poche: +/- } } } }, adjust: [{ pot, month, amount }], saved }
function clean(d) {
  const bad = () => { throw new Error("format"); }, t = x => typeof x === "string" ? x : "", n = x => typeof x === "number" && isFinite(x) ? x : bad(), M = x => isM(x) ? x : bad(), id = x => /^[\w-]+$/.test(x) ? x : bad(), arr = x => Array.isArray(x) ? x : bad();
  if (!d || d.app !== "suivi-epargne" || !d.plan) bad();
  const p = JSON.parse(JSON.stringify(d.plan)), pots = new Set(arr(p.pots).map(x => { n(x.start); return id(x.id); }));
  const moves = m => { for (const [k, v] of Object.entries(m || {})) { if (!pots.has(k)) bad(); n(v); } return m || {}; };
  if (mi(M(p.start)) > mi(M(p.end))) bad();
  p.banks = p.banks || {}; for (const b of Object.values(p.banks)) { b.name = t(b.name); if (!/^data:image\/(png|webp|jpeg);base64,[\w+/=]+$/.test(b.logo || "")) b.logo = ""; }
  arr(p.envs).forEach(e => id(e.id)); arr(p.groups).forEach(g => id(g.id));
  for (const l of arr(p.lines)) { id(l.id); if (l.pot && !pots.has(l.pot)) bad(); arr(l.steps).forEach(s => { M(s.from); M(s.to); n(s.amount); if (s.bear != null) n(s.bear); s.moves = moves(s.moves); }); }
  for (const l of [...arr(p.once), ...arr(p.bills)]) { id(l.id); l.at ? M(l.at) : n(l.month); n(l.amount); l.moves = moves(l.moves); }
  for (const g of arr(p.goals)) { id(g.id); arr(g.pots).forEach(x => pots.has(x) || bad()); if (g.kind !== "bills") { n(g.target); M(g.date); } if (g.retire && g.retire.pots) arr(g.retire.pots).forEach(x => pots.has(x) || bad()); if (g.step) { n(g.step.amount); M(g.step.date); } if (g.retire) { n(g.retire.after); n(g.retire.rate); arr(g.retire.ages).forEach(a => { n(a.age); M(a.date); }); } }
  const done = {}; for (const [m, l] of Object.entries(d.done || {})) { M(m); for (const [k, v] of Object.entries(l)) { id(k); n(v.a); moves(v.m); } done[m] = l; }
  const adjust = arr(d.adjust || []); adjust.forEach(a => { pots.has(a.pot) || bad(); M(a.month); n(a.amount); });
  if (p.btc) { n(p.btc.low); n(p.btc.high); }
  const btc = {}; for (const [m, x] of Object.entries(d.btc || {})) btc[M(m)] = { bull: !!x.bull, price: +x.price || 0, avg: +x.avg || 0, day: t(x.day), final: !!x.final };
  return { app: "suivi-epargne", plan: p, done, adjust, btc, saved: t(d.saved) };
}
function load() { try { const raw = localStorage.getItem(KEY); S = raw ? clean(JSON.parse(raw)) : null; } catch (e) { S = null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Enregistrement impossible sur ce navigateur."); } }

// Document du plan, en images de pages : trop lourd pour localStorage, il va dans IndexedDB. Il ne quitte pas l'appareil.
let DOC = null;
const db = (mode, fn) => new Promise((ok, no) => { const o = indexedDB.open("suivi-epargne", 1); o.onupgradeneeded = () => o.result.createObjectStore("doc"); o.onerror = () => no(o.error);
  o.onsuccess = () => { const t = o.result.transaction("doc", mode), r = fn(t.objectStore("doc")); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; }; });
function cleanDoc(d) {
  if (!d || !Array.isArray(d.pages) || !d.pages.length || !d.pages.every(p => typeof p === "string" && /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(p))) return null;
  return { pages: d.pages, chapters: (Array.isArray(d.chapters) ? d.chapters : []).filter(c => typeof c.title === "string" && Number.isInteger(c.page) && c.page >= 1 && c.page <= d.pages.length).map(c => ({ title: c.title, page: c.page })) };
}

/* ---------- Calculs ---------- */
const nowI = () => { const d = new Date(); return d.getFullYear() * 12 + d.getMonth(); };
const first = () => mi(S.plan.start), last = () => mi(S.plan.end), clampM = i => Math.max(first(), Math.min(last(), i));
// Un mois compte comme « dû » à partir du 6 du mois suivant : le salaire peut arriver en toute fin de mois.
const dueI = () => Math.min(last(), nowI() - (new Date().getDate() >= 6 ? 1 : 2));
const stepAt = (l, i) => l.steps.find(s => mi(s.from) <= i && i <= mi(s.to)) || { amount: 0, moves: {} };
// Marché du Bitcoin pour un mois : sa vérification, sinon la dernière connue avant lui, sinon baissier (situation de départ du plan).
const btcAt = i => { const k = Object.keys(S.btc).filter(m => mi(m) <= i).sort().pop(); return k ? S.btc[k] : null; };
const isBear = i => !(btcAt(i) || { bull: false }).bull;
const amountAt = (l, i) => { const s = stepAt(l, i); return s.bear != null && isBear(i) ? s.bear : s.amount; };
const falls = (b, i) => b.at ? mi(b.at) === i : i >= first() && b.month === i % 12 + 1;
const memo = new Map();
function rowsAt(i) {
  if (memo.has(i)) return memo.get(i);
  const P = S.plan, out = [
    ...P.once.filter(o => falls(o, i)).map(o => ({ ...o, group: "once" })),
    ...P.lines.map(l => { const s = stepAt(l, i), a = amountAt(l, i), was = i > first() ? amountAt(l, i - 1) : a; return { ...l, desc: (s.bear != null && isBear(i) && s.bearDesc) || s.desc || l.desc, amount: a, alt: s.bear != null ? (a === s.bear ? s.amount : s.bear) : null, moves: l.pot ? { [l.pot]: a } : s.moves || {}, base: s.base || 0, was: was !== a ? was : null }; }).filter(l => l.amount > 0),
    ...P.bills.filter(b => falls(b, i)).map(b => ({ ...b, group: "bills" }))];
  memo.set(i, out); return out;
}
const doneAt = i => S.done[ms(i)] || {};
const tally = i => { const l = rowsAt(i), d = doneAt(i); return [l.filter(r => d[r.id]).length, l.length]; };
const isFull = i => { const [a, b] = tally(i); return a === b; };
// Ce que la ligne change dans chaque poche, si le montant réel diffère du montant prévu.
function movesFor(r, a) {
  const base = Math.min(r.base || 0, a), ratio = r.amount - (r.base || 0) > 0 ? (a - base) / (r.amount - (r.base || 0)) : 0, e = Object.entries(r.moves), out = {};
  let left = r2(sum(e.map(x => x[1])) * ratio); e.forEach(([k, v], n) => { const x = n === e.length - 1 && r.group !== "once" ? left : r2(v * ratio); out[k] = x; left = r2(left - x); });
  return out;
}
const isBill = id => S.plan.bills.some(b => b.id === id);
// Solde réel d'un ensemble de poches. gross : sans retirer les factures payées.
function balance(pots, upTo = Infinity, gross = false) {
  let t = sum(S.plan.pots.filter(p => pots.includes(p.id)).map(p => p.start));
  for (const [m, l] of Object.entries(S.done)) if (mi(m) <= upTo) for (const [id, v] of Object.entries(l)) if (!(gross && isBill(id))) for (const p of pots) t += (v.m || {})[p] || 0;
  for (const a of S.adjust) if (pots.includes(a.pot) && mi(a.month) <= upTo) t += a.amount;
  return r2(t);
}
// Solde prévu à la fin du mois i. Un achat validé avant que le marché du Bitcoin ne change garde le montant prévu ce jour-là.
function expected(pots, i, gross = false) {
  let t = sum(S.plan.pots.filter(p => pots.includes(p.id)).map(p => p.start));
  for (let k = first(); k <= i; k++) for (const r of rowsAt(k)) if (!(gross && r.group === "bills")) { const x = doneAt(k)[r.id], alt = r.alt != null && x && x.a === r.alt; for (const p of pots) t += alt && p === r.pot ? r.alt : r.moves[p] || 0; }
  return r2(t);
}
const allPots = () => S.plan.pots.map(p => p.id);
// Retraits prévus par le plan mais déjà cochés en avance (virement de départ, facture) : ils ne sont pas un retard.
const early = (pots, gross) => sum(Object.keys(S.done).map(mi).filter(i => i > dueI()).flatMap(i => rowsAt(i).filter(r => doneAt(i)[r.id] && !(gross && r.group === "bills")).map(r => Math.min(0, sum(pots.map(p => r.moves[p] || 0))))));
const due = (pots, gross) => r2(expected(pots, dueI(), gross) + early(pots, gross));
// Objectifs d'une enveloppe qui se remplissent l'un après l'autre : le surplus d'un objectif plein va au suivant.
const chain = env => S.plan.goals.filter(g => g.env === env && !g.kind && !g.auto && !g.retire && !g.sub && !g.gross && g.pots.length === 1);
function share(env, val) {
  const l = chain(env), v = l.map(g => val(g.pots)), out = l.map((g, k) => Math.max(0, Math.min(g.target, v[k])));
  let rest = r2(sum(v) - sum(out));
  if (rest > 0) l.forEach((g, k) => { const x = Math.min(rest, g.target - out[k]); out[k] = r2(out[k] + x); rest = r2(rest - x); });
  else [...l.keys()].sort((a, b) => !!l[a].funded - !!l[b].funded || b - a).forEach(k => { const x = Math.min(-rest, out[k]); out[k] = r2(out[k] - x); rest = r2(rest + x); });
  return { of: g => out[l.indexOf(g)], rest };
}
const target = g => g.auto ? Math.floor(expected(g.pots, mi(g.date)) / 100) * 100 : g.target;
const have = g => chain(g.env).includes(g) ? share(g.env, p => balance(p)).of(g) : balance(g.pots, Infinity, g.gross);
function gap(g) {
  if (g.kind === "bills") return billRows(g).every(x => x.got >= x.b.amount) ? 0 : Math.max(0, r2(due(g.pots, true) - balance(g.pots, Infinity, true)));
  if (chain(g.env).includes(g)) return Math.max(0, r2(share(g.env, p => due(p)).of(g) - have(g)));
  return !g.auto && have(g) >= g.target ? 0 : Math.max(0, r2(due(g.pots, g.gross) - have(g)));
}
// Prochaine échéance de chaque facture, par date : l'argent disponible couvre d'abord la plus proche.
function billRows(g) {
  const l = S.plan.bills.filter(b => Object.keys(b.moves).some(k => g.pots.includes(k))).map(b => { for (let i = first(); i < last() + 14; i++) if (falls(b, i) && !doneAt(i)[b.id]) return { b, i }; }).filter(Boolean).sort((x, y) => x.i - y.i);
  const bal = balance(g.pots), from = Math.max(first(), dueI() + 1); let left = Math.max(0, bal), need = 0;
  for (const x of l) {
    let fut = 0; for (let k = from; k <= Math.min(x.i, last()); k++) for (const r of rowsAt(k)) if (r.group !== "bills" && !doneAt(k)[r.id]) for (const p of g.pots) fut += r.moves[p] || 0;
    need += x.b.amount; x.got = r2(Math.min(left, x.b.amount)); left = r2(left - x.got); x.short = r2(need - bal - fut);
  }
  l.rest = left; return l;
}
// Capital estimé à une date : solde réel, versements prévus par le plan, puis « after » par mois ; rendement annuel hors inflation.
function capital(g, end) {
  const r = Math.pow(1 + g.retire.rate / 100, 1 / 12) - 1; const pots = g.retire.pots || g.pots; let t = balance(pots);
  for (let i = Math.max(nowI(), first()); i <= end; i++) { t *= 1 + r; t += i > last() ? g.retire.after : sum(rowsAt(i).filter(x => !doneAt(i)[x.id]).flatMap(x => pots.map(p => x.moves[p] || 0))); }
  return t;
}
const about = n => "≈ " + eur(Math.round(n / 5000) * 5000);
function retireView(g) {
  if (!g.retire) return "";
  const y = Math.floor(last() / 12);
  return `<div class="ages">${g.retire.ages.map(a => `<div><span class="soft small">À ${a.age} ans, vers ${a.date.slice(0, 4)}</span><strong class="n">${about(capital(g, mi(a.date)))}</strong></div>`).join("")}</div>
  <p class="small soft">Avec <button class="edit" data-after="${g.id}" aria-label="Changer le versement mensuel après ${y}"><span>${eur(g.retire.after)}</span></button> par mois après ${y}. En euros d'aujourd'hui, avec ${String(g.retire.rate).replace(".", ",")} % de gains par an au-dessus de l'inflation.${g.retire.pots ? " Ta crypto est comptée." : ""} C'est une estimation.</p>`;
}
function health() {
  if (nowI() < first() && !Object.keys(S.done).length) return ["wait", "Départ en " + mName(first())];
  const gs = S.plan.goals.filter(g => !g.sub), late = sum(gs.map(gap));
  if (late > 5) return ["bad", "En retard de " + eur0(late)];
  const e = expected(allPots(), clampM(nowI())), b = balance(allPots());
  return nowI() >= first() && b > e + 5 && isFull(clampM(nowI())) && Object.keys(S.done).some(m => mi(m) > nowI()) ? ["", "En avance sur le plan"] : ["", "Sur la bonne lancée"];
}

/* ---------- Outils d'interface ---------- */
const view = $("#view"), dlg = $("#dlg"); let tt, month = null, ringFrom = null, popId = null;
function toast(t, undo) {
  const el = $("#toast"); el.textContent = t; clearTimeout(tt); el.hidden = false; tt = setTimeout(() => el.hidden = true, undo ? 7000 : 4500);
  if (undo) { const b = document.createElement("button"); b.textContent = "Annuler"; b.onclick = () => { el.hidden = true; undo(); }; el.append(b); }
}
function ask(title, hint, value, ok, fn) {
  dlg.innerHTML = `<form novalidate><h2>${esc(title)}</h2><label for="q">${esc(hint)}<input id="q" inputmode="decimal" autocomplete="off" value="${esc(String(r2(value)).replace(".", ","))}"></label><p class="err" role="alert"></p><div class="acts"><button type="button" class="btn" id="no">Annuler</button><button class="btn sun">${ok}</button></div></form>`;
  $("#no").onclick = () => dlg.close();
  $("form", dlg).onsubmit = e => { e.preventDefault(); const v = num($("#q").value); if (isNaN(v)) return void ($(".err", dlg).textContent = "Écris un montant, par exemple 150 ou 150,50."); dlg.close(); fn(v); };
  dlg.showModal(); $("#q").select();
}
function commit(focus) { save(); const y = scrollY; render(); scrollTo(0, y); const el = focus && $(focus); if (el) el.focus({ preventScroll: true }); }
const logo = b => { b = S.plan.banks[b]; return `<span class="logo" aria-hidden="true">${b && b.logo ? `<img src="${b.logo}" alt="">` : esc(b ? b.name[0] : "")}</span>`; };

/* ---------- Bitcoin ---------- */
// Règle : le prix du 1er du mois comparé à la moyenne des 200 jours précédents. Avant le 1er, le résultat est provisoire.
const DAY = 864e5, day1 = i => Date.UTC(Math.floor(i / 12), i % 12, 1) / DAY, tried = new Map();
let btcBusy = false, btcFail = false;
async function btcSeries() {
  const j = async u => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const x = await fetch(u, { signal: c.signal, referrerPolicy: "no-referrer" }); if (!x.ok) throw 0; return await x.json(); } finally { clearTimeout(t); } };
  const ok = l => { l = l.filter(x => x[1] > 0); if (l.length < 200) throw 0; return l; };
  const klines = async h => { const k = await j(`https://${h}/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=400`); return { at: new Map(ok(k.map(x => [Math.round(x[0] / DAY), +x[1]]))), live: +k.at(-1)[4] }; };
  try { return await klines("data-api.binance.vision"); } catch (e) {}
  try { return await klines("api.binance.com"); } catch (e) {}
  const p = (await j("https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=364&interval=daily")).prices, at = new Map();
  p.forEach(([t, x]) => { const d = Math.floor(t / DAY); if (!at.has(d) && t % DAY < 36e5) at.set(d, x); }); return { at: new Map(ok([...at])), live: p.at(-1)[1] };
}
// Prix au jour d (ou prix du moment) et moyenne des 200 derniers jours.
function btcRead(s, d) {
  const l = Math.max(...s.at.keys()), final = d <= l, e = final ? d : l, v = []; for (let k = e - 199; k <= e; k++) if (s.at.has(k)) v.push(s.at.get(k));
  if (v.length < 195 || (final && !s.at.has(d))) return null;
  const price = final ? s.at.get(d) : s.live, avg = v.reduce((a, b) => a + b, 0) / v.length; if (!(price > 0)) return null;
  return { bull: price > avg, price: Math.round(price), avg: Math.round(avg), day: new Date(e * DAY).toISOString().slice(0, 10), final };
}
async function btcCheck(i, force) {
  const r = S.btc[ms(i)]; if (!S.plan.btc || btcBusy || (r && r.final) || i > clampM(nowI())) return;
  if (!force && Date.now() - (tried.get(i) || 0) < 6 * 36e5) return;
  tried.set(i, Date.now()); btcBusy = true; btcFail = false; const own = S; let x = null;
  try { x = btcRead(await btcSeries(), day1(i)); } catch (e) {}
  btcBusy = false; if (S !== own) return render(); btcFail = !x;
  if (x) { S.btc[ms(i)] = x; memo.clear(); }
  if (location.hash === "#plan") return save();
  if (dlg.open) { save(); dlg.addEventListener("close", () => commit(), { once: true }); } else commit();
}
function btcView(i) {
  const b = S.plan.btc, r = btcAt(i), own = S.btc[ms(i)], bear = isBear(i), cur = i <= clampM(nowI()), usd = n => n.toLocaleString("fr-FR").replace(/\u202f/g, "\u00a0") + "\u00a0$";
  const date = r && r.day ? new Date(r.day + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ") : "";
  const gapPct = r && r.avg ? Math.round((r.price / r.avg - 1) * 100) : 0, max = r ? Math.max(r.price, r.avg) : 1;
  const manual = `<div class="acts2"><button class="btn" data-bull="0" aria-pressed="${bear}">Baissier</button><button class="btn" data-bull="1" aria-pressed="${!bear}">Haussier</button></div>`;
  return `<div class="card btc ${bear ? "bear" : "bull"}"><div class="between"><h3>Bitcoin</h3><span class="pill">${icon(bear ? "M4 7l6 6 4-4 6 8M20 11v6h-6" : "M4 17l6-6 4 4 6-8M20 13V7h-6")}${bear ? "Baissier" : "Haussier"}</span></div>
  <p class="big n">${eur(bear ? b.high : b.low)} par semaine</p>
  ${r && r.price ? `<div class="cmp"><span>Prix</span><i style="--w:${r.price / max * 100}%"></i><b>${usd(r.price)}</b><span>Moyenne 200 j</span><i class="avg" style="--w:${r.avg / max * 100}%"></i><b>${usd(r.avg)}</b></div>
  <p class="small soft">Le ${date}, ${Math.abs(gapPct)} % ${r.price > r.avg ? "au-dessus" : "en dessous"} de sa moyenne.${own && own.final ? "" : cur ? ` Provisoire, à confirmer le 1er ${mName(i)}.` : " À revoir le moment venu."}</p>`
    : `<p class="small soft">${btcBusy ? "Vérification du cours…" : btcFail ? "Cours indisponible. Réessaie, ou choisis toi-même :" : r ? "Choisi à la main." : "Selon ton plan, en attendant de vérifier le cours."}</p>`}
  ${btcFail && cur && !btcBusy ? manual + `<button class="link" id="btc-go">Réessayer</button>` : ""}</div>`;
}

function btcBind(i) {
  $$("[data-bull]").forEach(b => b.onclick = () => { S.btc[ms(i)] = { bull: b.dataset.bull === "1", price: 0, avg: 0, day: "", final: false }; memo.clear(); commit(`[data-bull="${b.dataset.bull}"]`); });
  if ($("#btc-go")) $("#btc-go").onclick = () => { btcCheck(i, true); commit(); };
  btcCheck(i);
}

/* ---------- Valider ---------- */
function tick(i, r, a = r.amount) { (S.done[ms(i)] = S.done[ms(i)] || {})[r.id] = { a, m: movesFor(r, a) }; popId = r.id; }
function untick(i, id) { const m = ms(i); delete S.done[m][id]; if (!Object.keys(S.done[m]).length) delete S.done[m]; }
function vMois() {
  if (month == null) month = clampM(nowI());
  const i = month, rows = rowsAt(i), D = doneAt(i), [d, n] = tally(i), cur = clampM(nowI()), main = S.plan.groups[0].id;
  const left = sum(rows.filter(r => r.group === main && !D[r.id]).map(r => r.amount)), total = sum(rows.filter(r => r.group === main).map(r => D[r.id] ? D[r.id].a : r.amount));
  const old = []; for (let k = first(); k < Math.min(cur, nowI()); k++) if (!isFull(k)) old.push(k);
  const stops = i > first() ? S.plan.lines.filter(l => l.group === main && stepAt(l, i - 1).amount > 0 && !stepAt(l, i).amount) : [];
  const C = 2 * Math.PI * 34, off = f => C * (1 - f), f = n ? d / n : 1, from = ringFrom ?? f;
  const row = r => { const x = D[r.id]; return `<li class="${x ? "done" : ""} ${popId === r.id ? "pop" : ""}" style="${color(r.color)}">${logo(r.bank)}<div><div class="t">${esc(r.title)}</div><div class="d">${txt(r.desc)}</div></div>
    <button class="hit" data-row="${r.id}" aria-pressed="${!!x}" aria-label="${esc(r.title)}, ${eur(x ? x.a : r.amount)}"></button>
    <button class="amt n" data-amt="${r.id}" aria-label="Corriger le montant : ${esc(r.title)}"><span>${r.approx && !x ? "≈ " : ""}${eur(x ? x.a : r.amount)}</span>${r.was != null && !x ? `<small class="was">${r.was ? "avant " + eur(r.was) : "nouveau"}</small>` : ""}</button><span class="box">${CHECK}</span></li>`; };
  const groups = [{ id: "once", title: "Une seule fois, tout de suite" }, ...S.plan.groups, { id: "bills", title: "À payer ce mois-ci" }];
  view.innerHTML = `<div class="month"><button class="arrow" id="prev" aria-label="Mois précédent" ${i <= first() ? "disabled" : ""}>${icon("M15 5l-7 7 7 7")}</button><h1>${cap(mName(i))}</h1><button class="arrow" id="next" aria-label="Mois suivant" ${i >= last() ? "disabled" : ""}>${icon("M9 5l7 7-7 7")}</button></div>
  ${i !== cur ? `<p style="text-align:center"><button class="link" id="back">Revenir à ${mName(cur)}</button></p>` : old.length ? `<button class="note" id="old"><span>${old.length > 1 ? old.length + " mois ne sont pas terminés" : cap(mName(old[0])) + " n'est pas terminé"}</span>${icon("M9 5l7 7-7 7")}</button>` : ""}
  <div class="card hero sum"><div class="ring" role="img" aria-label="${d} lignes validées sur ${n}"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="34" stroke="rgba(255,255,255,.18)"/><circle cx="38" cy="38" r="34" stroke="${from || f ? "var(--sun)" : "none"}" stroke-dasharray="${C}" stroke-dashoffset="${off(from)}"/></svg><span aria-hidden="true">${d}/${n}</span></div>
  <div>${d === n ? `<h2>Mois terminé, bravo&nbsp;!</h2><p class="soft">${eur(total)} virés</p>` : `<p class="soft">Reste à virer</p><p class="n">${eur(left)}</p>${left !== total ? `<p class="soft small">sur ${eur(total)}</p>` : ""}`}</div></div>
  ${stops.length ? `<div class="stop"><strong>À arrêter ce mois-ci&nbsp;:</strong> ${stops.map(l => `${esc(l.title)} (${eur(stepAt(l, i - 1).amount)} par mois)`).join(", ")}.</div>` : ""}
  ${groups.map(g => { const l = rows.filter(r => r.group === g.id); return l.length ? `<h2 class="group">${esc(g.title)}</h2>${S.plan.btc && S.plan.btc.group === g.id ? btcView(i) : ""}<ul class="list">${l.map(row).join("")}</ul>` : ""; }).join("")}
  <div class="foot">${d < n ? `<button class="btn sun wide" id="all">Tout valider</button>` : i < last() ? `<button class="btn sun wide" id="see">Voir ma progression</button>` : ""}<p class="soft small">Un montant différent ? Touche-le pour le corriger.</p></div>`;
  const ring = $(".ring circle:last-child"); if (from !== f) { ring.getBoundingClientRect(); ring.style.strokeDashoffset = off(f); } ringFrom = null; popId = null;
  const go = k => { month = k; render(); scrollTo(0, 0); }, get = id => rows.find(r => r.id === id);
  $("#prev").onclick = () => go(i - 1); $("#next").onclick = () => go(i + 1); if ($("#back")) $("#back").onclick = () => go(cur); if ($("#old")) $("#old").onclick = () => go(old[0]);
  $$("[data-row]").forEach(b => b.onclick = () => { const id = b.dataset.row; ringFrom = f; D[id] ? untick(i, id) : tick(i, get(id)); commit(`[data-row="${id}"]`); });
  $$("[data-amt]").forEach(b => b.onclick = () => { const r = get(b.dataset.amt), x = D[r.id]; ask(r.title, `Montant réel (prévu : ${eur(r.amount)})`, x ? x.a : r.amount, "Valider", v => { ringFrom = f; tick(i, r, v); commit(`[data-amt="${r.id}"]`); }); });
  if ($("#all")) $("#all").onclick = () => { const before = JSON.stringify(D); ringFrom = f; rows.filter(r => !D[r.id]).forEach(r => tick(i, r)); popId = null; commit(); scrollTo({ top: 0 }); toast(cap(mName(i)) + " est validé.", () => { const b = JSON.parse(before); if (Object.keys(b).length) S.done[ms(i)] = b; else delete S.done[ms(i)]; commit(); }); };
  btcBind(i);
  if ($("#see")) $("#see").onclick = () => location.hash = "#progression";
}

/* ---------- Progression ---------- */
const waiting = () => nowI() < first() && !Object.keys(S.done).length;
const goalRow = (title, b, max, line, st, stc = "", more = "", mark = "") => { const p = max ? Math.max(0, Math.min(100, b / max * 100)) : 100; return `<div class="goal"><div class="between"><h3>${esc(title)}</h3><span class="val"><span class="n">${eur(b)}</span>${max ? ` <small class="soft">/ ${eur(max)}</small>` : ""}</span></div>
  <div class="bar" role="img" aria-label="${Math.floor(p)} %"><i style="width:${p}%"></i>${mark}</div>
  <div class="between small"><span class="soft">${line}</span><span class="st ${stc}">${st}</span></div>${more}</div>`; };
const flat = (title, b, ok) => `<div class="goal between"><span class="ok">${ok ? CHECK : ""}<strong>${title}</strong></span><span class="n">${eur(b)}</span></div>`;
function goalView(g) {
  const b = have(g), T = target(g), full = b >= T, late = gap(g);
  if (g.funded && full) return flat(esc(g.title), b, true);
  const step = g.step && b < g.step.amount ? g.step : null;
  const line = full ? "" : step ? `D'abord ${eur(step.amount)}, fin ${mName(mi(step.date))}` : `${g.auto || g.retire ? "Étape de" : "Prévu"} fin ${mName(mi(g.date))}`;
  const [stc, st] = late > 5 ? ["bad", "Retard de " + eur0(late)] : full ? ["", g.auto || g.retire ? "Étape atteinte" : "Atteint"] : waiting() ? ["wait", "Dès " + mName(first())] : ["", "Dans les temps"];
  return goalRow(g.retire ? g.retire.title : g.title, b, full && (g.auto || g.retire) ? 0 : T, [line, g.note ? txt(g.note) : ""].filter(Boolean).join("<br>"), st, stc, retireView(g), g.step ? `<b style="left:${g.step.amount / g.target * 100}%"></b>` : "");
}
function envGoals(env) {
  const gs = S.plan.goals.filter(g => g.env === env), bills = gs.filter(g => g.kind === "bills").map(g => [g, billRows(g)]);
  const rows = bills.flatMap(([g, l]) => { let late = gap(g); return l.map(x => {
    const full = x.got >= x.b.amount, here = full ? 0 : late, miss = r2(x.short - late); if (!full) late = 0;
    const [stc, st] = full ? ["", x.i <= nowI() ? "À payer" : "Prêt"] : here > 5 ? ["bad", "Retard de " + eur0(here)] : waiting() ? ["wait", "Dès " + mName(first())] : x.i > last() ? ["wait", "Après le plan"] : miss > 5 && x.short > 5 ? ["bad", "Il manque " + eur0(x.short)] : ["", "Dans les temps"];
    return { i: x.i, h: goalRow(x.b.short || x.b.title, x.got, x.b.amount, cap(mName(x.i)) + (x.b.approx ? ", estimé" : ""), st, stc) }; }); }).sort((a, b) => a.i - b.i).map(x => x.h);
  const rest = r2(sum(bills.map(x => x[1].rest)) + (chain(env).length ? share(env, p => balance(p)).rest : 0));
  return rows.join("") + gs.filter(g => g.kind !== "bills").map(goalView).join("") + (rest > 0 ? flat(bills.length ? "En plus, pour les factures suivantes" : "En plus de tes objectifs", rest) : "");
}
// Corrige le solde d'une enveloppe : l'écart va à la première poche concernée, sans jamais la rendre négative.
function fixEnv(env, x) {
  const all = S.plan.pots.filter(p => p.env === env).map(p => p.id), c = chain(env), open = c.find(g => have(g) < g.target);
  let d = r2(x - balance(all)); const order = [...new Set([...(open ? open.pots : []), ...all])];
  if (d > 0) return S.adjust.push({ pot: order[0], month: ms(nowI()), amount: d });
  for (const p of order) { const y = Math.max(d, -Math.max(0, balance([p]))); if (y < 0) { S.adjust.push({ pot: p, month: ms(nowI()), amount: r2(y) }); d = r2(d - y); } }
}
function vProg() {
  const P = S.plan, tot = balance(allPots()), [hc, ht] = health(), end = last(), lim = dueI();
  let full = 0; for (let i = first(); i <= end; i++) if (isFull(i)) full++;
  const cell = i => { const [d, n] = tally(i), late = i <= lim && d < n; return `<button data-m="${i}" class="${d === n ? "full" : d ? "part" : ""} ${late ? "late" : i === nowI() ? "now" : ""}" style="--p:${d / n * 100}%" aria-label="${cap(mName(i))} : ${d} sur ${n}">${d === n ? CHECK : MOIS[i % 12][0].toUpperCase()}</button>`; };
  const years = []; for (let y = Math.floor(first() / 12); y <= Math.floor(end / 12); y++) years.push(y);
  view.innerHTML = `<div class="card hero top" style="margin-top:0"><p class="soft">Mon épargne</p><h1 class="n">${eur0(tot)}</h1><span class="pill ${hc}">${hc === "wait" ? "" : hc === "bad" ? icon("M12 6v7M12 17.5v.1") : CHECK}${ht}</span>
  <div class="chart" id="chart"></div><div class="key small soft"><span>Validé</span><span>Prévu</span></div></div>
  <div class="card"><div class="between"><h2>Mes mois</h2><span class="soft"><strong style="color:var(--ink)">${full}</strong> terminé${full > 1 ? "s" : ""} sur ${end - first() + 1}</span></div>
  ${years.map(y => `<div class="year"><strong class="small">${y}</strong><div class="months">${Array.from({ length: 12 }, (_, k) => y * 12 + k).map(i => i < first() || i > end ? "<span></span>" : cell(i)).join("")}</div></div>`).join("")}</div>
  ${P.envs.map(e => `<section class="card env" style="${color(e.color)}"><header><div class="between"><h2>${esc(e.name)}</h2><button class="edit" data-env="${e.id}" aria-label="Corriger le solde : ${esc(e.name)}"><span class="n">${eur0(balance(P.pots.filter(p => p.env === e.id).map(p => p.id)))}</span></button></div><p>${esc(e.role)}</p></header><div class="goals">${envGoals(e.id)}</div></section>`).join("")}
  <div class="foot"><p class="soft small">Les intérêts et les gains ne sont pas comptés. Pour corriger un solde, touche le total de l'enveloppe.</p></div>
  <div class="data"><button class="link" id="bk">Sauvegarder</button><button class="link" id="im">Importer un fichier</button></div>
  <p class="soft small" style="text-align:center">${S.saved ? "Dernière sauvegarde le " + new Date(S.saved).toLocaleDateString("fr-FR") : "Jamais sauvegardé"}</p>`;
  $$("[data-m]").forEach(b => b.onclick = () => { month = Number(b.dataset.m); location.hash = "#mois"; });
  $$("[data-env]").forEach(b => b.onclick = () => { const e = P.envs.find(x => x.id === b.dataset.env), v = balance(P.pots.filter(p => p.env === e.id).map(p => p.id)); ask(e.name, "Solde réel aujourd'hui", v, "Corriger", x => { if (x === v) return; const old = S.adjust.slice(); fixEnv(e.id, x); commit(`[data-env="${e.id}"]`); toast("Solde corrigé.", () => { S.adjust = old; commit(); }); }); });
  $$("[data-after]").forEach(b => b.onclick = () => { const g = P.goals.find(x => x.id === b.dataset.after); ask(g.retire.title, `Versement par mois après ${Math.floor(last() / 12)}`, g.retire.after, "Enregistrer", v => { g.retire.after = v; commit(`[data-after="${g.id}"]`); }); });
  $("#bk").onclick = backup; $("#im").onclick = pick;
  drawChart();
}
function drawChart() {
  const el = $("#chart"); if (!el) return;
  const W = el.clientWidth, H = 190, a = first() - 1, z = last(), T = 12, B = 26, pots = allPots();
  const plan = []; let acc = expected(pots, a); for (let i = a; i <= z; i++) { if (i > a) for (const r of rowsAt(i)) acc += sum(Object.values(r.moves)); plan.push([i, r2(acc)]); }
  const seen = [...Object.keys(S.done), ...S.adjust.map(x => x.month)].map(mi), lim = Math.max(a, Math.min(z, Math.max(dueI(), ...seen))), real = []; for (let i = a; i <= lim; i++) real.push([i, balance(pots, i)]);
  const max = Math.max(...plan.map(p => p[1]), ...real.map(p => p[1]), 1) * 1.05, X = i => 6 + (i - a) / (z - a) * (W - 12), Y = v => H - B - Math.max(0, v) / max * (H - B - T);
  const path = l => l.map(([i, v], k) => (k ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join(""), e = real.at(-1), pe = plan.at(-1);
  let yrs = ""; for (let i = a + 1; i <= z; i++) if (i % 12 === 0) yrs += `<line x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H - B}" stroke="rgba(255,255,255,.12)"/><text x="${X(i)}" y="${H - 6}">${i / 12}</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Épargne validée : ${eur0(e[1])}. Prévu fin ${mName(z)} : ${eur0(pe[1])}."><line x1="0" x2="${W}" y1="${H - B}" y2="${H - B}" stroke="rgba(255,255,255,.25)"/>${yrs}
  <path d="${path(plan)}" fill="none" stroke="#c4c4ca" stroke-width="2" stroke-dasharray="3 6" stroke-linecap="round"/>${real.length > 1 ? `<path d="${path(real)}L${X(e[0])} ${H - B}L${X(a)} ${H - B}Z" fill="#ffd23f" opacity=".16"/><path d="${path(real)}" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` : ""}
  <circle cx="${X(e[0])}" cy="${Y(e[1])}" r="6" fill="#ffd23f" stroke="var(--night)" stroke-width="2"/><text x="${W - 4}" y="${Math.max(12, Y(pe[1]) - 10)}" text-anchor="end" style="fill:#fff" id="endl">${eur0(pe[1])} fin ${Math.floor(z / 12)}</text><line id="cur" y1="${T}" y2="${H - B}" stroke="#fff" hidden/></svg><div class="tip" hidden></div>`;
  const tip = $(".tip", el), cur = $("#cur"), endl = $("#endl");
  const move = ev => { const x = ev.clientX - el.getBoundingClientRect().left, i = Math.max(a, Math.min(z, Math.round(a + (x - 6) / (W - 12) * (z - a)))), r = real.find(p => p[0] === i);
    tip.innerHTML = `<strong>${i === a ? "Au départ" : cap(mName(i))}</strong><br>${r ? `Validé : ${eur0(r[1])}<br>` : ""}Prévu : ${eur0(plan[i - a][1])}`; tip.hidden = false; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, X(i) - tip.offsetWidth / 2)) + "px"; tip.style.top = -(tip.offsetHeight - 24) + "px";
    cur.removeAttribute("hidden"); cur.setAttribute("x1", X(i)); cur.setAttribute("x2", X(i)); cur.style.display = ""; endl.style.display = "none"; };
  const hide = () => { tip.hidden = true; cur.style.display = "none"; endl.style.display = ""; }; cur.style.display = "none";
  el.onpointermove = el.onpointerdown = move; el.onpointerleave = el.onpointercancel = hide;
}

/* ---------- Marché ---------- */
// Cours relevés par un robot GitHub (.github/workflows/marche.yml) et publiés sur la branche « marche ». L'ordre suit marche-logos.webp.
const STOCKS = [["RMS.PA", "Hermès"], ["ASML.AS", "ASML"], ["OR.PA", "L'Oréal"], ["AI.PA", "Air Liquide"], ["SU.PA", "Schneider Electric"], ["MC.PA", "LVMH"], ["LR.PA", "Legrand"], ["EL.PA", "EssilorLuxottica"], ["DG.PA", "Vinci"], ["SAN.PA", "Sanofi"], ["ENR.DE", "Siemens Energy"], ["VIE.PA", "Veolia"], ["SAF.PA", "Safran"], ["AIR.PA", "Airbus"], ["CS.PA", "AXA", 1], ["SIE.DE", "Siemens"], ["TTE.PA", "TotalEnergies"], ["BNP.PA", "BNP Paribas", 1], ["SGO.PA", "Saint-Gobain"], ["FGR.PA", "Eiffage"], ["ENGI.PA", "Engie"]];
const MKEY = "suivi-marche", MURL = ["https://raw.githubusercontent.com/arthuridentifiants-tech/mon-plan-d-epargne/marche/marche.json", "marche.json"];
let MK = null, mkBusy = false, mkFail = false, mkAt = 0;
function cleanMk(d) {
  const o = {}; for (const [t] of STOCKS) { const x = d && d.stocks && d.stocks[t]; if (x && x.price > 0 && x.avg > 0 && /^\d{4}-\d\d-\d\d$/.test(x.day)) o[t] = { price: +x.price, avg: +x.avg, day: x.day }; }
  return Object.keys(o).length && !isNaN(Date.parse(d.updated)) ? { updated: d.updated, stocks: o } : null;
}
async function mkLoad() {
  if (mkBusy || Date.now() - mkAt < 10 * 6e4) return;
  mkBusy = true; mkAt = Date.now(); let got = null;
  for (const u of MURL) { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const r = await fetch(u, { signal: c.signal, cache: "no-cache", referrerPolicy: "no-referrer" }); if (r.ok) got = cleanMk(await r.json()); } catch (e) {} clearTimeout(t); if (got) break; }
  mkBusy = false; mkFail = !got;
  if (got && (!MK || got.updated > MK.updated)) { MK = got; try { localStorage.setItem(MKEY, JSON.stringify(MK)); } catch (e) {} }
  if (S && location.hash === "#marche" && !dlg.open) commit();
}
function vMarket() {
  if (!MK) try { MK = cleanMk(JSON.parse(localStorage.getItem(MKEY))); } catch (e) {}
  const i = clampM(nowI()), l = MK ? STOCKS.map(([t, name, out], k) => ({ name, out, k, ...MK.stocks[t] })).filter(x => x.price).map(x => ({ ...x, gap: (x.price / x.avg - 1) * 100 })).sort((a, b) => a.gap - b.gap) : [];
  const low = l.filter(x => x.price < x.avg), high = l.filter(x => x.price >= x.avg), date = d => new Date(d + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ");
  const day = l.map(x => x.day).sort().pop(), old = day && Date.now() - Date.parse(day) > 6 * 864e5, pct = g => { const v = Math.abs(g).toFixed(1).replace(".", ","); return (v === "0,0" ? "" : g < 0 ? "−\u00a0" : "+\u00a0") + v + "\u00a0%"; };
  const row = x => `<li><span class="logo co" style="--k:${x.k}" aria-hidden="true"></span><div><div class="t">${esc(x.name)}</div><div class="d">Moyenne ${eur(x.avg)}${x.out ? "<br>Hors de ta méthode d'achat" : ""}${x.day !== day ? `<br>Cours du ${date(x.day)}` : ""}</div></div><div class="px"><span class="n">${eur(x.price)}</span><span class="gap ${x.price < x.avg ? "low" : ""}">${pct(x.gap)}</span></div></li>`;
  const block = (t, a) => a.length ? `<h2 class="group">${t} <span class="soft">${a.length}</span></h2><ul class="list mk">${a.map(row).join("")}</ul>` : "", wait = mkBusy || !mkFail;
  view.innerHTML = `<h1>Marché</h1>${S.plan.btc ? btcView(i) : ""}
  <div class="card hero"><p class="soft">Mes actions</p>${l.length ? `<p class="mkn"><span class="n">${low.length}</span> sur ${l.length} sous leur moyenne</p><p class="soft small">Moyenne des 30 dernières séances. Cours du ${date(day)}${old ? ", pas à jour" : ""}.</p>` : `<p style="margin-top:6px">${wait ? "Chargement des cours…" : "Cours indisponibles pour le moment."}</p>${wait ? "" : `<button class="btn sun" id="mk-go" style="margin-top:12px">Réessayer</button>`}`}</div>
  ${block("Sous leur moyenne", low)}${block("Au-dessus", high)}
  ${l.length ? `<div class="foot"><p class="soft small">Sous la moyenne ne veut pas dire bon marché. Avant d'acheter, suis ta méthode : une baisse d'au moins 25 à 30 %, puis les 3 étapes.</p></div>` : ""}`;
  if ($("#mk-go")) $("#mk-go").onclick = () => { mkAt = 0; mkLoad(); render(); };
  btcBind(i); mkLoad();
}

/* ---------- Plan ---------- */
function vPlan() {
  if (!DOC) { view.innerHTML = `<h1>Mon plan</h1><div class="card"><h3>Ton document n'est pas encore ici</h3><p class="soft" style="margin:6px 0 14px">Importe ton dernier fichier de plan. Il reste sur cet appareil.</p><button class="btn sun wide" id="im">Choisir mon fichier</button></div>`; $("#im").onclick = pick; return; }
  const n = DOC.pages.length;
  view.innerHTML = `<h1>Mon plan</h1><p class="soft small" style="margin-top:4px">Touche une page pour l'agrandir.</p>
  <div class="chips">${DOC.chapters.map(c => `<button data-p="${c.page}">${esc(c.title)}</button>`).join("")}</div>
  <div class="pages">${DOC.pages.map((p, k) => `<button id="p${k + 1}" data-z="${k}" aria-label="Agrandir la page ${k + 1} sur ${n}"><img src="${p}" alt="Page ${k + 1} sur ${n}" width="1300" height="1839" loading="lazy" decoding="async"></button>`).join("")}</div>`;
  $$("[data-p]").forEach(b => b.onclick = () => $("#p" + b.dataset.p).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }));
  $$("[data-z]").forEach(b => b.onclick = e => {
    const r = b.getBoundingClientRect(), z = $("#zoom"), fx = e.detail ? (e.clientX - r.left) / r.width : 0, fy = e.detail ? (e.clientY - r.top) / r.height : 0;
    z.innerHTML = `<div class="pan" tabindex="0"><img src="${DOC.pages[b.dataset.z]}" alt="Page ${+b.dataset.z + 1} sur ${n}" width="1300" height="1839"></div><button class="close" aria-label="Fermer">${icon("M6 6l12 12M18 6L6 18")}</button>`;
    $(".close", z).onclick = () => z.close(); z.showModal(); document.documentElement.classList.add("fixed");
    // On centre l'agrandissement sur l'endroit touché.
    const p = $(".pan", z), i = $("img", p); p.scrollLeft = fx * i.offsetWidth - p.clientWidth / 2; p.scrollTop = fy * i.offsetHeight - p.clientHeight / 2;
  });
}
$("#zoom").addEventListener("close", () => { document.documentElement.classList.remove("fixed"); $("#zoom").innerHTML = ""; });

/* ---------- Fichier : importer et sauvegarder ---------- */
async function backup() {
  const d = new Date(), name = `mon-plan-suivi-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`, before = S.saved; S.saved = d.toISOString();
  const file = new File([JSON.stringify(DOC ? { ...S, doc: DOC } : S)], name, { type: "application/json" });
  // Sur téléphone, la feuille de partage permet d'enregistrer dans Fichiers ; ailleurs, simple téléchargement.
  if (matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return commit(); } catch (e) { if (e.name === "AbortError") { S.saved = before; return; } }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); commit(); toast("Sauvegarde téléchargée.");
}
// Le nouveau plan peut ranger l'argent autrement : chaque validation gardée est relue avec lui, au même montant.
const remap = done => Object.fromEntries(Object.entries(done).map(([m, l]) => [m, Object.fromEntries(Object.entries(l).map(([id, v]) => { const r = rowsAt(mi(m)).find(x => x.id === id); return [id, r ? { a: v.a, m: movesFor(r, v.a) } : v]; }))]));
function pick() {
  const f = document.createElement("input"); f.type = "file"; // Pas de filtre de type : certains téléphones grisent les fichiers .json.
  f.hidden = true; document.body.append(f);
  f.onchange = async () => {
    const file = f.files[0]; f.remove(); if (!file) return; let d, doc;
    try { const raw = JSON.parse(await file.text()); d = clean(raw); doc = cleanDoc(raw.doc); } catch (e) { return toast(`« ${file.name} » n'est pas un plan valide. Choisis le fichier « mon-plan-suivi ».`); }
    const old = S, fresh = !Object.keys(d.done).length && !d.adjust.length;
    // Un plan sans validations met à jour le plan et garde ce qui est déjà validé.
    if (old && fresh) { const pots = new Set(d.plan.pots.map(p => p.id)); d.done = old.done; d.adjust = old.adjust.filter(a => pots.has(a.pot)); d.btc = old.btc; d.saved = old.saved; }
    const oldDoc = DOC; let kept = true; if (doc) { DOC = doc; try { await db("readwrite", s => s.put(doc, "plan")); } catch (e) { kept = false; } }
    S = d; memo.clear(); if (old && fresh) S.done = remap(old.done); month = null; save(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if (location.hash !== "#mois") location.hash = "#mois"; render(); if (!kept) return toast("Plan importé, mais le document ne tient pas dans la mémoire de ce navigateur.");
    toast(old ? (fresh ? "Plan mis à jour, tes validations sont gardées." : "Sauvegarde restaurée.") : "C'est prêt.", old && (() => { S = old; if (doc) { DOC = oldDoc; db("readwrite", s => oldDoc ? s.put(oldDoc, "plan") : s.delete("plan")).catch(() => {}); } memo.clear(); save(); render(); }));
  };
  f.click();
}
function vHello() {
  const ios = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  view.innerHTML = `<div class="hello"><h1>Valide tes virements, regarde ton épargne monter</h1>
  ${ios ? `<div class="card"><h3>1. Ajoute l'appli à ton écran d'accueil</h3><p class="soft">Touche Partager, puis « Sur l'écran d'accueil ». Ouvre-la ensuite depuis son icône : tes données y sont mieux conservées.</p></div>` : ""}
  <div class="card"><h3>${ios ? "2. " : ""}Importe ton plan</h3><p class="soft" style="margin-bottom:14px">Une seule fois. Il reste sur cet appareil, rien n'est envoyé en ligne.</p><button class="btn sun wide" id="im">Choisir mon fichier</button></div></div>`;
  $("#im").onclick = pick;
}

/* ---------- Démarrage ---------- */
function render() {
  const nav = $("nav"); nav.hidden = !S; if (!S) return vHello();
  const page = ["#progression", "#marche", "#plan"].includes(location.hash) ? location.hash : "#mois"; $$("a", nav).forEach(a => a.hash === page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  page === "#plan" ? vPlan() : page === "#marche" ? vMarket() : page === "#progression" ? vProg() : vMois();
}
addEventListener("hashchange", () => { if (dlg.open) dlg.close(); if ($("#zoom").open) $("#zoom").close(); render(); scrollTo(0, 0); });
addEventListener("storage", e => { if (e.key === KEY) { load(); memo.clear(); render(); } });
let rz, seenDay = new Date().toDateString(); addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(drawChart, 120); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && new Date().toDateString() !== seenDay) { seenDay = new Date().toDateString(); month = null; if (!dlg.open && location.hash !== "#plan") render(); } });
load(); render();
db("readonly", s => s.get("plan")).then(d => { if (d && !DOC) { DOC = cleanDoc(d); if (S && location.hash === "#plan") render(); } }).catch(() => {});
document.addEventListener("visibilitychange", () => { if (!document.hidden && S && location.hash === "#marche") mkLoad(); });
// Mise à jour automatique : iOS garde l'appli ouverte des jours en mémoire, on cherche donc une nouvelle version à chaque retour.
// Changer CACHE dans sw.js à chaque publication suffit à la déclencher.
if ("serviceWorker" in navigator) {
  const sw = navigator.serviceWorker, had = !!sw.controller; let reg = null, fresh = false;
  const reload = () => { if (fresh && !dlg.open && !$("#zoom").open) { fresh = false; location.reload(); } };
  sw.addEventListener("controllerchange", () => { fresh = had; reload(); });
  for (const d of [dlg, $("#zoom")]) d.addEventListener("close", () => setTimeout(reload));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && reg) reg.update().catch(() => {}); });
  sw.register("sw.js", { updateViaCache: "none" }).then(r => { reg = r; }).catch(() => {});
}
