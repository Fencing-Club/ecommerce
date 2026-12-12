import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { Liquid } from 'liquidjs';
import { metaobjectRecords } from './metaobject-records.mjs';
import { registerShopifyLiquid } from './shopify-liquid.mjs';

export const themeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const source = JSON.parse(await readFile(resolve(themeRoot, 'content/sizing-source.json'), 'utf8'));
const manifest = JSON.parse(await readFile(resolve(themeRoot, 'content/manifest.json'), 'utf8'));

export function chartFixtures() {
  const records = metaobjectRecords(manifest, (name) => ({ src: `/content/media/${name}.png` }));
  return source.charts.map((chart) => records.get(`chart.${chart.handle}`));
}

// A template's blocks as `content_for` reads them: the ones it lists, in order, and its static ones.
function templateBlocks(container) {
  const entries = Object.entries(container.blocks ?? {});
  const convert = ([id, block]) => ({ id, type: block.type, settings: block.settings ?? {}, ...templateBlocks(block), ...(block.disabled ? { disabled: true } : {}) });
  const order = container.block_order ?? entries.filter(([, block]) => !block.static).map(([id]) => id);
  return {
    blocks: order.map((id) => [id, container.blocks[id]]).filter(([, block]) => block && !block.static && !block.disabled).map(convert),
    static_blocks: entries.filter(([, block]) => block.static).map(convert),
  };
}

export function createSizingLiquid({ cache = false, fs } = {}) {
  const engine = new Liquid({ root: [`${themeRoot}/snippets`, `${themeRoot}/sections`], extname: '.liquid', cache, ...(fs ? { fs } : {}) });
  registerShopifyLiquid(engine, {
    readAsset: (name) => readFileSync(resolve(themeRoot, 'assets', name), 'utf8'),
    readBlock: (type) => readFileSync(resolve(themeRoot, 'blocks', `${type}.liquid`), 'utf8'),
    locale: JSON.parse(readFileSync(resolve(themeRoot, 'locales', 'en.default.json'), 'utf8')),
    schemaLocale: JSON.parse(readFileSync(resolve(themeRoot, 'locales', 'en.default.schema.json'), 'utf8')),
  });
  return {
    async renderTemplate(name, context) {
      const template = JSON.parse(await readFile(resolve(themeRoot, 'templates', `${name}.json`), 'utf8'));
      const parts = [];
      for (const id of template.order) {
        const section = template.sections[id];
        if (section.disabled) continue;
        parts.push(await this.renderFile(section.type, {
          ...context,
          request: { ...context.request, page_type: name.startsWith('metaobject/') ? 'metaobject' : 'page' },
          section: { id, settings: section.settings, ...templateBlocks(section) },
        }));
      }
      return parts.join('\n');
    },
    renderFile(name, context) {
      const globals = Object.fromEntries(['settings', 'routes', 'pages', 'metaobjects', 'metaobject', 'page', 'product', 'request', 'section']
        .map((key) => [key, context[key]]));
      return engine.renderFile(name, context, { globals });
    },
  };
}

export function sizingContext(charts = chartFixtures()) {
  return {
    settings: { size_chart_catalog: charts, size_chart_default_unit: 'in' },
    metaobjects: { size_chart: { values: charts } },
    pages: { 'size-charts': { title: 'Size charts', url: '/pages/size-charts' } },
    routes: { root_url: '/' }, request: { design_mode: false },
    page: { title: 'Size charts' }, section: { id: 'test-section' },
    instance_id: 'test-chart', chart: charts[0], metaobject: charts[0],
  };
}