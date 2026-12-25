import {readFile, writeFile} from 'node:fs/promises';

const {cards} = JSON.parse(await readFile('sammlung.json', 'utf8'));
let days = {};
try { days = JSON.parse(await readFile('preise.json', 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
const prices = {};
for (const [key, c] of Object.entries(cards)) {
  try {
    const r = await fetch(`https://api.tcgdex.net/v2/${c.lang || 'de'}/cards/${encodeURIComponent(c.id)}`);
    if (!r.ok) throw new Error(r.status);
    const p = (await r.json()).pricing?.cardmarket || {};
    const value = c.reverse ? p['trend-holo'] : p.trend ?? p.avg;
    if (value != null) prices[key] = value;
  } catch (e) { console.log(`Fehler bei ${c.id}: ${e.message}`); }
}
if (!Object.keys(prices).length) throw new Error('Keine Preise geladen');
days[new Date().toISOString().slice(0, 10)] = prices;
await writeFile('preise.json', JSON.stringify(days));
