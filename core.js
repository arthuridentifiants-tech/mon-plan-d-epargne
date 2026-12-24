"use strict";
/* Calculs du plan. Aucun montant personnel ici : tout vient du fichier importé par l'utilisateur. */
const MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const ABR = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = a => r2(a.reduce((x, y) => x + y, 0));
const isM = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || "");
const mi = s => { const [y, m] = s.split("-").map(Number); return y * 12 + m - 1; };
const ms = i => Math.floor(i / 12) + "-" + String(i % 12 + 1).padStart(2, "0");
const mName = s => MOIS[mi(s) % 12] + " " + Math.floor(mi(s) / 12);
const mShort = s => ABR[mi(s) % 12] + " " + Math.floor(mi(s) / 12);
const cap = s => s[0].toUpperCase() + s.slice(1);
let clock = () => new Date();
const nowI = () => { const d = clock(); return d.getFullYear() * 12 + d.getMonth(); };
const eur = n => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(r2(n)) ? 0 : 2, maximumFractionDigits: 2 }).format(r2(n) || 0);
function num(s) { s = String(s).replace(/[\s\u00a0\u202f€%]/g, "").replace(",", "."); if (s === "") return null; return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; }

const startI = S => mi(S.start);
const incomeAt = (S, i) => { const l = S.incomes.filter(x => mi(x.from) <= i).sort((a, b) => mi(b.from) - mi(a.from))[0] || S.incomes[0]; return l ? l.amount : 0; };
const signed = (S, i) => !!S.house.signed && i >= mi(S.house.signed);
const born = (S, i) => !!S.baby.month && i >= mi(S.baby.month);

function houseCalc(h) {
  const notary = h.price * h.notary / 100, loan = Math.max(0, h.price + notary + (h.works || 0) - h.mine - h.other), r = h.rate / 1200, n = h.years * 12;
  const credit = r ? loan * r / (1 - Math.pow(1 + r, -n)) : loan / n, ins = loan * h.insurance / 1200, monthly = credit + ins;
  return { notary, loan, monthly, mine: monthly * h.share / 100, ratio: monthly / (h.incomeMine + h.incomeOther) * 100 };
}
// Dépenses du mois : après l'achat le crédit remplace le loyer, après la naissance le budget bébé s'ajoute.
function expensesAt(S, i) {
  let l = S.expenses.map(e => ({ ...e }));
  if (signed(S, i)) l = l.map(e => e.rent ? { ...e, name: "Crédit de la maison (ma part)", desc: "Remplace le loyer.", amount: Math.round(houseCalc(S.house).mine) } : e);
  if (born(S, i)) l.push({ id: "bebe", name: "Budget bébé (ma part)", amount: S.baby.cost, acct: S.invAcct });
  return l;
}
const refundsAt = (S, i) => S.refunds.filter(r => !(r.rent && signed(S, i)));
const setupMoves = (S, gid, onlyDone) => sum(S.setup.filter(t => t.items && (!onlyDone || t.done)).map(t => t.items[gid] || 0));

function balance(S, g, upTo = Infinity) {
  let t = g.initial + setupMoves(S, g.id, true);
  for (const [m, acts] of Object.entries(S.ledger)) if (mi(m) <= upTo) for (const a of Object.values(acts)) if (a.items) t += a.items[g.id] || 0;
  for (const a of S.adjust) if (a.goal === g.id && mi(a.month) <= upTo) t += a.amount;
  return r2(t);
}
function planned(S, g, i) {
  if (g.after === "house") {
    if (!signed(S, i)) return 0;
    // Première échéance : l'année suivant l'achat. On étale juste ce qu'il faut jusque-là.
    const pay = (g.pays || [])[0], s0 = mi(S.house.signed), first = pay ? (Math.floor(s0 / 12) + 1) * 12 + pay.month - 1 : 0;
    return pay && i < first ? Math.ceil(pay.amount / (first - s0)) : g.monthly || 0;
  }
  if (g.stopAt === "house" && signed(S, i)) return 0;
  return sum(g.plan.filter(p => mi(p.from) <= i && i <= mi(p.to)).map(p => p.amount));
}
// Versement du mois : rien si l'objectif est déjà atteint.
const hit = (g, b) => b >= g.target * 0.998;
const goalAmt = (S, g, i) => g.kind === "goal" && (g.used || hit(g, balance(S, g, i - 1))) ? 0 : planned(S, g, i);
function paysAt(S, g, i) {
  if (g.after === "house" && (!S.house.signed || i <= mi(S.house.signed) || Math.floor(i / 12) === Math.floor(mi(S.house.signed) / 12))) return 0;
  return sum((g.pays || []).filter(p => p.at ? mi(p.at) === i : i >= startI(S) && p.month === i % 12 + 1).map(p => p.amount));
}
// Solde attendu à la fin du mois i si le plan est suivi à la lettre.
function expected(S, g, i) {
  let t = g.initial + setupMoves(S, g.id, false);
  for (let k = startI(S); k <= i; k++) t += planned(S, g, k) - paysAt(S, g, k);
  return r2(g.kind === "goal" ? Math.min(t, Math.max(g.target, g.initial)) : t);
}
const available = (S, i) => r2(incomeAt(S, i) + sum(refundsAt(S, i).map(r => r.amount)) - sum(expensesAt(S, i).map(e => e.amount)));
const bourseAt = (S, i) => r2(available(S, i) - sum(S.goals.map(g => goalAmt(S, g, i))));

