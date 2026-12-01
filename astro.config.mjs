// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import typografieAFotky from './src/remark/typografie-a-fotky.mjs';
import optimalizaceFotek from './src/integrations/optimalizace-fotek.mjs';

// https://astro.build/config
export default defineConfig({
  integrations: [optimalizaceFotek()],
  markdown: {
    processor: unified({
      remarkPlugins: [typografieAFotky],
    }),
  },
});
