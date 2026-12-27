import { Liquid } from 'liquidjs';
import { colorSchemeCss, expressCheckoutGlobals, registerShopifyLiquid, schemaDefaults, themeSettings } from '../tests/helpers/shopify-liquid.mjs';
import locale from '../locales/en.default.json';
import schemaLocale from '../locales/en.default.schema.json';
import data from '../config/settings_data.json';
import schema from '../config/settings_schema.json';
import brands from '../content/brands-source.json';
import merchantKit from './merchant-kit.json';

const basename = (path) => path.slice(path.lastIndexOf('/') + 1);
const byName = (files) => Object.fromEntries(Object.entries(files).map(([path, text]) => [basename(path), text]));

// Snippets and sections share one name space, as `render` resolves them on the store.
const templates = byName(
  import.meta.glob(['../snippets/*.liquid', '../sections/*.liquid'], { query: '?raw', import: 'default', eager: true }),
);
const icons = byName(import.meta.glob('../assets/*.svg', { query: '?raw', import: 'default', eager: true }));
// The content pack's brand logos, by path.
const brandLogos = import.meta.glob('../content/media/brands/*', { query: '?url', import: 'default', eager: true });
// Theme blocks, which `content_for` renders by type.
const blocks = byName(import.meta.glob('../blocks/*.liquid', { query: '?raw', import: 'default', eager: true }));

/** A section's source from `sections/`, by file name without `.liquid`. */
export const sectionSource = (name) => templates[`${name}.liquid`];
/** A theme block's source from `blocks/`, by type, or undefined for a type the section's own schema declares. */
export const blockSource = (type) => blocks[`${type}.liquid`];

const engine = new Liquid({ templates, extname: '.liquid' });
registerShopifyLiquid(engine, { locale, schemaLocale, readAsset: (name) => icons[name], readBlock: (type) => blocks[`${type}.liquid`] });
// Where .storybook/main.js serves the theme's assets.
engine.registerFilter('asset_url', (name) => `/theme-assets/${name}`);
// Shopify's CDN resizes asset images; stories serve the original file.
engine.registerFilter('asset_img_url', (name) => `/theme-assets/${name}`);
export const assetUrl = (name) => `/theme-assets/${name}`;

export const settings = themeSettings({ schema, data });

// The store's details from Settings > Store details, which the footer and contact page show, and the app-owned shop
// metafields Merchant Kit writes: the trust signals list and the free shipping minimum and return window it fills in
// (merchant-kit.json, the signals the Pen's Fencing Club boards show).
export const shop = {
  name: 'Fencing Club',
  email: 'support@fencing.club',
  phone: '4252602501',
  address: { street: '17190 128th Pl NE', city: 'Woodinville', province_code: 'WA', zip: '98072' },
  enabled_payment_types: ['visa', 'master', 'american_express', 'paypal', 'diners_club', 'discover'],
  customer_accounts_enabled: true,
  // The Brand entries the content pack installs: every other brand with a logo. As on the store, an entry's handle is
  // its vendor's handle.
  metaobjects: {
    brand: Object.fromEntries(
      Object.entries(brands)
        .filter(([, logo]) => logo)
        .map(([vendor, logo]) => [engine.filters.handle(vendor), { title: vendor, logo: { value: { src: brandLogos[`../content/${logo}`], alt: vendor } } }]),
    ),
  },
  metafields: { 'app--459324915713': Object.fromEntries(Object.entries(merchantKit).map(([key, value]) => [key, { value }])) },
};

/**
 * The shop with a vacation set in Merchant Kit (docs/shopify-vacation.md), dated from today so a story always shows
 * `phase`: `soon`, three days before the first day, while the notice runs, or `away`, on the third day away. `dates`
 * are its days the short way, as the theme writes them: the first and last day away, the day checkout opens and the
 * day orders ship.
 *
 * @param {'soon' | 'away'} phase
 * @param {'keep' | 'pause'} [orders]
 */
