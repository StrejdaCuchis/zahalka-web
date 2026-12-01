import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'parse5';
import sharp from 'sharp';
import { vytvorOptimalizatorPozadi } from '../src/integrations/responzivni-pozadi.mjs';

async function priprav(t, width = 960, height = 800) {
  const adresar = await mkdtemp(join(tmpdir(), 'zahalka-pozadi-'));
  t.after(() => rm(adresar, { recursive: true, force: true }));
  await mkdir(join(adresar, 'obrazky/pozadi/vrstvy'), { recursive: true });
  const src = '/obrazky/pozadi/vrstvy/varianta-1-mobil-1.webp';
  await sharp(Buffer.from(`<svg width="${width}" height="${height}"><ellipse cx="${width/2}" cy="${height/2}" rx="${width/3}" ry="${height/3}" fill="#a9b6e8"/></svg>`)).webp().toFile(join(adresar, src.slice(1)));
  return { adresar, src, optimalizuj: vytvorOptimalizatorPozadi(adresar) };
}

function zdroje(html) {
  const vysledek = [];
  function projdi(uzel) {
    if (uzel.tagName === 'source') vysledek.push(Object.fromEntries(uzel.attrs.map(({ name, value }) => [name, value])));
    for (const dite of uzel.childNodes ?? []) projdi(dite);
  }
  projdi(parse(html));
  return vysledek;
}

test('responsive blobs preserve alpha, proportions, layout, media selection and the original high-resolution image', async (t) => {
  const { adresar, src, optimalizuj } = await priprav(t);
  const original = await readFile(join(adresar, src.slice(1)));
  const html = `<picture class="blob" style="--sirka:0.69259;--x:0.06235;--y:0.72604"><source media="(max-width: 500px)" srcset="${src}" sizes="69.259vw"><img src="data:image/svg+xml,test" alt="" width="960" height="800" decoding="async"></picture>`;
  const po = await optimalizuj(html);
  assert.equal(po.replace(/<source\b[^>]*>/g, ''), html.replace(/<source\b[^>]*>/g, ''));
  const [source] = zdroje(po);
  assert.equal(source.media, '(max-width: 500px)');
  assert.equal(source.sizes, '69.259vw');
  assert.ok(source.srcset.endsWith(`${src} 960w`));
  for (const varianta of source.srcset.split(', ')) {
    const [url, sirka] = varianta.split(' ');
    const { data, info } = await sharp(join(adresar, url.slice(1))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, Number.parseInt(sirka));
    assert.ok(Math.abs(info.height/info.width-800/960) < 0.003);
    assert.equal(info.channels, 4);
    assert.equal(data[3], 0); // Roh zůstává průhledný, žádné barevné pozadí.
    assert.equal(data[(Math.floor(info.height/2)*info.width+Math.floor(info.width/2))*4+3], 255);
  }
  assert.deepEqual(await readFile(join(adresar, src.slice(1))), original);
  assert.equal(await optimalizuj(po), po);
});

test('small blobs are not enlarged and content photos or manually supplied responsive sources are untouched', async (t) => {
  const { adresar, src, optimalizuj } = await priprav(t, 180, 150);
  const dalsi = '<picture><source srcset="/obrazky/akce/foto.webp" sizes="100vw"></picture><picture><source srcset="/obrazky/pozadi/vrstvy/jiny.webp 720w" sizes="50vw"></picture>';
  const po = await optimalizuj(`<picture><source srcset="${src}" sizes="50vw"></picture>${dalsi}`);
  assert.equal(zdroje(po)[0].srcset, `${src} 180w`);
  assert.ok(po.endsWith(dalsi));
  assert.equal((await readdir(join(adresar, '_pozadi'))).length, 0);
});
