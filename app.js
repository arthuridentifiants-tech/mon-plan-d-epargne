"use strict";
/* Interface. Les données restent dans le navigateur (localStorage). */
const KEY = "mon-plan-v2";
let S = null, damaged = false;
try { const raw = localStorage.getItem(KEY); if (raw) S = clean(JSON.parse(raw)); }
catch (e) { try { const raw = localStorage.getItem(KEY); if (raw) { localStorage.setItem(KEY + "-illisible", raw); damaged = true; } } catch (_) {} }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { toast("Enregistrement impossible : ce navigateur bloque le stockage."); return false; } }

const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const view = $("#view"), dlg = $("#dlg");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";"), nl = s => esc(s).replace(/\n/g, "<br>");
let tt; function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => el.hidden = true, 4500); }
const val = n => n == null ? "" : String(r2(n)).replace(".", ",");
const field = (id, label, v, hint = "", type = "decimal") => `<label for="${id}">${label}${hint ? `<small>${hint}</small>` : ""}<input id="${id}" ${type === "text" ? 'maxlength="120"' : type === "month" ? 'type="month" placeholder="AAAA-MM"' : 'inputmode="decimal"'} autocomplete="off" value="${type === "decimal" ? val(v) : esc(v ?? "")}"></label>`;
const env = id => S.envs.find(e => e.id === id) || { name: "", color: "--ink" };
const goal = id => S.goals.find(g => g.id === id);
const pct = (a, b) => b > 0 ? Math.max(0, Math.min(100, a / b * 100)) : 0;
const uid = () => "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function open(html, setup) { dlg.innerHTML = `<form novalidate>${html}</form>`; const f = $("form", dlg); f.onsubmit = e => e.preventDefault(); $$("[data-x]", dlg).forEach(b => b.onclick = () => dlg.close()); setup && setup(f); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const buttons = (ok = "Enregistrer", extra = "") => `<p class="err" role="alert"></p><div class="row"><button class="main" type="submit">${ok}</button><button type="button" data-x>Annuler</button>${extra}</div>`;
const fail = t => { $(".err", dlg).textContent = t; };
const commit = t => { if (save()) toast(t); dlg.close(); render(); };
// Bouton à confirmer d'un second appui.
function arm(b, text, fn) { let a = false; b.onclick = () => { if (!a) { a = true; b.textContent = text; return; } fn(); }; }

/* ---------- Accueil sans plan ---------- */
function vWelcome() {
  $("nav").hidden = true;
  view.innerHTML = `<h1>Ton plan d'épargne, mois après mois</h1><p style="margin-top:.8rem">Valide tes virements, suis chaque objectif et garde tes règles d'investissement sous la main.</p>
  <div class="card sun"><h3>Tu as déjà un fichier de plan ?</h3><p>Importe-le une seule fois. Tout se remplit automatiquement.</p><div class="row"><button class="main" id="w-im">Importer mon plan</button></div></div>
  <div class="card"><h3>Pas de fichier ?</h3><p>Pars d'un plan vide et ajoute tes revenus, tes dépenses et tes objectifs.</p><div class="row"><button id="w-new">Commencer un plan vide</button></div></div>
  <p class="soft small" style="margin-top:1.2rem">Tes montants restent sur cet appareil. Sur iPhone, ajoute d'abord l'appli à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil »), et importe ton plan depuis cette icône.</p>`;
  $("#w-im").onclick = pickFile; $("#w-new").onclick = () => { S = blankPlan(); save(); location.hash = "#reglages"; render(); };
}
function pickFile() {
  const f = document.createElement("input"); f.type = "file"; f.accept = ".json,application/json,text/plain";
  f.onchange = async () => { if (!f.files[0]) return; let d; try { d = clean(JSON.parse(await f.files[0].text())); } catch (e) { return toast("Ce fichier n'est pas un plan d'épargne valide. Rien n'a été modifié."); } askImport(d); };
  f.click();
}
function askImport(d) {
  const go = () => { S = d; save(); $("nav").hidden = false; if (dlg.open) dlg.close(); location.hash = "#mois"; render(); toast("Plan importé."); };
  if (!S) return go();
  // Mise à jour du plan : on peut garder ce qui a déjà été validé dans l'appli.
  const fresh = !Object.keys(d.ledger).length && !d.buys.length, mine = Object.keys(S.ledger).length || S.buys.length || S.adjust.length || Object.keys(S.checks).length || S.setup.some(t => t.done);
  const merge = () => {
    for (const k of ["ledger", "buys", "checks", "values", "lastExport"]) d[k] = S[k];
    d.adjust = S.adjust.filter(a => d.goals.some(g => g.id === a.goal));
    d.setup.forEach(t => { const o = S.setup.find(x => x.id === t.id); if (o && o.done) t.done = o.done; });
    d.goals.forEach(g => { const o = goal(g.id); if (o && o.used) g.used = o.used; });
    d.house.signed = S.house.signed; d.baby.month = S.baby.month; for (const k of ["bull", "at", "price", "avg"]) if (S.inv.btc[k] !== undefined) d.inv.btc[k] = S.inv.btc[k];
  };
  open(`<h1>Remplacer ton plan ?</h1><p>Le fichier contient ${d.goals.length} objectifs et ${Object.keys(d.ledger).length} mois validés. ${fresh && mine ? "Tes montants et tes objectifs seront remplacés par ceux du fichier." : "Tout ce qui est dans l'appli sera remplacé."}</p>${fresh && mine ? `<label class="chk"><input type="checkbox" id="im-k" checked><span>Garder mes mois validés, mes achats et mes analyses</span></label>` : ""}${buttons("Remplacer")}`, f => f.onsubmit = e => { e.preventDefault(); if ($("#im-k") && $("#im-k").checked) merge(); go(); });
}