const week = w => Math.round(w * 52 / 12);
function invested(S, id, upTo = Infinity) {
  let t = 0;
  for (const [m, acts] of Object.entries(S.ledger)) if (mi(m) <= upTo) for (const a of Object.values(acts)) if (a.inv) t += a.inv[id] || 0;
  if (id === "cash") t -= sum(S.buys.filter(b => mi(b.date.slice(0, 7)) <= upTo).map(b => b.amount));
  return r2(t);
}
function investAt(S, i) {
  const v = S.inv, total = Math.max(0, bourseAt(S, i)); let left = total; const out = [];
  const add = (id, name, tick, amt, desc) => { amt = Math.max(0, Math.min(amt, left)); left = r2(left - amt); out.push({ id, name, tick, amt, desc }); };
  const low = week(v.btc.low), high = week(v.btc.high);
  add("btc", "Bitcoin", "BTC", low, `${v.btc.bull ? v.btc.low : v.btc.high} € par semaine, marché ${v.btc.bull ? "haussier" : "baissier"}`);
  add("ftse", v.world.name, "ALL", week(v.world.weekly), v.world.desc);
  // Mois du plan pas encore validés avant celui-ci : on suppose que la réserve se remplit comme prévu.
  const base = Math.max(nowI(), startI(S)), cur = S.ledger[ms(base)] || {};
  const ahead = Math.max(0, i - base - (i > base && (cur.cash || cur["i:cash"]) ? 1 : 0)) * v.cash.monthly;
  const room = Math.max(0, v.cash.cap - invested(S, "cash", i - 1) - ahead);
  add("cash", v.cash.name, v.cash.tick, Math.min(v.cash.monthly, room), v.cash.desc);
  // Répartition au plus juste : on arrondit, puis on donne les euros restants aux plus grandes décimales.
  const W = sum(v.etfs.map(e => e.w)) || 1, whole = Math.floor(left), parts = v.etfs.map((e, k) => { const x = whole * e.w / W; return { e, k, a: Math.floor(x + 1e-9), f: r2(x - Math.floor(x + 1e-9)) }; });
  let rest = whole - sum(parts.map(p => p.a));
  [...parts].sort((a, b) => b.f - a.f || ((a.e.main ? 1 : 0) - (b.e.main ? 1 : 0)) || b.e.w - a.e.w || a.k - b.k).forEach(p => { if (rest > 0) { p.a++; rest--; } });
  if (!v.btc.bull) { const main = parts.find(p => p.e.main) || parts[0], d = main ? Math.min(high - low, main.a) : 0; if (main) { main.a -= d; out[0].amt = r2(out[0].amt + d); } }
  parts.forEach(p => out.push({ id: p.e.id, name: p.e.name, tick: p.e.tick, amt: p.a, desc: p.e.desc }));
  return out;
}

