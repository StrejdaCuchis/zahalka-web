import { getCollection } from 'astro:content';

export function nactiViditelneAkce() {
  return getCollection('akce', ({ data }) => !data.skryta);
}
