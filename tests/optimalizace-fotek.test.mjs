import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'parse5';
import sharp from 'sharp';
import { vytvorOptimalizator } from '../src/integrations/optimalizace-fotek.mjs';

function obrazky(html) {
  const nalezene = [];
  function projdi(uzel) {
    if (uzel.tagName === 'img') nalezene.push(Object.fromEntries(uzel.attrs.map(({ name, value }) => [name, value])));
    for (const dite of uzel.childNodes ?? []) projdi(dite);
  }
  projdi(parse(html));
  return nalezene;
}

async function priprav(t, width = 1080, height = 1350) {
  const adresar = await mkdtemp(join(tmpdir(), 'zahalka-fotky-'));
  t.after(() => rm(adresar, { recursive: true, force: true }));
  await mkdir(join(adresar, 'obrazky/akce'), { recursive: true });
  const cesta = join(adresar, 'obrazky/akce/instagram.png');
  await sharp({ create: { width, height, channels: 4, background: '#2e5e4e' } }).png().toFile(cesta);
  return { adresar, cesta, optimalizuj: vytvorOptimalizator(adresar) };
}

test('Instagram PNG gets real responsive WebP files without cropping or changing layout, consent scripts or originals', async (t) => {
  const { adresar, cesta, optimalizuj } = await priprav(t);
  const original = await readFile(cesta);
  const pred = '<article class="karta"><a href="/obrazky/akce/instagram.png"><figure><img src="/obrazky/akce/instagram.png" alt="Plakát &amp; program" width="1080" height="1350" loading="lazy" class="foto"></figure></a></article>';
  const skriptAStyl = '<script>const text = "<img src=\'/obrazky/akce/instagram.png\'>";</script><style>.foto { width:100%;height:auto }</style>';
  const po = await optimalizuj(pred + skriptAStyl);
  const [img] = obrazky(po);
  assert.equal(img.alt, 'Plakát & program');
  assert.equal(img.width, '1080');
  assert.equal(img.height, '1350');
  assert.equal(img.loading, 'lazy');
  assert.equal(img.fetchpriority, undefined);
  assert.equal(img.class, 'foto');
  assert.match(img.sizes, /^auto, /);
  assert.ok(po.endsWith(skriptAStyl));
  assert.ok(po.includes('<a href="/obrazky/akce/instagram.png">'));
  assert.deepEqual(await readFile(cesta), original);
  for (const kandidat of img.srcset.split(', ')) {
    const [url, rozmer] = kandidat.split(' ');
    const metadata = await sharp(join(adresar, url.slice(1))).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, Number.parseInt(rozmer));
    assert.equal(metadata.height / metadata.width, 1350 / 1080);
    assert.ok(metadata.width <= 1080);
  }
  assert.equal(await optimalizuj(po), po);
});

test('small uploads are never enlarged and repeating an image reuses generated variants', async (t) => {
  const { adresar, optimalizuj } = await priprav(t, 180, 240);
  const html = '<img src="/obrazky/akce/instagram.png" alt="Fotka" loading="eager">';
  const [img] = obrazky(await optimalizuj(html + html));
  assert.equal(img.width, '180');
  assert.equal(img.height, '240');
  assert.ok(!img.sizes.startsWith('auto'));
  assert.match(img.srcset, / 180w$/);
  assert.equal((await readdir(join(adresar, '_fotky'))).length, 1);
});

test('backgrounds, external images and existing responsive pictures remain byte-for-byte unchanged', async (t) => {
  const { optimalizuj } = await priprav(t);
  const html = '<img src="/obrazky/pozadi/vrstvy/tvar.webp" alt=""><img src="https://example.com/foto.jpg" alt="Fotka"><picture><source srcset="jiny.webp"><img src="/obrazky/akce/instagram.png" alt="Plakát"></picture><img src="/obrazky/akce/instagram.png" srcset="vlastni.webp 720w" alt="Plakát">';
  assert.equal(await optimalizuj(html), html);
});

test('replacing an uploaded file changes generated URLs so browsers do not reuse an old photo', async (t) => {
  const { adresar, cesta, optimalizuj } = await priprav(t);
  const html = '<img src="/obrazky/akce/instagram.png" alt="Plakát">';
  const [pred] = obrazky(await optimalizuj(html));
  await sharp({ create: { width: 1080, height: 1350, channels: 3, background: '#e28b5a' } }).png().toFile(cesta);
  const [po] = obrazky(await vytvorOptimalizator(adresar)(html));
  assert.notEqual(pred.src, po.src);
});