// La réserve de cash peut être sur un compte à part : elle devient alors un virement.
const cashApart = S => !!S.inv.cash.acct && S.inv.cash.acct !== S.invAcct;
const cashAt = (S, i) => (investAt(S, i).find(a => a.id === "cash") || { amt: 0 }).amt;
// Virements du mois, à partir du compte qui reçoit le salaire.
function transfersAt(S, i) {
  const out = [], ex = expensesAt(S, i), acct = id => (S.accounts.find(a => a.id === id) || {}).name || id;
  for (const e of ex.filter(e => e.acct !== S.invAcct && e.acct !== S.source)) out.push({ id: "x:" + e.id, to: acct(e.acct), name: e.name, amt: e.amount, desc: e.desc || "", c: "--ink" });
  for (const v of S.envs) {
    const gs = S.goals.filter(g => g.env === v.id).map(g => [g, goalAmt(S, g, i)]).filter(x => x[1] > 0);
    if (gs.length) out.push({ id: "e:" + v.id, to: acct(v.acct), name: v.name, amt: sum(gs.map(x => x[1])), parts: gs.map(([g, a]) => ({ id: g.id, name: g.name, amt: a })), desc: v.how || "", c: v.color });
  }
  const daily = ex.filter(e => e.acct === S.invAcct), apart = cashApart(S) ? cashAt(S, i) : 0, b = r2(Math.max(0, bourseAt(S, i)) - apart);
  if (apart) out.push({ id: "cash", asset: "cash", to: acct(S.inv.cash.acct), name: "réserve de cash", amt: apart, desc: S.inv.cash.desc, c: "--bourse" });
  out.push({ id: "tr", to: acct(S.invAcct), name: "Bourse et dépenses du mois", amt: r2(sum(daily.map(e => e.amount)) + b), desc: `${eur(b)} à investir et ${eur(sum(daily.map(e => e.amount)))} pour ${daily.map(e => e.name.toLowerCase()).join(", ") || "tes dépenses"}`, c: "--bourse" });
  return out;
}
const transferKey = (S, i) => transfersAt(S, i).map(t => t.id + t.amt).join("|");
function periods(S, from, to) {
  const out = [];
  for (let i = from; i <= to; i++) { const k = transferKey(S, i), l = out.at(-1); if (l && l.k === k) l.to = i; else out.push({ k, from: i, to: i }); }
  return out;
}
function changesAt(S, i) {
  if (i <= startI(S)) return [];
  const a = transfersAt(S, i - 1), b = transfersAt(S, i), out = [];
  for (const id of new Set([...a, ...b].map(t => t.id))) { const x = a.find(t => t.id === id), y = b.find(t => t.id === id), p = x ? x.amt : 0, q = y ? y.amt : 0; if (p !== q) out.push({ id, name: (y || x).to + ", " + (y || x).name, from: p, to: q }); }
  return out;
}
const envAt = (S, id, i) => r2(sum(S.goals.filter(g => g.env === id).map(g => goalAmt(S, g, i))));
const tasksAt = (S, i) => S.tasks.filter(t => t.month ? mi(t.month) === i : i >= startI(S) && (t.monthly ? !t.env || envAt(S, t.env, i) > 0 : t.yearly === i % 12 + 1));

