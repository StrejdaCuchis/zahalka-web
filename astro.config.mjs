// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import typografieAFotky from './src/remark/typografie-a-fotky.mjs';
import optimalizaceFotek from './src/integrations/optimalizace-fotek.mjs';
import responzivniPozadi from './src/integrations/responzivni-pozadi.mjs';

// https://astro.build/config
export default defineConfig({
  integrations: [optimalizaceFotek(), responzivniPozadi()],
  markdown: {
    processor: unified({
      remarkPlugins: [typografieAFotky],
    }),
  },
});
