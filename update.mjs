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
  price: guide.get(p.idProduct)?.trend ?? guide.get(p.idProduct)?.avg ?? null
}));
// Sealed-Bilder aus dem TCGCSV-Katalog (TCGplayer), Zuordnung über den Namen
const words = n => new Set(n.toLowerCase().replace(/pok[eé]mon center/g, 'pc').replace(/[^a-z0-9é]+/g, ' ').trim().split(' '));
try {
  const headers = {'User-Agent': 'MeineSammlung/1.0'};
  const tcg = async path => {
    const r = await fetch(`https://tcgcsv.com/tcgplayer/3/${path}`, {headers});
    return r.ok ? (await r.json()).results : [];
  };
  const pictures = [];
  for (const g of await tcg('groups')) {
    for (const p of await tcg(`${g.groupId}/products`)) {
      if (p.imageUrl && !p.extendedData?.some(x => x.name === 'Number')) pictures.push({w: words(p.name), url: p.imageUrl.replace('_200w', '_400w')});
    }
    await new Promise(done => setTimeout(done, 250));
  }
  for (const s of sealed) {
    const w = words(s.name);
    let best = 0;
    for (const p of pictures) {
      if (w.has('pc') !== p.w.has('pc') || w.has('case') !== p.w.has('case')) continue;
      const same = [...w].filter(x => p.w.has(x)).length;
      const score = same / (w.size + p.w.size - same);
      if (score > best && score >= 0.75) { best = score; s.img = p.url; }
    }
  }
  console.log(`${sealed.filter(s => s.img).length} von ${sealed.length} Produkten mit Bild`);
} catch (e) { console.log('Bilder nicht geladen: ' + e.message); }
await writeFile('sealed.json', JSON.stringify(sealed));

const own = await local('sammlung.json', null);
if (own) {
  const prices = {};
  for (const [key, c] of Object.entries(own.cards || {})) {
    try {
      let value;
      for (const lang of [c.lang || 'de', 'en']) {
        const card = await json(`https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(c.id)}`);
        const p = card.pricing?.cardmarket || {};
        const a = ['trend', 'avg', 'avg30', 'low'], b = a.map(k => k + '-holo');
        value = (c.reverse ? b : [...a, ...b]).map(k => p[k]).find(v => v > 0);
        if (value) break;
      }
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
