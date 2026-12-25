import {readFile, writeFile} from 'node:fs/promises';

const json = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const local = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
};

// Sealed: Cardmarkets öffentliche Produktliste und Preisliste (Pokémon = 6)
const base = 'https://downloads.s3.cardmarket.com/productCatalog';
const {products} = await json(`${base}/productList/products_nonsingles_6.json`);
const {priceGuides} = await json(`${base}/priceGuide/price_guide_6.json`);
const guide = new Map(priceGuides.map(p => [p.idProduct, p]));
const sealed = products.map(p => ({
  id: p.idProduct, name: p.name, cat: p.categoryName,
  price: guide.get(p.idProduct)?.low ?? guide.get(p.idProduct)?.trend ?? null
}));
await writeFile('sealed.json', JSON.stringify(sealed));

const own = await local('sammlung.json', null);
if (own) {
  const prices = {};
  for (const [key, c] of Object.entries(own.cards || {})) {
    try {
      const card = await json(`https://api.tcgdex.net/v2/${c.lang || 'de'}/cards/${encodeURIComponent(c.id)}`);
      const p = card.pricing?.cardmarket || {};
      const value = c.reverse ? p['trend-holo'] : p.trend ?? p.avg;
      if (value != null) prices[key] = value;
    } catch (e) { console.log(`Fehler bei ${c.id}: ${e.message}`); }
  }
  for (const [key, c] of Object.entries(own.sealed || {})) {
    const value = sealed.find(x => x.id === c.pid)?.price;
    if (value != null) prices[key] = value;
  }
  const days = await local('preise.json', {});
  days[new Date().toISOString().slice(0, 10)] = prices;
  await writeFile('preise.json', JSON.stringify(days));
}
