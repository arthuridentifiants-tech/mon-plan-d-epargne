// Relève les cours publics : dernier prix, prix d'il y a 30 jours et moyenne des 30 dernières séances.
// Usage : node .github/scripts/marche.mjs <fichier de sortie>
import { readFile, writeFile } from "node:fs/promises";
const TICKERS = "RMS.PA ASML.AS OR.PA AI.PA SU.PA MC.PA LR.PA EL.PA DG.PA SAN.PA ENR.DE VIE.PA SAF.PA AIR.PA CS.PA SIE.DE TTE.PA BNP.PA SGO.PA FGR.PA ENGI.PA".split(" ");
const out = process.argv[2] || "marche.json", N = 30, wait = ms => new Promise(r => setTimeout(r, ms)), r2 = n => Math.round(n * 100) / 100;
async function read(t) {
  for (let k = 0; ; k++) try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=6mo&interval=1d`, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const x = (await r.json()).chart.result[0], c = x.indicators.quote[0].close, day = s => new Intl.DateTimeFormat("en-CA", { timeZone: x.meta.exchangeTimezoneName }).format(s * 1000);
    if (x.meta.currency !== "EUR") throw new Error("devise " + x.meta.currency);
    const v = new Map(); x.timestamp.forEach((s, i) => c[i] > 0 && v.set(day(s), c[i]));
    const all = [...v], l = all.slice(-N); if (l.length < N) throw new Error("historique trop court");
    // Prix de référence : dernière séance au plus tard 30 jours avant le dernier cours.
    const lim = new Date(Date.parse(l.at(-1)[0]) - 30 * 864e5).toISOString().slice(0, 10), ref = all.filter(a => a[0] <= lim).at(-1); if (!ref) throw new Error("historique trop court");
    return { ref: r2(ref[1]), refDay: ref[0], price: r2(l.at(-1)[1]), avg: r2(l.reduce((a, b) => a + b[1], 0) / N), day: l.at(-1)[0] };
  } catch (e) { if (k === 3) { console.error(t, e.message); return null; } await wait(2000 * (k + 1)); }
}
const old = await readFile(out, "utf8").then(JSON.parse).catch(() => ({ stocks: {} })), stocks = {}; let ok = 0;
// Une valeur illisible garde son dernier relevé, avec sa date.
for (const t of TICKERS) { const x = await read(t); if (x) ok++; if (x || old.stocks[t]) stocks[t] = x || old.stocks[t]; await wait(250); }
console.log(`${ok} valeurs relevées sur ${TICKERS.length}`);
if (!ok) process.exit(1);
await writeFile(out, JSON.stringify({ updated: new Date().toISOString(), stocks }) + "\n");
