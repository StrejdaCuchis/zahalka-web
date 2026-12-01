import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, serializeOuter } from 'parse5';
import sharp from 'sharp';

const SIRKY = [240, 360, 540, 720];

/** Originály slouží velkým displejům, menší varianty šetří přenos i dekódování. */
export function vytvorOptimalizatorPozadi(adresar) {
  const cache = new Map();

  async function varianty(src) {
    const vstup = await readFile(join(adresar, src.slice(1)));
    const { width } = await sharp(vstup).metadata();
    if (!width) throw new Error(`Chybí šířka pozadí: ${src}`);
    const hash = createHash('sha256').update(vstup).update('pozadi-webp85-alfa100-v1').digest('hex').slice(0, 16);
    await mkdir(join(adresar, '_pozadi'), { recursive: true });
    const zdroje = [];
    for (const sirka of SIRKY.filter((hodnota) => hodnota < width)) {
      const url = `/_pozadi/${basename(src, '.webp')}-${hash}-${sirka}.webp`;
      await sharp(vstup).resize({ width: sirka, withoutEnlargement: true })
        .webp({ quality: 85, alphaQuality: 100, effort: 5 })
        .toFile(join(adresar, url.slice(1)));
      zdroje.push(`${url} ${sirka}w`);
    }
    // Původní WebP se znovu nekomprimuje; na velkém displeji zůstává identický.
    zdroje.push(`${src} ${width}w`);
    return zdroje.join(', ');
  }

  return async function optimalizuj(html) {
    const strom = parse(html, { sourceCodeLocationInfo: true });
    const zdroje = [];
    function projdi(uzel) {
      if (uzel.tagName === 'source' && uzel.parentNode?.tagName === 'picture') zdroje.push(uzel);
      for (const dite of uzel.childNodes ?? []) projdi(dite);
    }
    projdi(strom);
    const upravy = [];
    for (const zdroj of zdroje) {
      const srcset = zdroj.attrs.find((a) => a.name === 'srcset');
      const src = srcset?.value ?? '';
      if (!/^\/obrazky\/pozadi\/vrstvy\/[a-z0-9_-]+\.webp$/.test(src)
        || !zdroj.attrs.some((a) => a.name === 'sizes')) continue;
      if (!cache.has(src)) cache.set(src, varianty(src));
      srcset.value = await cache.get(src);
      upravy.push({ ...zdroj.sourceCodeLocation, html: serializeOuter(zdroj) });
    }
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
export default function responzivniPozadi() {
  return {
    name: 'zahalka-responzivni-pozadi',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const adresar = fileURLToPath(dir);
        const optimalizuj = vytvorOptimalizatorPozadi(adresar);
        let pocet = 0;
        for await (const cesta of htmlSoubory(adresar)) {
          const html = await readFile(cesta, 'utf8');
          const vysledek = await optimalizuj(html);
          if (vysledek !== html) {
            await writeFile(cesta, vysledek);
            pocet += 1;
          }
        }
        logger.info(`Responzivní pozadí připraveno na ${pocet} stránkách.`);
      },
    },
  };
}