export function vacationShop(phase, orders = 'keep') {
  const day = (offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return date;
  };
  const iso = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  const short = (date) => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const first = phase === 'soon' ? 3 : -2;
  const [starts, ends, opens, ships] = [first, first + 11, first + 12, first + 13].map(day);
  const vacation = { version: 1, startsOn: iso(starts), endsOn: iso(ends), shipsOn: iso(ships), timeZone: 'America/Los_Angeles', orders, notice: { daysBefore: 7, message: '', link: null } };
  return {
    shop: { ...shop, metafields: { 'app--459324915713': { ...shop.metafields['app--459324915713'], vacation: { value: vacation } } } },
    dates: { starts: short(starts), ends: short(ends), opens: short(opens), ships: short(ships) },
  };
}

// The shopper's market and language, with a second of each so the header's selectors show.
const unitedStates = { iso_code: 'US', name: 'United States', currency: { iso_code: 'USD', symbol: '$' } };
const english = { iso_code: 'en', endonym_name: 'English' };
const localization = {
  country: unitedStates,
  language: english,
  available_countries: [{ iso_code: 'CA', name: 'Canada', currency: { iso_code: 'CAD', symbol: '$' } }, unitedStates],
  available_languages: [english, { iso_code: 'fr', endonym_name: 'français' }],
};

const globals = {
  settings,
  shop,
  localization,
  routes: { root_url: '/', search_url: '/search', cart_url: '/cart' },
  cart: { currency: { symbol: '$' } },
  // The cart's express checkout row, with the Pen's Shop Pay, Apple Pay and Google Pay as stand-ins.
  ...expressCheckoutGlobals,
  // liquidjs reads a `size` variable nothing set as the number of globals, where Shopify reads nil, so a snippet's
  // `size | default: 16` drew 5px icons. An empty `size` lets the default apply, as on the store.
  size: undefined,
};

/**
 * Renders a snippet or section with the given variables, as `{% render name, ...variables %}` would.
 *
 * @param {string} name The file name without `.liquid`.
 * @param {Record<string, unknown>} [variables]
 * @param {Record<string, unknown>} [extraGlobals] Globals such as `cart` or `shop` that replace the defaults. Unlike
 *   variables, every snippet the render reaches can read them.
 */
export function renderLiquid(name, variables = {}, extraGlobals = {}) {
  return engine.renderFileSync(name, variables, { globals: { ...globals, ...extraGlobals } });
}

/** The CSS variables layout/theme.liquid writes in its `{% style %}` block. */
export function themeCss() {
  return `${colorSchemeCss(settings.color_schemes)}\n${engine.renderFileSync('theme-tokens', {}, { globals })}`;
}

/**
 * A story `render` function for a snippet: its args become the snippet's variables. `stylesheets` are the theme CSS
 * files the section that renders it would load, beyond the layout's. `globals` replaces default globals such as
 * `cart`, `shop` or `routes`; as a function it gets the story's args.
 *
 * @param {string} name
 * @param {{ stylesheets?: string[], globals?: Record<string, unknown> | ((args: object) => Record<string, unknown>) }} [options]
 */
export const snippet =
  (name, { stylesheets = [], globals: extra = {} } = {}) =>
  (args) =>
    stylesheets.map((file) => `<link rel="stylesheet" href="${assetUrl(file)}">`).join('') +
    renderLiquid(name, args, typeof extra === 'function' ? extra(args) : extra);

/**
 * A story `render` function for a theme block: its args become the block's settings, over its schema defaults. The
 * block renders as a section's `{% content_for 'blocks' %}` would, with `blocks` as the blocks nested inside it.
 * `globals` adds page objects such as `request` or `collection`, or replaces defaults such as `routes`.
 *
 * @param {string} type The block's file name in `blocks/`, without `.liquid`.
 * @param {{ blocks?: object[], globals?: Record<string, unknown> }} [options] Nested blocks, each `{ id, type, settings, blocks }`.
 */
