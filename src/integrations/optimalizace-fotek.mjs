import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, serializeOuter } from 'parse5';
import sharp from 'sharp';

const SIRKY = [360, 540, 720, 1080, 1440, 1920];
const KVALITA = 85;

function atribut(uzel, jmeno) {
  return uzel.attrs?.find((polozka) => polozka.name === jmeno)?.value;
}

function nastavAtribut(uzel, jmeno, hodnota) {
  const existujici = uzel.attrs.find((polozka) => polozka.name === jmeno);
  if (existujici) existujici.value = String(hodnota);
  else uzel.attrs.push({ name: jmeno, value: String(hodnota) });
}

function maPredka(uzel, podminka) {
  for (let rodic = uzel.parentNode; rodic; rodic = rodic.parentNode) {
    if (podminka(rodic)) return true;
  }
  return false;
}

function velikosti(uzel) {
  const jeKarta = maPredka(uzel, (rodic) =>
    /\b(karta|karta-clanku)\b/.test(atribut(rodic, 'class') ?? ''));
  const odhad = jeKarta
    ? '(min-width: 1100px) 330px, (min-width: 952px) calc((100vw - 7rem) / 3), (min-width: 648px) calc((100vw - 5.5rem) / 2), calc(100vw - 4rem)'
    : '(min-width: 1000px) 900px, calc(100vw - 2rem)';
  // Prohlížeče podporující auto použijí přesnou šířku z layoutu včetně galerií.
  return atribut(uzel, 'loading') === 'lazy' ? `auto, ${odhad}` : odhad;
}

/** Optimalizuje pouze obsahové fotografie; originály i dekorace zůstávají beze změny. */
export function vytvorOptimalizator(vystupniAdresar) {
  const koren = resolve(vystupniAdresar);
  const cache = new Map();

  async function pripravVarianty(src) {
    const cesta = resolve(koren, `.${decodeURIComponent(src)}`);
    if (!cesta.startsWith(`${koren}${sep}`)) throw new Error(`Neplatná cesta fotografie: ${src}`);
    const vstup = await readFile(cesta);
    const metadata = await sharp(vstup).metadata();
    // Animaci nepřevádíme na jeden statický snímek.
    if ((metadata.pages ?? 1) > 1) return null;
    const otocena = [5, 6, 7, 8].includes(metadata.orientation);
    const sirka = otocena ? metadata.height : metadata.width;
    const vyska = otocena ? metadata.width : metadata.height;
    if (!sirka || !vyska) throw new Error(`Nelze zjistit rozměry fotografie: ${src}`);

    const hash = createHash('sha256').update(vstup).update(`webp-${KVALITA}-v1`).digest('hex').slice(0, 16);
    const nazev = basename(src, extname(src)).replace(/[^a-z0-9_-]/gi, '-');
    const sirky = [...new Set([...SIRKY.filter((hodnota) => hodnota < sirka), Math.min(sirka, SIRKY.at(-1))])];
    await mkdir(join(koren, '_fotky'), { recursive: true });
    const varianty = [];
    for (const width of sirky) {
      const url = `/_fotky/${nazev}-${hash}-${width}.webp`;
      await sharp(vstup).autoOrient().resize({ width, withoutEnlargement: true })
        .webp({ quality: KVALITA, effort: 5 }).toFile(join(koren, url.slice(1)));
      varianty.push({ width, url });
    }
    return { sirka, vyska, varianty };
  }

  return async function optimalizujHtml(html) {
    const strom = parse(html, { sourceCodeLocationInfo: true });
    const obrazky = [];
    function projdi(uzel) {
      if (uzel.tagName === 'img') obrazky.push(uzel);
      for (const dite of uzel.childNodes ?? []) projdi(dite);
    }
    projdi(strom);
    const upravy = [];
    for (const obrazek of obrazky) {
      const src = atribut(obrazek, 'src') ?? '';
      if (!/^\/obrazky\/.+\.(png|jpe?g|webp|avif)$/i.test(src)
        || atribut(obrazek, 'srcset')
        || maPredka(obrazek, (rodic) => rodic.tagName === 'picture')) continue;

      const jeObsahovyAdresar = /^\/obrazky\/(akce|stranky)\//i.test(src);
      const jeFotkaVTextu = maPredka(obrazek, (rodic) =>
        (atribut(rodic, 'class') ?? '').split(/\s+/).includes('fotky-v-textu'));
      if (!jeObsahovyAdresar && !jeFotkaVTextu) continue;

      if (!cache.has(src)) cache.set(src, pripravVarianty(src));
      const data = await cache.get(src);
      if (!data) continue;
      const { varianty, sirka, vyska } = data;
      const vychozi = varianty.find((varianta) => varianta.width >= Math.min(1080, sirka)) ?? varianty.at(-1);
      nastavAtribut(obrazek, 'src', vychozi.url);
      nastavAtribut(obrazek, 'srcset', varianty.map(({ width, url }) => `${url} ${width}w`).join(', '));
      if (!atribut(obrazek, 'sizes')) nastavAtribut(obrazek, 'sizes', velikosti(obrazek));
      if (!atribut(obrazek, 'width')) nastavAtribut(obrazek, 'width', sirka);
      if (!atribut(obrazek, 'height')) nastavAtribut(obrazek, 'height', vyska);
      upravy.push({ ...obrazek.sourceCodeLocation, html: serializeOuter(obrazek) });
    }
    // Měníme pouze značky img, nikoli okolní HTML, skripty, styly nebo odkazy na originály.
    for (const uprava of upravy.sort((a, b) => b.startOffset - a.startOffset)) {
      html = html.slice(0, uprava.startOffset) + uprava.html + html.slice(uprava.endOffset);
    }
    return html;
  };
}

async function* htmlSoubory(adresar) {
  for (const polozka of await readdir(adresar, { withFileTypes: true })) {
    const cesta = join(adresar, polozka.name);
    if (polozka.isDirectory()) yield* htmlSoubory(cesta);
    else if (polozka.name.endsWith('.html')) yield cesta;
  }
}

/** @returns {import('astro').AstroIntegration} */
export default function optimalizaceFotek() {
  return {
    name: 'zahalka-optimalizace-fotek',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const adresar = fileURLToPath(dir);
        const optimalizuj = vytvorOptimalizator(adresar);
        let pocet = 0;
        for await (const cesta of htmlSoubory(adresar)) {
          const html = await readFile(cesta, 'utf8');
          const vysledek = await optimalizuj(html);
          if (vysledek !== html) {
            await writeFile(cesta, vysledek);
            pocet += 1;
          }
        }
        logger.info(`Optimalizovány fotografie na ${pocet} stránkách (WebP + srcset).`);
      },
    },
  };
}