function actionsAt(S, i) {
  const G = [], m = ms(i), led = S.ledger[m] || {};
  const mk = a => ({ ...a, done: led[a.id] || null });
  G.push({ title: "Mes virements", list: transfersAt(S, i).map(t => mk({ ...t, kind: "transfer", title: t.to + " : " + t.name })) });
  G.push({ title: "Mes investissements", list: investAt(S, i).filter(a => (a.amt > 0 && !(a.id === "cash" && cashApart(S))) || led["i:" + a.id]).map(a => mk({ id: "i:" + a.id, kind: "invest", asset: a.id, title: a.name, amt: a.amt, desc: a.desc, c: "--bourse" })) });
  const pays = S.goals.map(g => [g, paysAt(S, g, i)]).filter(x => x[1] > 0);
  if (pays.length) G.push({ title: "À payer ce mois-ci", list: pays.map(([g, a]) => mk({ id: "p:" + g.id, kind: "pay", goal: g.id, title: "Payer : " + g.name, amt: a, desc: `Vire la somme depuis ${(S.envs.find(e => e.id === g.env) || {}).name || "ton enveloppe"} avant le prélèvement.`, c: "--ldds" })) });
  const todo = [], ch = changesAt(S, i);
  if (ch.length) todo.push({ id: "chg", title: "Modifier mes virements automatiques", desc: ch.map(c => `${c.name} : ${eur(c.from)} → ${eur(c.to)}`).join("\n") });
  todo.push({ id: "btc", title: "Vérifier la règle Bitcoin", desc: "Compare le prix à sa moyenne des 200 derniers jours, dans l'onglet Bourse." });
  tasksAt(S, i).forEach(t => todo.push({ id: "k:" + t.id, title: t.title, desc: t.text, ...(t.env ? { amt: envAt(S, t.env, i) } : {}) }));
  if (S.house.signed && mi(S.house.signed) === i) S.goals.filter(g => g.useAt === "house").forEach(g => { const b = balance(S, g, i); if (b > 0 || led["p:" + g.id]) todo.push({ id: "p:" + g.id, kind: "pay", goal: g.id, amt: b, title: "Utiliser : " + g.name, desc: "Débloque la somme pour l'achat de la maison." }); });
  if (S.baby.month && mi(S.baby.month) === i) S.goals.filter(g => g.useAt === "baby").forEach(g => { const b = balance(S, g, i); if (b > 0 || led["p:" + g.id]) todo.push({ id: "p:" + g.id, kind: "pay", goal: g.id, amt: b, title: "Utiliser : " + g.name, desc: "Retire la somme pour l'arrivée du bébé." }); });
  G.push({ title: "À faire", list: todo.map(t => mk({ kind: "todo", c: "--ink", ...t })) });
  return G.filter(g => g.list.length);
}
const progress = G => { const l = G.flatMap(g => g.list); return [l.filter(a => a.done).length, l.length]; };

function status(S, g) {
  const b = balance(S, g);
  if (g.used) return { cls: "soft", text: "Utilisé" };
  if (g.kind === "goal" && hit(g, b)) return { cls: "good", text: "✓ Objectif atteint" };
  if (g.after === "house" && !signed(S, nowI())) return { cls: "soft", text: "En attente" };
  if (nowI() < startI(S)) return { cls: "soft", text: "Dès " + mShort(S.start) };
  const e = expected(S, g, nowI() - 1), i = nowI(), tol = Math.max(5, planned(S, g, i) / 2), d = r2(b - e);
  const thisMonth = planned(S, g, i) - paysAt(S, g, i);
  if (d < -tol && !(thisMonth < 0 && d >= thisMonth - tol)) return { cls: "bad", text: "! En retard de " + eur(Math.round(-d)) };
  if (d - Math.max(0, thisMonth) > tol) return { cls: "good", text: "✓ En avance de " + eur(Math.round(d - Math.max(0, thisMonth))) };
  return { cls: "good", text: "✓ Dans les temps" };
}
// Mois où l'objectif sera atteint au rythme du plan.
function reach(S, g) {
  let b = balance(S, g); if (hit(g, b)) return null;
  const led = S.ledger[ms(nowI())] || {}, already = led["e:" + g.env] ? 1 : 0;
  for (let i = Math.max(startI(S), nowI() + already), k = 0; k < 480; i++, k++) { b += planned(S, g, i); if (hit(g, b)) return i; }
  return undefined;
}