export const block =
  (type, { blocks = [], globals: extra = {} } = {}) =>
  (settings) =>
    engine.parseAndRenderSync(
      "{% content_for 'blocks' %}",
      { section: { id: 'story', blocks: [{ id: type, type, settings, blocks }] } },
      { globals: { ...globals, ...extra } },
    );

/**
 * A story `render` function for a section built on theme blocks: its args become the section's settings, over its
 * schema defaults. `blocks` are its theme blocks and `staticBlocks` the static ones its `{% content_for 'block' %}`
 * tags render, each `{ id, type, settings, blocks }`. `sectionBlocks` are blocks the section's own schema declares,
 * each `{ id, type, settings }`. `variables` adds page objects such as `blogs` or `collection`, and `globals` replaces
 * defaults such as `routes`. It renders inside the wrapper Shopify adds, with the schema's tag and class and, for a
 * section in a `group` such as `header-group`, that group's class, so styles and stacking that hang on the wrapper
 * show here as on the store. `id` is the section's `section.id`; a page of several sections gives each its own.
 *
 * @param {string} name The section's file name in `sections/`, without `.liquid`.
 * @param {{ id?: string, blocks?: object[], staticBlocks?: object[], sectionBlocks?: object[], variables?: Record<string, unknown>, globals?: Record<string, unknown>, group?: string }} [options]
 */
export const section =
  (name, { id = 'story', blocks = [], staticBlocks = [], sectionBlocks, variables = {}, globals: extra = {}, group } = {}) =>
  (settings) => {
    // As on a store, the section sees each theme block's id but not its type or settings; `content_for` renders them.
    // A section with its own blocks in its schema sees them whole, so `sectionBlocks` pass straight through.
    const current = {
      id,
      settings: { ...schemaDefaults(templates[`${name}.liquid`], schemaLocale), ...settings },
      blocks: sectionBlocks ? sectionBlocks.map((own) => ({ shopify_attributes: '', ...own })) : blocks.map(({ id }) => ({ id, type: '@theme', settings: {} })),
      theme_blocks: blocks,
      static_blocks: staticBlocks,
    };
    // On a store the snippets a section renders can read `section` and page objects such as `collection` too, so
    // they are globals for the render.
    const html = engine.renderFileSync(name, { ...variables, section: current }, { globals: { ...globals, ...variables, ...extra, section: current } });
    const { tag = 'div', class: schemaClass } = schemaOf(templates[`${name}.liquid`]);
    const classes = ['shopify-section', group && `shopify-section-group-${group}`, schemaClass].filter(Boolean).join(' ');
    return `<${tag} id="shopify-section-${name}" class="${classes}">${html}</${tag}>`;
  };

/** A section's or block's `{% schema %}`, or an empty one. */
export const schemaOf = (source) => {
  const schema = source.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/)?.[1];
  return schema ? JSON.parse(schema) : {};
};

/**
 * A story loader that runs a theme script once, before the story renders, so its play test doesn't start before the
 * script has run. Storybook runs the story markup's own script tags without waiting for them.
 *
 * @param {string} file A file in the theme's assets.
 */
export const loadScript = (file) => () =>
  document.querySelector(`script[data-theme-script="${file}"]`)
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = assetUrl(file);
        script.dataset.themeScript = file;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });

/**
 * A story loader that imports a theme script the store loads as a module. The browser runs a module once however
 * many times a story's markup adds its script tag, so stories share it with the sections that load it.
 *
 * @param {string} file A file in the theme's assets.
 */
export const loadModule = (file) => () => import(/* @vite-ignore */ assetUrl(file));

/**
 * A story loader that loads a theme stylesheet before the story renders. A section's own stylesheet tag loads as the
 * story renders, so without this a play test can run before the section's styles apply.
 *
 * @param {string} file A file in the theme's assets.
 */
export const loadStylesheet = (file) => () =>
  document.querySelector(`link[data-theme-stylesheet="${file}"]`)
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = assetUrl(file);
        link.dataset.themeStylesheet = file;
        link.onload = resolve;
        link.onerror = reject;
        document.head.append(link);
      });