/* ---------- Ce mois ---------- */
let monthSel = null, setupOpen = false;
const curMonth = () => Math.max(nowI(), startI(S));
function vMois() {
  if (monthSel == null) monthSel = curMonth();
  const i = monthSel, m = ms(i), G = actionsAt(S, i), [d, n] = progress(G), before = nowI() < startI(S), todoSetup = S.setup.filter(t => !t.done);
  const late = []; for (let k = startI(S); k < nowI(); k++) { const g = actionsAt(S, k)[0]; if (g && g.list.some(a => !a.done)) late.push(k); }
  const chk = a => `<div class="act ${a.done ? "done" : ""}" style="--c:var(${a.c})"><button class="tick" data-act="${esc(a.id)}" aria-pressed="${!!a.done}" aria-label="${a.done ? "Annuler" : "Valider"} : ${esc(a.title)}"><span>${a.done ? "✓" : ""}</span></button>
    <div><div class="t">${esc(a.title)}</div>${a.desc ? `<div class="small soft">${nl(a.desc)}</div>` : ""}${a.parts && a.parts.length ? `<div class="small">${a.parts.map(p => `${esc(p.name)}&nbsp;: <strong>${eur(a.done && a.done.items ? a.done.items[p.id] || 0 : p.amt)}</strong>`).join("<br>")}</div>` : ""}</div>
    <div class="amt">${a.amt != null ? `<div class="n mid">${eur(a.done && a.done.amt != null ? a.done.amt : a.amt)}</div>` : ""}${a.kind !== "todo" && a.id !== "tr" && !a.id.startsWith("x:") ? `<button class="link" data-amt="${esc(a.id)}">Autre montant</button>` : ""}</div></div>`;
  view.innerHTML = `<div class="between"><button id="m-p" aria-label="Mois précédent" ${i <= startI(S) ? "disabled" : ""}>←</button><h1 style="text-align:center;flex:1">${cap(mName(m))}</h1><button id="m-n" aria-label="Mois suivant">→</button></div>
  ${i !== curMonth() ? `<p style="text-align:center"><button class="link" id="m-c">Revenir à ${mName(ms(curMonth()))}</button></p>` : ""}
  ${late.length && i === curMonth() ? `<div class="card"><h3 class="bad">${late.length === 1 ? "Un mois n'est pas terminé" : late.length + " mois ne sont pas terminés"}</h3><div class="row">${late.slice(0, 6).map(k => `<button data-go="${k}">${mShort(ms(k))}</button>`).join("")}</div></div>` : ""}
  ${todoSetup.length ? `<details class="card sun" ${before || setupOpen ? "open" : ""} id="m-setup"><summary><span class="n mid" style="white-space:normal">Pour démarrer : encore ${todoSetup.length} étape${todoSetup.length > 1 ? "s" : ""}</span></summary><p>${before ? `Ton plan commence en ${mName(S.start)}. ` : ""}À faire une seule fois.</p>${S.setup.map(t => `<div class="act ${t.done ? "done" : ""}" style="--c:#16213e;border-color:rgba(22,33,62,.2)"><button class="tick" data-setup="${esc(t.id)}" aria-pressed="${!!t.done}" aria-label="${esc(t.title)}"><span>${t.done ? `<b style="color:#ffd23f">✓</b>` : ""}</span></button><div style="grid-column:span 2"><div class="t">${esc(t.title)}</div>${t.done ? "" : `<div class="small soft">${nl(t.text)}</div>`}</div></div>`).join("")}</details>` : ""}
  <div class="card night"><div class="between"><h3>${d === n ? "Mois terminé, bravo" : `${d} action${d > 1 ? "s" : ""} sur ${n}`}</h3><span class="n mid">${Math.round(pct(d, n))} %</span></div><div class="meter" style="--c:var(--sun)"><i style="width:${pct(d, n)}%"></i></div>
  <div class="grid3"><div><div class="small soft">Je reçois</div><div class="n mid">${eur(incomeAt(S, i) + sum(refundsAt(S, i).map(r => r.amount)))}</div></div><div><div class="small soft">Je répartis</div><div class="n mid">${eur(available(S, i))}</div></div><div><div class="small soft">Dont bourse</div><div class="n mid">${eur(bourseAt(S, i))}</div></div></div></div>
  ${bourseAt(S, i) < 0 ? `<div class="card"><h3 class="bad">Il manque ${eur(-bourseAt(S, i))} ce mois-ci</h3><p>Tes objectifs demandent plus que ce qu'il te reste. Réduis un versement ou repousse une date dans Objectifs.</p></div>` : ""}
  ${G.map((g, k) => { const left = g.list.filter(a => !a.done).length; return `<div class="card"><div class="between"><h2 style="margin:0">${g.title}</h2>${left > 1 && g.title !== "À faire" ? `<button class="link" data-all="${k}">Tout valider</button>` : ""}</div>${k === 0 ? `<p class="small soft">Depuis ${esc((S.accounts.find(a => a.id === S.source) || {}).name)}. Une ligne = un virement.</p>` : ""}${g.list.map(chk).join("")}</div>`; }).join("")}`;
  if ($("#m-setup")) $("#m-setup").ontoggle = e => setupOpen = e.target.open;
  const find = id => G.flatMap(g => g.list).find(a => a.id === id), go = k => { monthSel = k; render(); scrollTo(0, 0); };
  $("#m-p").onclick = () => go(i - 1); $("#m-n").onclick = () => go(i + 1); if ($("#m-c")) $("#m-c").onclick = () => go(curMonth());
  $$("[data-go]").forEach(b => b.onclick = () => go(Number(b.dataset.go)));
  $$("[data-act]").forEach(b => b.onclick = () => { const a = find(b.dataset.act); a.done ? undo(m, a.id) : validate(m, a); keep(`[data-act="${CSS.escape(a.id)}"]`); });
  $$("[data-amt]").forEach(b => b.onclick = () => editAmount(m, find(b.dataset.amt)));
  $$("[data-all]").forEach(b => b.onclick = () => { G[b.dataset.all].list.filter(a => !a.done).forEach(a => record(m, a)); save(); render(); toast("Tout est validé."); });
  $$("[data-setup]").forEach(b => b.onclick = () => { const t = S.setup.find(x => x.id === b.dataset.setup); t.done = t.done ? null : clock().toISOString().slice(0, 10); keep(`[data-setup="${CSS.escape(t.id)}"]`); });
}
function keep(sel) { const y = scrollY; save(); render(); scrollTo(0, y); const el = $(sel); if (el) el.focus({ preventScroll: true }); }
function record(m, a, items, inv, amt) {
  const e = { at: clock().toISOString().slice(0, 10) };
  if (a.parts) { e.items = items || Object.fromEntries(a.parts.map(p => [p.id, p.amt])); e.amt = sum(Object.values(e.items)); }
  else if (a.asset) { const x = amt ?? a.amt; e.inv = { [a.asset]: x }; e.amt = x; }
  else if (a.kind === "pay") { const x = amt ?? a.amt; e.items = { [a.goal]: -x }; e.amt = x; if (a.title.startsWith("Utiliser")) goal(a.goal).used = m; }
  else if (a.amt != null) e.amt = a.amt;
  (S.ledger[m] = S.ledger[m] || {})[a.id] = e;
}
const validate = (m, a) => { record(m, a); if (mi(m) > nowI() && nowI() >= startI(S)) toast("Validé pour un mois à venir : " + mName(m) + "."); };
function undo(m, id) { const e = S.ledger[m][id]; if (id.startsWith("p:")) { const g = goal(id.slice(2)); if (g && g.used === m) g.used = null; } delete S.ledger[m][id]; if (!Object.keys(S.ledger[m]).length) delete S.ledger[m]; return e; }
function editAmount(m, a) {
  const cur = a.done, parts = a.parts || [{ id: "v", name: "Montant", amt: a.amt }];
  open(`<h1>${esc(a.title)}</h1><p class="soft">${cap(mName(m))}. Indique ce que tu as vraiment versé.</p>${parts.map(p => field("q-" + p.id, esc(p.name), cur ? (cur.items && a.parts ? cur.items[p.id] : cur.amt) : p.amt, `Prévu : ${eur(p.amt)}`)).join("")}${buttons("Valider")}`, f => f.onsubmit = e => {
    e.preventDefault(); const v = parts.map(p => num($("#q-" + CSS.escape(p.id)).value) ?? 0); if (v.some(x => isNaN(x) || x < 0)) return fail("Écris un montant positif, par exemple 150 ou 150,50.");
    if (cur) undo(m, a.id); record(m, a, a.parts ? Object.fromEntries(parts.map((p, k) => [p.id, v[k]])) : null, null, v[0]); commit("Action validée.");
  });
}

/* ---------- Objectifs ---------- */
let groupBy = "projet";
function goalCard(g) {
  const b = balance(S, g), st = status(S, g), v = env(g.env), i = curMonth(), amt = goalAmt(S, g, i), next = [];
  const ex = expected(S, g, Math.max(nowI(), startI(S) - 1));
  let line = "", bar = "";
  if (g.kind === "goal") {
    const r = reach(S, g); bar = `<div class="meter" style="--c:var(${v.color})" role="img" aria-label="${Math.floor(pct(b, g.target))} % atteint"><i style="width:${pct(b, g.target)}%"></i>${!hit(g, b) && !g.used && nowI() >= startI(S) ? `<b style="left:calc(${pct(ex, g.target)}% - 1px)"></b>` : ""}</div>`;
    line = g.used ? `Utilisé en ${mName(g.used)}` : r === null ? "" : r ? `Atteint en <strong class="${g.deadline && r > mi(g.deadline) ? "bad" : ""}">${mName(ms(r))}</strong>${g.deadline ? `, prévu pour ${mName(g.deadline)}` : ""}` : `<span class="bad">Pas atteint avec les versements prévus.</span>`;
  } else {
    let due = null; for (let k = Math.max(nowI(), startI(S)); k < i + 30 && !due; k++) { const p = paysAt(S, g, k); if (p && !(S.ledger[ms(k)] || {})["p:" + g.id]) due = [k, p]; }
    if (due) { bar = `<div class="meter" style="--c:var(${v.color})" role="img" aria-label="${Math.floor(pct(b, due[1]))} % de la prochaine échéance"><i style="width:${pct(b, due[1])}%"></i></div>`; line = `Prochaine échéance&nbsp;: <strong>${eur(due[1])}</strong> en ${mName(ms(due[0]))}`; }
    else line = g.after === "house" ? "Démarre à la signature de la maison." : "Aucune échéance à venir.";
  }
  return `<div class="goal"><div class="between"><h3>${groupBy === "projet" ? `<span class="dot" style="--c:var(${v.color})"></span>` : ""}${esc(g.name)}</h3><button class="link" data-goal="${esc(g.id)}" aria-label="Modifier ${esc(g.name)}">Modifier</button></div>
  ${bar}<div class="between"><span><strong>${eur(b)}</strong>${g.kind === "goal" ? ` sur ${eur(g.target)}` : " de côté"}</span><span class="${st.cls} small">${st.text}</span></div>
  <div class="small soft">${[groupBy === "projet" ? esc(v.name) + "." : "", amt ? `${eur(amt)} en ${mName(ms(i))}.` : "", line ? line.replace(/\.$/, "") + "." : ""].filter(Boolean).join(" ")}</div>
  <details><summary>Pourquoi</summary><p>${nl(g.why)}</p>${g.detail ? `<p class="soft">${nl(g.detail)}</p>` : ""}</details></div>`;
}
function vObjectifs() {
  const act = S.goals.filter(g => !g.used), tot = sum(act.map(g => balance(S, g))), ret = sum(assets().map(a => invested(S, a.id))) + sum(S.buys.map(b => b.amount));
  const groups = groupBy === "projet" ? S.projects.map(p => [p.name, "", S.goals.filter(g => g.proj === p.id)]) : S.envs.map(e => [e.name, e.why || e.role, S.goals.filter(g => g.env === e.id), e.color]);
  const other = S.goals.filter(g => !groups.some(x => x[2].includes(g))); if (other.length) groups.push(["Autres", "", other]);
  view.innerHTML = `<h1>${eur(tot)} pour tes projets</h1><p class="soft">Et ${eur(ret)} investis pour ta retraite depuis ${mName(S.start)}.</p>
  <div class="seg" role="group" aria-label="Regrouper"><button aria-pressed="${groupBy === "projet"}" data-by="projet">Par projet</button><button aria-pressed="${groupBy === "env"}" data-by="env">Par enveloppe</button></div>
  ${nowI() >= startI(S) ? `<p class="small soft">Le trait vertical montre où tu dois être à la fin de ce mois.</p>` : ""}
  ${groups.filter(x => x[2].length).map(([n, why, gs, c]) => { const goals = gs.filter(g => g.kind === "goal" && !g.used), b = sum(goals.map(g => Math.min(balance(S, g), g.target))), t = sum(goals.map(g => g.target)); return `<div class="card" ${c ? `style="--c:var(${c})"` : ""}><div class="between"><h2 style="margin:0" class="${c ? "env" : ""}">${esc(n)}</h2>${goals.length > 1 ? `<span class="n">${Math.round(pct(b, t))} %</span>` : ""}</div>${why ? `<p class="small soft">${esc(why)}</p>` : ""}${goals.length > 1 ? `<p class="small">${eur(b)} sur ${eur(t)}</p>` : ""}${gs.map(goalCard).join("")}</div>`; }).join("")}
  <div class="row"><button class="main" id="g-add">Ajouter un objectif</button></div>
  <h2>Mon avancée</h2>${chart()}`;
  $$("[data-by]").forEach(b => b.onclick = () => { groupBy = b.dataset.by; render(); });
  $$("[data-goal]").forEach(b => b.onclick = () => editGoal(b.dataset.goal)); $("#g-add").onclick = () => editGoal();
}
function chart() {
  const a = startI(S) - 1, end = a + 44, W = Math.max(280, Math.min(720, view.clientWidth - 68)), H = 230, L = 66, B = 28, T = 12, all = (f, i) => sum(S.goals.map(g => f(S, g, i)));
  const plan = [], real = []; for (let i = a; i <= end; i++) plan.push([i, all(expected, i)]); for (let i = a; i <= Math.min(end, nowI()); i++) real.push([i, all(balance, i)]);
  const max = Math.max(1, ...plan.map(p => p[1]), ...real.map(p => p[1])) * 1.06, X = i => L + (i - a) / (end - a) * (W - L - 8), Y = v => H - B - v / max * (H - B - T), step = [1e3, 2e3, 5e3, 1e4, 2e4, 5e4].find(s => max / s <= 5) || 1e5;
  let grid = ""; for (let v = 0; v <= max; v += step) grid += `<line x1="${L}" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--rule)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${eur(v)}</text>`;
  for (let i = a; i <= end; i++) if (i % 12 === 0) grid += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${Math.floor(i / 12)}</text>`;
  const path = l => l.map(([i, v], k) => (k ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join(""), last = real.at(-1);
  const months = Object.keys(S.ledger).sort().reverse();
  return `<div class="card"><div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Épargne des projets : prévue et réelle">${grid}<path d="${path(plan)}" fill="none" stroke="var(--soft)" stroke-width="2" stroke-dasharray="5 5"/>${real.length ? `<path d="${path(real)}" fill="none" stroke="var(--la)" stroke-width="3.5" stroke-linejoin="round"/><circle cx="${X(last[0])}" cy="${Y(last[1])}" r="6" fill="var(--la)"/>` : ""}</svg></div><p class="small soft">Pointillés : le plan. Vert : ce que tu as validé. Hors bourse.</p>
  ${months.length ? `<div class="scroll"><table><thead><tr><th>Mois</th><th>Actions</th><th>Projets</th><th>Bourse</th></tr></thead><tbody>${months.map(m => { const [d, n] = progress(actionsAt(S, mi(m))), l = Object.values(S.ledger[m]); return `<tr><td>${mShort(m)}</td><td>${d}/${n}</td><td>${eur(sum(l.flatMap(x => x.items ? Object.values(x.items) : [])))}</td><td>${eur(sum(l.flatMap(x => x.inv ? Object.values(x.inv) : [])))}</td></tr>`; }).join("")}</tbody></table></div>` : `<p>L'historique se remplira avec tes premières actions validées.</p>`}</div>`;
}
const planRows = l => l.map((p, k) => `<div class="three" data-row><label>De<input type="month" placeholder="AAAA-MM" data-k="from" value="${p.from}"></label><label>À<input type="month" placeholder="AAAA-MM" data-k="to" value="${p.to}"></label><label>€ par mois<input inputmode="decimal" data-k="amount" value="${val(p.amount)}"></label></div>`).join("");
function editGoal(id) {
  const g = goal(id) || { name: "", env: (S.envs.find(e => e.id === "av") || S.envs[0]).id, proj: (S.projects[0] || {}).id, kind: "goal", target: 0, initial: 0, plan: [], why: "", deadline: "" }, b = id ? balance(S, g) : 0;
  open(`<h1>${id ? esc(g.name) : "Nouvel objectif"}</h1>${field("g-n", "Nom", g.name, "", "text")}<div class="two">${field("g-t", g.kind === "prov" ? "Total à payer" : "Montant à atteindre", g.target)}${field("g-b", "Solde aujourd'hui", b)}</div><p class="small soft">Change le solde après un retrait, des intérêts ou un écart avec ta banque.</p>
  <div class="two"><label>Enveloppe<select id="g-e">${S.envs.map(e => `<option value="${esc(e.id)}" ${e.id === g.env ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select></label><label>Projet<select id="g-p">${S.projects.map(p => `<option value="${esc(p.id)}" ${p.id === g.proj ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div>
  ${g.kind === "goal" ? field("g-d", "Date prévue", g.deadline, "", "month") : ""}
  ${g.after === "house" ? field("g-m", "Versement mensuel après l'achat", g.monthly) : `<h2>Versements prévus</h2><div id="g-rows">${planRows(g.plan)}</div><div class="row"><button type="button" id="g-row">Ajouter une période</button>${g.kind === "goal" ? `<button type="button" id="g-auto">Calculer pour tenir la date</button>` : ""}</div>`}
  ${(g.pays || []).length ? `<h2>Échéances à payer</h2>${g.pays.map((p, k) => field("g-pay" + k, p.at ? cap(mName(p.at)) : "Chaque " + MOIS[p.month - 1], p.amount)).join("")}` : ""}
  <label>Pourquoi<textarea id="g-w">${esc(g.why)}</textarea></label><label>Détails<textarea id="g-x">${esc(g.detail)}</textarea></label>${buttons("Enregistrer", id ? `<button type="button" class="link danger" id="g-del">Supprimer</button>` : "")}`, f => {
    const rows = () => $$("[data-row]", dlg).map(r => Object.fromEntries($$("input", r).map(x => [x.dataset.k, x.dataset.k === "amount" ? num(x.value) : x.value.trim()]))).filter(p => p.from || p.to || p.amount);
    if ($("#g-row")) $("#g-row").onclick = () => $("#g-rows").insertAdjacentHTML("beforeend", planRows([{ from: ms(curMonth()), to: ms(curMonth() + 11), amount: 0 }]));
    if ($("#g-auto")) $("#g-auto").onclick = () => { const t = num($("#g-t").value), s = num($("#g-b").value) || 0, d = $("#g-d").value; if (!(t > 0) || !isM(d)) return fail("Indique d'abord le montant et la date prévue.");
      const from = curMonth() + ((S.ledger[ms(curMonth())] || {})["e:" + g.env] ? 1 : 0), n = mi(d) - from + 1; if (n < 1) return fail("Choisis une date à venir.");
      const moved = id && !S.setup.every(x => x.done) ? setupMoves(S, id, false) - setupMoves(S, id, true) : 0, rest = Math.max(0, t - s - moved), a = Math.ceil(rest / n); $("#g-rows").innerHTML = planRows([{ from: ms(from), to: d, amount: a }]); fail(`Il faut ${eur(a)} par mois pendant ${n} mois.`); };
    if (id) arm($("#g-del"), "Confirmer la suppression", () => { S.goals = S.goals.filter(x => x !== g); S.adjust = S.adjust.filter(a => a.goal !== id); commit("Objectif supprimé."); });
    f.onsubmit = e => {
      e.preventDefault(); const name = $("#g-n").value.trim(), t = num($("#g-t").value), nb = num($("#g-b").value) ?? 0, d = $("#g-d") ? $("#g-d").value : "", pl = $("#g-rows") ? rows() : g.plan, mo = $("#g-m") ? num($("#g-m").value) : null, pays = (g.pays || []).map((p, k) => ({ ...p, amount: num($("#g-pay" + k).value) }));
      if (!name) return fail("Donne un nom à l'objectif."); if (!(t > 0)) return fail("Indique un montant à atteindre."); if (isNaN(nb)) return fail("Le solde doit être un nombre."); if (d && !isM(d)) return fail("Écris la date sous la forme 2028-12.");
      if (pl.some(p => !isM(p.from) || !isM(p.to) || p.to < p.from || !(p.amount >= 0))) return fail("Vérifie les périodes : un début, une fin après le début et un montant."); if (mo !== null && !(mo >= 0) || pays.some(p => !(p.amount >= 0))) return fail("Un montant n'est pas valide.");
      Object.assign(g, { name, target: t, env: $("#g-e").value, proj: $("#g-p").value, deadline: d || null, plan: pl, why: $("#g-w").value.trim(), detail: $("#g-x").value.trim() }); if (mo !== null) g.monthly = mo; if (g.pays) g.pays = pays;
      if (!id) { g.id = uid(); g.initial = nb; S.goals.push(g); } else if (nb !== b) S.adjust.push({ goal: id, month: ms(nowI()), amount: r2(nb - b) });
      commit("Objectif enregistré.");
    };
  });
}

/* ---------- Bourse ---------- */
const assets = () => [{ id: "btc", name: "Bitcoin", tick: "BTC", crypto: "BTC" }, { id: "ftse", name: S.inv.world.name, tick: "ALL" }, { id: "cash", name: S.inv.cash.name, tick: S.inv.cash.tick }, ...S.inv.etfs];
// Les logos sont chargés à l'affichage depuis un service public ; sans réseau, le code boursier reste visible.
const logo = x => { const u = !S.logos ? "" : x.crypto ? `https://assets.parqet.com/logos/crypto/${x.crypto}?format=png&size=256` : x.isin ? `https://assets.parqet.com/logos/isin/${x.isin}?format=png&size=256` : ""; return `<span class="logo" aria-hidden="true" data-t="${esc(x.tick || x.id)}">${u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(x.tick || x.id)}</span>`; };
const logoFallback = () => $$(".logo img").forEach(im => { const f = () => im.replaceWith(im.parentNode.dataset.t); im.onerror = f; if (im.complete && !im.naturalWidth) f(); });
const CHECKS = [["L'entreprise est-elle excellente ?", "Il faut les 5.", [["Ses ventes et ses bénéfices montent", "Tendance à la hausse sur 5 à 10 ans."], ["Elle est très rentable", "ROE (bénéfice rapporté aux capitaux propres) au-dessus de 15 %."], ["Ses marges sont stables", "Elle peut augmenter ses prix sans perdre ses clients."], ["Elle a peu de dettes", "Dette nette sous 2,5 fois l'EBITDA."], ["Elle génère du cash", "Flux de trésorerie disponible positif chaque année depuis 5 ans."]]],
  ["Pourquoi baisse-t-elle ?", "Il faut les 3.", [["La cause est passagère", "Tout le marché baisse, un trimestre déçoit, une mauvaise nouvelle temporaire."], ["Aucun signal grave", "Pas de fraude, de perte durable de clients, de dette qui explose ni de prévisions abaissées plusieurs fois."], ["Mon test", "Je peux expliquer en 2 phrases pourquoi elle gagnera plus dans 10 ans."]]],
  ["Le prix est-il vraiment bas ?", "Il en faut au moins 2 sur 3.", [["PER bas par rapport à son passé", "Au moins 20 % sous sa moyenne des 10 dernières années."], ["Beaucoup de cash pour le prix", "Flux de trésorerie disponible d'au moins 5 % de la valeur en bourse."], ["Prix très inférieur à sa valeur", "Au moins 25 % sous mon estimation. Se coche tout seul avec le calcul ci-dessous."]]]];
function verdict(s) {
  const c = S.checks[s.id]; if (s.excluded) return ["no", "Hors méthode"]; if (!c) return ["", "À analyser"];
  const [a, b, d] = [0, 1, 2].map(k => (c["s" + k] || []).filter(Boolean).length);
  if (a === 5 && b === 3 && d >= 2) return ["ok", "Feu vert"]; return ["", `${a + b + d} critères sur 11`];
}
const stockBuys = id => S.buys.filter(b => b.stock === id);
function vBourse() {
  const i = curMonth(), L = investAt(S, i), b = bourseAt(S, i), v = S.inv, cash = invested(S, "cash"), list = assets(), totalIn = r2(sum(list.map(a => invested(S, a.id))) + sum(S.buys.map(x => x.amount)));
  const worth = id => S.values[id] ? S.values[id].v : null, known = [...list.map(a => a.id), ...S.stocks.map(s => s.id)].filter(id => worth(id) != null);
  const w = sum(v.etfs.map(e => e.w)), col = ["--ldds", "--la", "--bourse", "--av", "--pee"];
  const stock = s => { const [c, t] = verdict(s), n = sum(stockBuys(s.id).map(x => x.amount)); return `<button class="stock" data-stock="${esc(s.id)}">${logo({ tick: s.id, isin: s.isin })}<span><strong>${esc(s.name)}</strong><br><span class="small soft">${esc(s.desc)}${s.quality ? ` · qualité ${val(s.quality)}/10` : ""}${n ? `<br>${eur(n)} investis` : ""}</span></span><span class="tag ${c}">${t}</span></button>`; };
  view.innerHTML = `<h1>${eur(b)} à investir en ${mName(ms(i))}</h1><p class="soft">Pour ma retraite, tous les mois, que le marché monte ou baisse.</p>
  <div class="card"><h2 style="margin:0">Ma répartition du mois</h2>${L.filter(a => a.amt > 0).map(a => `<div class="stock">${logo({ tick: a.tick, crypto: a.id === "btc" ? "BTC" : "" })}<span><strong>${esc(a.name)}</strong><br><span class="small soft">${esc(a.desc)}</span></span><span class="n mid">${eur(a.amt)}</span></div>`).join("")}<div class="row"><button class="main" id="b-val">Valider dans « Ce mois »</button><button id="b-ed">Modifier</button></div></div>
  <div class="card" id="btc"><h2 style="margin:0">Ma règle Bitcoin</h2><p>Au-dessus de sa moyenne des 200 derniers jours, j'achète <strong>${eur(v.btc.low)}</strong> par semaine. En dessous, <strong>${eur(v.btc.high)}</strong>, en prenant la différence sur le ${esc((v.etfs.find(e => e.main) || v.etfs[0] || {}).name)}.</p>
  <div class="seg" role="group" aria-label="Marché du Bitcoin"><button data-bull="1" aria-pressed="${!!v.btc.bull}">Haussier</button><button data-bull="0" aria-pressed="${!v.btc.bull}">Baissier</button></div>
  <p class="small soft" id="btc-r">${v.btc.at ? `Vérifié le ${new Date(v.btc.at).toLocaleDateString("fr-FR")} : ${Math.round(v.btc.price).toLocaleString("fr-FR")} $, moyenne ${Math.round(v.btc.avg).toLocaleString("fr-FR")} $.` : "Pas encore vérifié automatiquement."}</p><div class="row"><button id="btc-go">Vérifier maintenant</button></div></div>
  <div class="card"><h2 style="margin:0">Ma réserve de cash</h2><div class="meter" style="--c:var(--bourse)"><i style="width:${pct(cash, v.cash.cap)}%"></i></div><div class="between"><span><strong>${eur(cash)}</strong> sur ${eur(v.cash.cap)}</span><span class="small soft">${esc(cashApart(S) ? (S.accounts.find(a => a.id === v.cash.acct) || {}).name : v.cash.tick)}</span></div>
  <details><summary>Mes règles d'achat</summary><p>Seulement les entreprises de ma liste, après une baisse d'au moins 25 à 30 %, si les 3 étapes sont validées.</p><p>500 € maximum par entreprise, en 3 achats : après 48 h, un mois plus tard, puis après les prochains résultats.</p>${v.cash.half ? "<p>Jamais plus de la moitié de ma réserve pour une même entreprise. L'autre moitié reste prête pour la prochaine occasion.</p>" : ""}<p>Quand la réserve est pleine, les ${eur(v.cash.monthly)} par mois vont sur mes ETF. Après 18 mois sans occasion, tout part sur les ETF.</p></details></div>
  <div class="card"><h2 style="margin:0">Mon portefeuille</h2><p><strong>${eur(totalIn)}</strong> versés depuis ${mName(S.start)}.${known.length ? ` Valeur saisie : <strong>${eur(sum(known.map(worth)))}</strong>.` : ""}</p>
  <div class="bars" aria-hidden="true">${v.etfs.map((e, k) => `<i style="flex:${e.w};--c:var(${col[k % 5]})"></i>`).join("")}</div><p class="small">${v.etfs.map((e, k) => `<span style="white-space:nowrap"><span class="dot" style="--c:var(${col[k % 5]})"></span>${esc(e.name)} ${Math.round(e.w / w * 100)} %</span>`).join(" &nbsp; ")}</p>
  <div class="scroll"><table><thead><tr><th>Actif</th><th>Versé</th><th>Valeur</th></tr></thead><tbody>${list.map(a => `<tr><td>${esc(a.name)}</td><td>${eur(invested(S, a.id))}</td><td><button class="link" data-v="${esc(a.id)}">${worth(a.id) != null ? eur(worth(a.id)) : "Saisir"}</button></td></tr>`).join("")}</tbody></table></div><p class="small soft">La valeur est celle que tu lis dans ton application. Elle inclut ce que tu avais avant le plan.</p></div>
  <h2>Mes ${S.stocks.length} actions</h2><p class="small soft">À acheter seulement après une forte baisse. Touche une action pour faire l'analyse.</p>
  ${[["conviction", "Conviction", "Je les garde très longtemps."], ["cyclique", "Cycliques", "J'utilise leur bénéfice moyen sur 7 à 10 ans."]].map(([k, t, d]) => { const l = S.stocks.filter(s => s.cat === k); return l.length ? `<div class="card"><h3>${l.length} ${t.toLowerCase() === "conviction" ? "de conviction" : "cycliques"}</h3><p class="small soft">${d}</p>${l.map(stock).join("")}</div>` : ""; }).join("")}
  <div class="row"><button id="st-add">Ajouter une action</button></div>`;
  logoFallback();
  $("#b-val").onclick = () => { monthSel = i; location.hash = "#mois"; }; $("#b-ed").onclick = editInvest; $("#btc-go").onclick = checkBtc;
  $$("[data-bull]").forEach(x => x.onclick = () => { v.btc.bull = x.dataset.bull === "1"; keep(`[data-bull="${x.dataset.bull}"]`); });
  $$("[data-v]").forEach(x => x.onclick = () => editValue(x.dataset.v)); $$("[data-stock]").forEach(x => x.onclick = () => editStock(x.dataset.stock)); $("#st-add").onclick = addStock;
}
async function checkBtc() {
  const r = $("#btc-r"), v = S.inv.btc; r.textContent = "Vérification en cours…";
  const j = async u => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const x = await fetch(u, { signal: c.signal, referrerPolicy: "no-referrer" }); if (!x.ok) throw 0; return await x.json(); } finally { clearTimeout(t); } };
  let p = null;
  try { p = (await j("https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=200")).map(k => Number(k[4])); }
  catch (_) { try { p = (await j("https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=200&interval=daily")).prices.slice(-200).map(k => Number(k[1])); } catch (_) {} }
  if (!p || p.length < 150 || p.some(x => !(x > 0))) { if ($("#btc-r")) $("#btc-r").textContent = "Impossible de récupérer le prix. Choisis « Haussier » ou « Baissier » à la main."; return; }
  Object.assign(v, { price: p.at(-1), avg: p.reduce((a, b) => a + b, 0) / p.length, at: clock().toISOString() }); v.bull = v.price > v.avg; save(); if (location.hash === "#bourse") { const y = scrollY; render(); scrollTo(0, y); } toast(`Marché ${v.bull ? "haussier" : "baissier"} : ${v.bull ? v.low : v.high} € par semaine.`);
}
function editInvest() {
  const v = S.inv;
  open(`<h1>Ma répartition</h1><h2>Bitcoin, par semaine</h2><div class="two">${field("i-l", "Marché haussier", v.btc.low)}${field("i-h", "Marché baissier", v.btc.high)}</div>${field("i-w", esc(v.world.name) + ", par semaine", v.world.weekly)}<div class="two">${field("i-c", "Cash, par mois", v.cash.monthly)}${field("i-p", "Plafond du cash", v.cash.cap)}</div><h2>Part de chaque ETF, en %</h2>${v.etfs.map((e, k) => `<div class="two">${field("i-n" + k, "Nom", e.name, "", "text")}${field("i-e" + k, "%", e.w)}</div>`).join("")}${buttons()}`, f => f.onsubmit = e => {
    e.preventDefault(); const q = ["l", "h", "w", "c", "p"].map(k => num($("#i-" + k).value) ?? 0), w = v.etfs.map((_, k) => num($("#i-e" + k).value) ?? 0); if ([...q, ...w].some(x => !(x >= 0))) return fail("Un montant n'est pas valide."); if (sum(w) !== 100) return fail(`Le total des ETF fait ${val(sum(w))} %. Il doit faire 100 %.`);
    [v.btc.low, v.btc.high, v.world.weekly, v.cash.monthly, v.cash.cap] = q; v.etfs.forEach((x, k) => { x.w = w[k]; x.name = $("#i-n" + k).value.trim() || x.name; }); commit("Répartition enregistrée.");
  });
}
function editValue(id) {
  const a = [...assets(), ...S.stocks].find(x => x.id === id), c = S.values[id];
  open(`<h1>${esc(a.name)}</h1>${c ? `<p class="soft">Dernière valeur saisie le ${new Date(c.date).toLocaleDateString("fr-FR")}.</p>` : ""}${field("v-v", "Valeur actuelle", c && c.v)}${buttons()}`, f => f.onsubmit = e => { e.preventDefault(); const x = num($("#v-v").value); if (x !== null && !(x >= 0)) return fail("Écris un montant positif."); if (x === null) delete S.values[id]; else S.values[id] = { v: x, date: clock().toISOString() }; commit("Valeur enregistrée."); });
}
function editStock(id) {
  const s = S.stocks.find(x => x.id === id), c = S.checks[id] || {}, buys = stockBuys(id), spent = sum(buys.map(b => b.amount)), cash = invested(S, "cash"), limit = S.inv.cash.half ? Math.min(500, Math.max(spent, r2((cash + spent) / 2))) : 500;
  open(`<div class="row" style="margin:0;flex-wrap:nowrap">${logo({ tick: s.id, isin: s.isin })}<div><h1>${esc(s.name)}</h1><p class="soft">${esc(s.desc)}</p></div></div>
  ${s.excluded ? `<div class="card sun"><strong>Cette méthode ne marche pas pour une banque ou une assurance.</strong> La dette et le cash ne s'y lisent pas de la même façon. Je passe mon tour.</div>` : ""}
  ${s.refValue ? `<div class="card tint"><h3>Mon analyse de décembre 2026</h3><p>Qualité ${val(s.quality)}/10, prix ${s.priceNote}/10. Cours de ${eur(s.refPrice)} le ${new Date(s.refDate).toLocaleDateString("fr-FR")}, valeur estimée ${eur(s.refValue)}.</p><p>Avec 25 % de marge, le prix d'achat maximum était de <strong>${eur(s.refValue * .75)}</strong>.</p>${s.url ? `<p><a href="${esc(s.url)}" target="_blank" rel="noopener">Ouvrir le rapport complet</a></p>` : ""}</div>` : ""}
  ${CHECKS.map(([t, d, l], a) => `<h2>${a + 1}. ${t}</h2><p class="small soft">${d}</p>${l.map(([n, x], k) => `<label class="chk"><input type="checkbox" data-c="${a}-${k}" ${(c["s" + a] || [])[k] ? "checked" : ""}><span><strong>${n}</strong><br><span class="small soft">${x}</span></span></label>`).join("")}`).join("")}
  <h2>Estimer sa valeur</h2><div class="three">${field("k-e", "Bénéfice par action", c.eps)}${field("k-p", "PER moyen", c.per)}${field("k-c", "Cours actuel", c.price)}</div>${s.cat === "cyclique" ? `<p class="small soft">Entreprise cyclique : prends le bénéfice moyen sur 7 à 10 ans.</p>` : ""}<p id="k-r"></p><div class="card tint" id="k-v" role="status"></div>
  <h2>Mes achats</h2><p>${eur(spent)} sur ${eur(limit)} maximum${limit < 500 ? ", la moitié de ma réserve" : ""}. Réserve de cash : ${eur(cash)}.</p>${buys.map(b => `<div class="between"><span>${new Date(b.date).toLocaleDateString("fr-FR")}</span><strong>${eur(b.amount)}</strong></div>`).join("")}<div class="two">${field("k-b", "Nouvel achat", null)}<div class="row"><button type="button" id="k-add">Noter l'achat</button></div></div>
  <label>Mes notes<textarea id="k-n">${esc(c.note)}</textarea></label>${buttons()}`, f => {
    logoFallback();
    const read = () => { const o = { s0: [], s1: [], s2: [] }; $$("[data-c]", dlg).forEach(x => { const [a, k] = x.dataset.c.split("-"); o["s" + a][k] = x.checked; }); return { ...o, eps: num($("#k-e").value), per: num($("#k-p").value), price: num($("#k-c").value), note: $("#k-n").value.trim(), at: clock().toISOString() }; };
    const upd = ev => { let o = read(); const v = o.eps > 0 && o.per > 0 ? o.eps * o.per : null; $("#k-r").innerHTML = v ? `Valeur estimée : <strong>${eur(v)}</strong>. Prix maximum : <strong>${eur(v * .75)}</strong>.` : "";
      if (v && o.price > 0 && ev && ["k-e", "k-p", "k-c"].includes(ev.target.id)) { $('[data-c="2-2"]', dlg).checked = o.price <= v * .75; o = read(); }
      const n = k => o["s" + k].filter(Boolean).length, okv = n(0) === 5, okw = n(1) === 3, okp = n(2) >= 2;
      $("#k-v").innerHTML = s.excluded ? "<strong>Hors méthode : je n'achète pas.</strong>" : okv && okw && okp ? `<strong class="good">Les 3 étapes sont validées.</strong> Attends 48 h avant le premier tiers.` : `<strong>Pas encore.</strong> Étape 1 : ${n(0)}/5. Étape 2 : ${n(1)}/3. Étape 3 : ${n(2)}/3, il en faut 2.`; };
    f.oninput = upd; upd();
    $("#k-add").onclick = () => { const x = num($("#k-b").value); if (!(x > 0)) return fail("Indique le montant de l'achat."); if (r2(spent + x) > limit) return fail(`Ta limite est de ${eur(limit)} pour cette entreprise. Il reste ${eur(Math.max(0, r2(limit - spent)))}.`); if (x > cash) return fail(`Ta réserve de cash est de ${eur(cash)}.`); S.checks[id] = read(); S.buys.push({ id: uid(), stock: id, date: clock().toISOString().slice(0, 10), amount: x }); commit("Achat noté, réserve de cash mise à jour."); };
    f.onsubmit = e => { e.preventDefault(); const o = read(); if ([o.eps, o.per, o.price].some(x => x !== null && isNaN(x))) return fail("Un nombre n'est pas valide."); S.checks[id] = o; commit("Analyse enregistrée."); };
  });
}
function addStock() { open(`<h1>Ajouter une action</h1>${field("a-n", "Nom", "", "", "text")}<div class="two">${field("a-t", "Code boursier", "", "", "text")}${field("a-i", "ISIN", "", "", "text")}</div>${field("a-d", "Activité", "", "", "text")}<label>Type<select id="a-c"><option value="conviction">Conviction</option><option value="cyclique">Cyclique</option></select></label>${buttons("Ajouter")}`, f => f.onsubmit = e => { e.preventDefault(); const n = $("#a-n").value.trim(), t = $("#a-t").value.trim().toUpperCase(), q = $("#a-i").value.trim().toUpperCase(); if (!n || !/^[\w.-]+$/.test(t)) return fail("Indique un nom et un code boursier."); if (S.stocks.some(x => x.id === t)) return fail("Cette action est déjà dans ta liste."); if (q && !/^[A-Z0-9]{12}$/.test(q)) return fail("L'ISIN contient 12 lettres et chiffres."); S.stocks.push({ id: t, name: n, desc: $("#a-d").value.trim(), isin: q, cat: $("#a-c").value }); commit("Action ajoutée."); }); }

/* ---------- Mon plan ---------- */
function timeline() {
  const ev = [], a = startI(S), z = a + 47;
  S.goals.filter(g => g.kind === "goal" && g.deadline).forEach(g => ev.push([mi(g.deadline), eur(g.target), g.name, env(g.env), hit(g, balance(S, g)) || g.used]));
  S.goals.forEach(g => { for (let i = a; i <= z; i++) { const p = paysAt(S, g, i); if (p) ev.push([i, "− " + eur(p), "Payer : " + g.name, env(g.env), !!(S.ledger[ms(i)] || {})["p:" + g.id]]); } });
  S.tasks.filter(t => t.month).forEach(t => ev.push([mi(t.month), "", t.title, { color: "--ink", name: "À faire" }, !!(S.ledger[t.month] || {})["k:" + t.id]]));
  if (S.house.signed) ev.push([mi(S.house.signed), "", "Signature de la maison", { color: "--av", name: "Maison" }, false]); if (S.baby.month) ev.push([mi(S.baby.month), "", "Arrivée du bébé", { color: "--av", name: "Premier enfant" }, false]);
  return ev.sort((x, y) => x[0] - y[0]);
}
let allDates = false;
function vPlan() {
  const i = curMonth(), P = periods(S, startI(S), startI(S) + 47), ex = expensesAt(S, i), T = P.map(p => transfersAt(S, p.from)), ids = [...new Map(T.flat().map(t => [t.id, t.to + ", " + t.name])).entries()], h = S.house, c = houseCalc(h), ev = timeline(), up = ev.filter(e => e[0] >= nowI());
  const share = Math.round(c.mine), rest = r2(incomeAt(S, startI(S) + 12) - share - sum(S.expenses.filter(e => !e.rent).map(e => e.amount)) - sum(S.goals.filter(g => g.kind === "prov").map(g => g.after === "house" ? g.monthly || 0 : planned(S, g, startI(S) + 24))));
  view.innerHTML = `<h1>${esc(S.title)}</h1>${S.strategy.length ? `<div class="card"><div class="between"><h2 style="margin:0">Ma stratégie</h2><button class="link" id="p-st">Modifier</button></div>${S.strategy.map(t => `<p>${esc(t)}</p>`).join("")}</div>` : `<div class="row"><button id="p-st">Écrire ma stratégie</button></div>`}
  <h2>Mes prochaines dates</h2><div class="card">${(allDates ? up : up.slice(0, 7)).map(([k, a, n, e, d]) => `<div class="tl"><strong>${mShort(ms(k))}</strong><div style="--c:var(${e.color})"><div class="between"><span ${d ? 'class="soft"' : ""}>${d ? "✓ " : ""}${esc(n)}</span>${a ? `<strong class="env" style="white-space:nowrap">${a}</strong>` : ""}</div><div class="small soft">${esc(e.name)}</div></div></div>`).join("") || "<p>Aucune date à venir.</p>"}${up.length > 7 ? `<button class="link" id="p-all">${allDates ? "Voir moins" : `Voir les ${up.length} dates`}</button>` : ""}</div>
  <h2>Mes virements, période par période</h2><div class="card"><div class="scroll"><table><thead><tr><th>Depuis ${esc((S.accounts.find(a => a.id === S.source) || {}).name)}, vers</th>${P.map(p => `<th>${mShort(ms(p.from))}${p.to > p.from ? `<br>à ${mShort(ms(p.to))}` : ""}</th>`).join("")}</tr></thead><tbody>${ids.map(([id, n]) => `<tr><td>${esc(n)}</td>${T.map(t => { const x = t.find(y => y.id === id); return `<td>${x ? eur(x.amt) : "–"}</td>`; }).join("")}</tr>`).join("")}</tbody><tfoot><tr><td>Dont bourse</td>${P.map(p => `<td>${eur(bourseAt(S, p.from))}</td>`).join("")}</tr></tfoot></table></div><p class="small soft">Se recalcule dès que tu changes un revenu, une dépense ou un objectif.</p></div>
  <h2>Mon budget de ${mName(ms(i))}</h2><div class="card"><div class="between"><span>Salaire</span><strong>${eur(incomeAt(S, i))}</strong></div>${refundsAt(S, i).map(r => `<div class="between"><span>${esc(r.name)}</span><strong>${eur(r.amount)}</strong></div>`).join("")}<hr style="border:0;border-top:1px solid var(--rule)">${ex.map(e => `<div class="between"><span>${esc(e.name)}</span><span>− ${eur(e.amount)}</span></div>`).join("")}<hr style="border:0;border-top:1px solid var(--rule)"><div class="between"><strong>À répartir</strong><span class="n mid">${eur(available(S, i))}</span></div><div class="row"><button id="p-b">Modifier mon budget</button></div></div>
  <h2>La maison</h2><div class="card night"><div class="grid2"><div><div class="small soft">Prix</div><div class="n mid">${eur(h.price)}</div></div><div><div class="small soft">À emprunter</div><div class="n mid">${eur(Math.round(c.loan))}</div></div><div><div class="small soft">Mensualité à deux</div><div class="n mid">${eur(Math.round(c.monthly))}</div></div><div><div class="small soft">Ma part (${val(h.share)} %)</div><div class="n mid">${eur(share)}</div></div></div>
  <p style="margin-top:.8rem">Endettement : <strong>${val(Math.round(c.ratio * 10) / 10)} %</strong>, ${c.ratio <= 35 ? "sous la limite de 35 %." : "au-dessus de la limite de 35 % : baisse le prix ou augmente l'apport."}</p><p>Après l'achat, il me reste environ <strong>${eur(rest)}</strong> par mois, puis <strong>${eur(rest - S.baby.cost)}</strong> avec le bébé.</p>${h.signed ? `<p><strong>Signée en ${mName(h.signed)}.</strong> Le plan est adapté depuis ce mois.</p>` : ""}<div class="row"><button id="p-h" style="color:var(--ink)">Simuler et modifier</button></div></div>
  ${S.notes.length ? `<h2>À savoir</h2><div class="card">${S.notes.map((n, k) => `<details><summary>${esc(n.title)}</summary><p>${nl(n.text)}</p><button class="link" data-note="${k}">Modifier</button></details>`).join("")}</div>` : ""}<div class="row"><button id="p-n">Ajouter une note</button></div>`;
  $("#p-st").onclick = () => open(`<h1>Ma stratégie</h1><label>Un paragraphe par ligne<textarea id="t-s" style="min-height:260px">${esc(S.strategy.join("\n"))}</textarea></label>${buttons()}`, f => f.onsubmit = e => { e.preventDefault(); S.strategy = $("#t-s").value.split("\n").map(x => x.trim()).filter(Boolean); commit("Stratégie enregistrée."); });
  if ($("#p-all")) $("#p-all").onclick = () => { allDates = !allDates; const y = scrollY; render(); scrollTo(0, y); };
  $("#p-b").onclick = () => { location.hash = "#reglages"; }; $("#p-h").onclick = editHouse; $("#p-n").onclick = () => editNote(); $$("[data-note]").forEach(b => b.onclick = () => editNote(Number(b.dataset.note)));
}
function editNote(k) { const n = S.notes[k] || { title: "", text: "" }; open(`<h1>${k == null ? "Nouvelle note" : "Modifier la note"}</h1>${field("n-t", "Titre", n.title, "", "text")}<label>Texte<textarea id="n-x">${esc(n.text)}</textarea></label>${buttons("Enregistrer", k == null ? "" : `<button type="button" class="link danger" id="n-d">Supprimer</button>`)}`, f => { if (k != null) arm($("#n-d"), "Confirmer la suppression", () => { S.notes.splice(k, 1); commit("Note supprimée."); }); f.onsubmit = e => { e.preventDefault(); const t = $("#n-t").value.trim(); if (!t) return fail("Donne un titre à la note."); const o = { title: t, text: $("#n-x").value.trim() }; k == null ? S.notes.push(o) : S.notes[k] = o; commit("Note enregistrée."); }; }); }
const HF = [["price", "Prix de la maison"], ["works", "Travaux ajoutés au prêt"], ["notary", "Frais de notaire, en %"], ["mine", "Mon apport"], ["other", "Apport de ma moitié"], ["rate", "Taux du crédit, en %"], ["years", "Durée, en années"], ["insurance", "Assurance, en % par an"], ["share", "Ma part du crédit, en %"], ["incomeMine", "Mon salaire avant impôt"], ["incomeOther", "Salaire de ma moitié"]];
function editHouse() {
  open(`<h1>Simuler la maison</h1><div class="two">${HF.map(([k, t]) => field("h-" + k, t, S.house[k])).join("")}</div><div class="card tint" id="h-r" role="status"></div><h2>Quand c'est fait</h2>${field("h-signed", "Mois de la signature", S.house.signed, "Le crédit remplace le loyer, la provision de taxe foncière démarre et l'apport passe en « à utiliser ». Laisse vide tant que rien n'est signé.", "month")}${field("h-baby", "Mois d'arrivée du bébé", S.baby.month, "Ajoute le budget bébé à tes dépenses.", "month")}${field("h-cost", "Budget bébé, ma part par mois", S.baby.cost)}${buttons()}`, f => {
    const read = () => ({ ...S.house, ...Object.fromEntries(HF.map(([k]) => [k, num($("#h-" + k).value) ?? 0])) }), okh = h => HF.every(([k]) => h[k] >= 0) && h.years > 0 && h.price > 0;
    const upd = () => { const h = read(); if (!okh(h)) { $("#h-r").textContent = "Complète les montants pour voir le résultat."; return; } const c = houseCalc(h); $("#h-r").innerHTML = `Emprunt : <strong>${eur(Math.round(c.loan))}</strong><br>Mensualité : <strong>${eur(Math.round(c.monthly))}</strong>, ma part <strong>${eur(Math.round(c.mine))}</strong><br>Endettement : <strong class="${c.ratio <= 35 ? "good" : "bad"}">${isFinite(c.ratio) ? val(Math.round(c.ratio * 10) / 10) + " %" : "?"}</strong> (limite 35 %)`; };
    f.oninput = upd; upd();
    f.onsubmit = e => { e.preventDefault(); const h = read(), s = $("#h-signed").value, b = $("#h-baby").value, k = num($("#h-cost").value) ?? 0; if (!okh(h)) return fail("Un montant n'est pas valide."); if (s && !isM(s) || b && !isM(b)) return fail("Écris les mois sous la forme 2028-06."); if (!(k >= 0)) return fail("Le budget bébé n'est pas valide."); S.house = { ...h, signed: s || null }; S.baby = { cost: k, month: b || null }; commit("Simulation enregistrée."); };
  });
}

/* ---------- Réglages ---------- */
function vReglages() {
  const acct = id => esc((S.accounts.find(a => a.id === id) || {}).name), li = (t, d, k) => `<button class="stock" ${k}><span></span><span style="flex:1"><strong>${t}</strong><br><span class="small soft">${d}</span></span><span aria-hidden="true">›</span></button>`;
  const old = localStorage.getItem("mon-epargne-v1");
  view.innerHTML = `<h1>Réglages</h1>
  <h2>Mes revenus</h2><div class="card">${S.incomes.map((x, k) => li(eur(x.amount), "À partir de " + mName(x.from), `data-inc="${k}"`)).join("")}${S.refunds.map((x, k) => li(eur(x.amount), esc(x.name), `data-ref="${k}"`)).join("")}<div class="row"><button data-inc="new">Nouveau salaire</button><button data-ref="new">Autre rentrée</button></div></div>
  <h2>Mes dépenses</h2><div class="card">${S.expenses.map((x, k) => li(`${esc(x.name)} : ${eur(x.amount)}`, acct(x.acct), `data-exp="${k}"`)).join("")}<div class="row"><button data-exp="new">Ajouter une dépense</button></div></div>
  <h2>Mes comptes et enveloppes</h2><div class="card">${S.accounts.map((x, k) => li(esc(x.name), x.id === S.source ? "Reçoit mon salaire" : x.id === S.invAcct ? "Bourse et dépenses du quotidien" : "Compte", `data-acc="${k}"`)).join("")}${S.envs.map((x, k) => li(esc(x.name), `${esc(x.role)}, chez ${acct(x.acct)}`, `data-env="${k}"`)).join("")}</div>
  <h2>Sauvegarde</h2><div class="card"><p>Tes montants restent sur cet appareil. Exporte une copie chaque mois : c'est le seul moyen de les retrouver si tu changes de téléphone.</p><p class="soft">${S.lastExport ? "Dernier export le " + new Date(S.lastExport).toLocaleDateString("fr-FR") + "." : "Aucun export pour l'instant."}</p><div class="row"><button class="main" id="s-ex">Exporter mon plan</button><button id="s-im">Importer un plan</button></div></div>
  <h2>Rappels</h2><div class="card"><p>Ajoute à ton agenda un rappel mensuel et toutes les échéances du plan sur 12 mois.</p><label>Jour du rappel mensuel<select id="s-d">${Array.from({ length: 28 }, (_, k) => `<option ${k === 0 ? "selected" : ""}>${k + 1}</option>`).join("")}</select></label><div class="row"><button id="s-ics">Créer les rappels</button></div></div>
  <h2>Affichage</h2><div class="card"><label class="chk" style="margin:0"><input type="checkbox" id="s-l" ${S.logos ? "checked" : ""}><span><strong>Afficher les logos des entreprises</strong><br><span class="small soft">Ils sont chargés depuis Parqet, qui voit ton adresse internet et les logos demandés, jamais tes montants.</span></span></label></div>
  <div class="row">${old ? `<a href="v1.html">Ouvrir l'ancienne version</a>` : ""}<button class="link danger" id="s-rz">Effacer toutes mes données</button></div>`;
  $$("[data-inc]").forEach(b => b.onclick = () => editIncome(b.dataset.inc)); $$("[data-ref]").forEach(b => b.onclick = () => editLine("refunds", b.dataset.ref)); $$("[data-exp]").forEach(b => b.onclick = () => editLine("expenses", b.dataset.exp));
  $$("[data-acc]").forEach(b => b.onclick = () => { const a = S.accounts[b.dataset.acc]; open(`<h1>Modifier le compte</h1>${field("c-n", "Nom", a.name, "", "text")}${buttons()}`, f => f.onsubmit = e => { e.preventDefault(); const n = $("#c-n").value.trim(); if (!n) return fail("Donne un nom au compte."); a.name = n; commit("Compte enregistré."); }); });
  $$("[data-env]").forEach(b => b.onclick = () => { const a = S.envs[b.dataset.env]; open(`<h1>Modifier l'enveloppe</h1>${field("c-n", "Nom", a.name, "", "text")}<label>Virement vers<select id="c-a">${S.accounts.map(x => `<option value="${esc(x.id)}" ${x.id === a.acct ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>${field("c-h", "Consigne du virement", a.how, "", "text")}<label>Son rôle<textarea id="c-w">${esc(a.why)}</textarea></label>${buttons()}`, f => f.onsubmit = e => { e.preventDefault(); const n = $("#c-n").value.trim(); if (!n) return fail("Donne un nom à l'enveloppe."); Object.assign(a, { name: n, acct: $("#c-a").value, how: $("#c-h").value.trim(), why: $("#c-w").value.trim() }); commit("Enveloppe enregistrée."); }); });
  $("#s-ex").onclick = () => { S.lastExport = clock().toISOString(); save(); download("mon-epargne-plan-" + S.lastExport.slice(0, 10) + ".json", "application/json", JSON.stringify(S, null, 1)); render(); }; $("#s-im").onclick = pickFile;
  $("#s-l").onchange = e => { S.logos = e.target.checked; save(); }; $("#s-ics").onclick = () => download("rappels-epargne.ics", "text/calendar", ics(Number($("#s-d").value)));
  $("#s-rz").onclick = () => open(`<h1>Effacer toutes tes données ?</h1><p>Ton plan, tes validations et tes analyses seront supprimés de cet appareil. Exporte d'abord une copie si tu veux les garder.</p>${buttons("Tout effacer")}`, f => f.onsubmit = e => { e.preventDefault(); localStorage.removeItem(KEY); S = null; monthSel = null; dlg.close(); render(); });
}
function editIncome(k) { const x = S.incomes[k]; open(`<h1>${x ? "Modifier le salaire" : "Nouveau salaire"}</h1>${field("c-a", "Net versé par mois", x && x.amount)}${field("c-f", "À partir de", x ? x.from : ms(curMonth()), "", "month")}${buttons("Enregistrer", x && S.incomes.length > 1 ? `<button type="button" class="link danger" id="c-d">Supprimer</button>` : "")}`, f => { if ($("#c-d")) arm($("#c-d"), "Confirmer la suppression", () => { S.incomes.splice(k, 1); commit("Salaire supprimé."); }); f.onsubmit = e => { e.preventDefault(); const a = num($("#c-a").value), m = $("#c-f").value; if (!(a >= 0) || a === null) return fail("Indique un montant."); if (!isM(m)) return fail("Écris le mois sous la forme 2027-09."); const o = { from: m, amount: a }; x ? S.incomes[k] = o : S.incomes.push(o); S.incomes.sort((p, q) => mi(p.from) - mi(q.from)); commit("Salaire enregistré. Le plan est recalculé."); }; }); }
function editLine(list, k) { const x = S[list][k], ex = list === "expenses"; open(`<h1>${ex ? "Dépense mensuelle" : "Rentrée mensuelle"}</h1>${field("c-n", "Nom", x && x.name, "", "text")}${field("c-a", "Montant par mois", x && x.amount)}${ex ? `<label>Payée depuis<select id="c-c">${S.accounts.map(a => `<option value="${esc(a.id)}" ${x && a.id === x.acct || !x && a.id === S.invAcct ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>` : ""}<label class="chk"><input type="checkbox" id="c-r" ${x && x.rent ? "checked" : ""}><span>${ex ? "C'est mon loyer : le crédit le remplacera après l'achat." : "Liée au loyer : s'arrête après l'achat."}</span></label>${buttons("Enregistrer", x ? `<button type="button" class="link danger" id="c-d">Supprimer</button>` : "")}`, f => { if (x) arm($("#c-d"), "Confirmer la suppression", () => { S[list].splice(k, 1); commit("Ligne supprimée."); }); f.onsubmit = e => { e.preventDefault(); const n = $("#c-n").value.trim(), a = num($("#c-a").value); if (!n) return fail("Donne un nom."); if (!(a >= 0) || a === null) return fail("Indique un montant."); const o = { ...(x || { id: uid() }), name: n, amount: a, rent: $("#c-r").checked }; if (ex) o.acct = $("#c-c").value; x ? S[list][k] = o : S[list].push(o); commit("Enregistré. Le plan est recalculé."); }; }); }

function download(name, type, text) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function ics(day) {
  const p = x => String(x).padStart(2, "0"), a = curMonth(), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, ""), E = [], t = s => String(s).replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
  const add = (i, d, title, text, rule) => E.push("BEGIN:VEVENT", "UID:" + uid() + "@mon-plan", "DTSTAMP:" + stamp, `DTSTART:${Math.floor(i / 12)}${p(i % 12 + 1)}${p(d)}T190000`, `DTEND:${Math.floor(i / 12)}${p(i % 12 + 1)}${p(d)}T193000`, ...(rule ? [rule] : []), "SUMMARY:" + t(title), "DESCRIPTION:" + t(text || ""), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + t(title), "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
  add(a, day, "Valider mon plan d'épargne", "Virements, investissements et objectifs du mois.", "RRULE:FREQ=MONTHLY;BYMONTHDAY=" + day);
  for (let i = a; i < a + 12; i++) { S.goals.forEach(g => { const x = paysAt(S, g, i); if (x) add(i, 1, "Préparer le paiement : " + g.name, "Montant prévu : " + eur(x)); }); const ch = changesAt(S, i); if (ch.length) add(i, 1, "Modifier mes virements automatiques", ch.map(c => `${c.name} : ${eur(c.from)} → ${eur(c.to)}`).join("\n")); tasksAt(S, i).forEach(k => add(i, 1, k.title, k.text)); }
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mon plan epargne//FR", ...E, "END:VCALENDAR", ""].join("\r\n");
}

/* ---------- Navigation ---------- */
const pages = { "#mois": vMois, "#objectifs": vObjectifs, "#bourse": vBourse, "#plan": vPlan, "#reglages": vReglages };
function render() {
  if (!S) return vWelcome(); $("nav").hidden = false;
  const h = pages[location.hash] ? location.hash : "#mois";
  $$("nav a").forEach(a => a.getAttribute("href") === h ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")); pages[h]();
}
addEventListener("hashchange", () => { render(); scrollTo(0, 0); view.focus({ preventScroll: true }); });
addEventListener("storage", e => { if (e.key === KEY && e.newValue) { try { S = clean(JSON.parse(e.newValue)); if (dlg.open) dlg.close(); render(); } catch (_) {} } });
let seen = nowI(); document.addEventListener("visibilitychange", () => { if (!document.hidden && S && nowI() !== seen && !dlg.open) { seen = nowI(); monthSel = null; render(); } });
render();
if (damaged) toast("Tes données sont illisibles. Une copie a été gardée : importe ton dernier export.");
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