/* ---------- Données ---------- */
function blankPlan() {
  const d = clock(), start = ms(d.getFullYear() * 12 + d.getMonth());
  return { v: 2, title: "Mon plan d'épargne", start, source: "courant", invAcct: "courtier", incomes: [{ from: start, amount: 0 }], refunds: [], expenses: [],
    accounts: [{ id: "courant", name: "Compte courant" }, { id: "banque", name: "Banque" }, { id: "courtier", name: "Courtier" }],
    envs: [{ id: "ldds", name: "LDDS", color: "--ldds", acct: "banque", role: "Les factures de l'année" }, { id: "la", name: "Livret A", color: "--la", acct: "banque", role: "Ma sécurité" }, { id: "av", name: "Assurance vie", color: "--av", acct: "banque", role: "Mes projets" }],
    projects: [{ id: "secu", name: "Sécurité" }, { id: "annee", name: "Factures de l'année" }, { id: "maison", name: "Maison" }],
    goals: [], setup: [], tasks: [], strategy: [], notes: [], stocks: [], checks: {}, buys: [], values: {}, ledger: {}, adjust: [], logos: true, lastExport: null,
    inv: { btc: { low: 0, high: 0, bull: true }, world: { name: "ETF monde", weekly: 0, desc: "" }, cash: { name: "Réserve de cash", tick: "CASH", monthly: 0, cap: 0, desc: "" }, etfs: [{ id: "monde", name: "ETF monde", tick: "ETF", w: 100, desc: "", main: true }] },
    house: { price: 250000, notary: 8, works: 0, mine: 0, other: 0, rate: 3.4, years: 25, insurance: 0.3, share: 50, incomeMine: 0, incomeOther: 0, signed: null }, baby: { cost: 250, month: null } };
}
// Contrôle un fichier importé : types, mois et identifiants. Tout texte est échappé à l'affichage.
function clean(d) {
  const bad = w => { throw new Error("format : " + w); };
  if (!d || d.v !== 2) bad("version");
  const B = blankPlan(), S = { ...B, ...JSON.parse(JSON.stringify(d)) };
  const id = x => typeof x === "string" && /^[\w:.-]+$/.test(x) ? x : bad("identifiant"), n = x => typeof x === "number" && isFinite(x) ? x : bad("montant"), t = x => typeof x === "string" ? x : "", M = x => isM(x) ? x : bad("mois"), arr = k => Array.isArray(S[k]) ? S[k] : bad(k);
  M(S.start); id(S.source); id(S.invAcct);
  arr("incomes").forEach(x => { M(x.from); n(x.amount); }); if (!S.incomes.length) bad("revenu");
  for (const k of ["refunds", "expenses"]) arr(k).forEach(x => { id(x.id); x.name = t(x.name); n(x.amount); });
  for (const k of ["accounts", "envs", "projects"]) arr(k).forEach(x => { id(x.id); x.name = t(x.name); });
  S.envs.forEach(e => { if (!/^--[a-z]+$/.test(e.color)) e.color = "--ldds"; });
  arr("goals").forEach(g => { id(g.id); id(g.env); g.name = t(g.name); n(g.target); n(g.initial); g.kind = g.kind === "prov" ? "prov" : "goal"; g.plan = (g.plan || []).map(p => ({ from: M(p.from), to: M(p.to), amount: n(p.amount) })); g.pays = (g.pays || []).map(p => p.at ? { at: M(p.at), amount: n(p.amount) } : { month: n(p.month), amount: n(p.amount) }); if (g.deadline) M(g.deadline); });
  arr("setup").forEach(x => { id(x.id); if (x.items) Object.values(x.items).forEach(n); });
  arr("tasks").forEach(x => { id(x.id); if (x.env) id(x.env); if (x.month) M(x.month); else if (x.monthly) x.monthly = true; else n(x.yearly); });
  if (S.inv.cash.acct) id(S.inv.cash.acct);
  for (const k of ["strategy", "notes", "buys", "adjust"]) arr(k);
  arr("stocks").forEach(x => { id(x.id); if (x.isin && !/^[A-Z0-9]{12}$/.test(x.isin)) x.isin = ""; if (x.url && !/^https:\/\/claude\.ai\//.test(x.url)) x.url = ""; });
  S.buys.forEach(b => { n(b.amount); if (!/^\d{4}-\d\d-\d\d$/.test(b.date)) bad("date"); });
  S.adjust.forEach(a => { id(a.goal); M(a.month); n(a.amount); });
  for (const [m, acts] of Object.entries(S.ledger)) { M(m); for (const a of Object.values(acts)) { for (const o of [a.items, a.inv]) if (o) Object.values(o).forEach(n); } }
  S.inv.etfs.forEach(e => { id(e.id); n(e.w); }); [S.inv.btc.low, S.inv.btc.high, S.inv.world.weekly, S.inv.cash.monthly, S.inv.cash.cap, S.baby.cost].forEach(n);
  for (const k of ["price", "notary", "works", "mine", "other", "rate", "years", "insurance", "share", "incomeMine", "incomeOther"]) n(S.house[k]);
  if (S.house.signed) M(S.house.signed); if (S.baby.month) M(S.baby.month);
  return S;
}
if (typeof module !== "undefined") module.exports = { mi, ms, transfersAt, investAt, bourseAt, available, balance, expected, periods, actionsAt, status, reach, houseCalc, clean, blankPlan, changesAt, paysAt, setClock: f => clock = f };
