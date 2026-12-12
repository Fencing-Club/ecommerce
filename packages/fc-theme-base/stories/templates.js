import settingsSchema from '../config/settings_schema.json';
import data from '../config/settings_data.json';
import { blockSource, schemaOf, section, sectionSource, settings as themeSettings } from './liquid.js';
import { blogs, collections, linklists, metaobjects, pages, resolveSetting } from './store.js';

// Stories that render sections as the store's templates and section groups set them up: `templates/*.json`,
// `templates/metaobject/*.json` and `sections/*-group.json`, with every block, setting and link the theme editor saved.

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob(['../templates/**/*.json', '../sections/*.json'], { query: '?raw', import: 'default', eager: true }),
  ).map(([path, text]) => [
    path.replace(/^\.\.\/(templates|sections)\//, '').replace(/\.json$/, ''),
    // Shopify writes a comment above the JSON.
    JSON.parse(text.replace(/^\s*\/\*[\s\S]*?\*\//, '')),
  ]),
);

const fileOf = (name) => {
  const file = files[name];
  if (!file) throw new Error(`No template or section group named ${name}`);
  return file;
};

const resolveSettings = (definitions = [], values = {}) =>
  Object.fromEntries(
    Object.entries(values).map(([id, value]) => {
      const definition = definitions.find((setting) => setting.id === id);
      return [id, resolveSetting(definition?.type, value, definition?.metaobject_type)];
    }),
  );

// App blocks render on the store from the app's own code, so stories leave them out.
const isAppBlock = (type) => type.startsWith('shopify://apps/');

/**
 * The blocks a section or block holds in a template, in their order, split into the ones it renders with
 * `{% content_for 'blocks' %}` and its static ones. Each is `{ id, type, settings, blocks, static_blocks }`, with its
 * settings read from the block's schema: a theme block's own, or the section's for blocks its schema declares. A hidden
 * block is left out, and a hidden static block is marked `disabled`, so `content_for` renders nothing for it.
 */
function templateBlocks(container, sectionBlocks = []) {
  const entries = Object.entries(container.blocks ?? {}).filter(([, block]) => !isAppBlock(block.type));
  const convert = ([id, block]) => {
    const source = blockSource(block.type);
    const schema = source ? schemaOf(source) : (sectionBlocks.find((own) => own.type === block.type) ?? {});
    const nested = templateBlocks(block, sectionBlocks);
    const converted = { id, type: block.type, settings: resolveSettings(schema.settings, block.settings), blocks: nested.blocks, static_blocks: nested.static_blocks };
    return block.disabled ? { ...converted, disabled: true } : converted;
  };
  const dynamic = new Map(entries.filter(([, block]) => !block.static && !block.disabled));
  const order = (container.block_order ?? [...dynamic.keys()]).filter((id) => dynamic.has(id));
  return {
    blocks: order.map((id) => convert([id, dynamic.get(id)])),
    static_blocks: entries.filter(([, block]) => block.static).map(convert),
  };
}

/**
 * The theme settings as Liquid reads them on the store: menu, page, collection, image and metaobject settings give
 * those resources. A snippet story whose snippet reads such a setting renders with these as its `settings` global.
 */
export const storeSettings = { ...themeSettings, ...resolveSettings(settingsSchema.flatMap((group) => group.settings ?? []), themeSettings) };

// What every page can read: the store's menus, pages, collections, blogs and metaobjects, and the theme settings.
const storeGlobals = {
  linklists,
  pages,
  collections,
  blogs,
  metaobjects,
  settings: storeSettings,
};

/** The `request` and `template` objects for a template: `page.about` is a page with the suffix about. */
const pageContext = (name) => {
  if (name.endsWith('-group')) return {};
  const [type, suffix = null] = name.split('/').at(-1) === name ? name.split('.') : name.split('/');
  return { request: { page_type: type }, template: { name: type, suffix, toString: () => name } };
};

/**
 * A story `render` function for one section of a template or section group, set up as the store has it. Its args
 * replace the section's settings. `variables` adds the page's objects, such as `product` or `collection`, and
 * `globals` replaces defaults such as `request`. `blocks` changes the template's blocks by id, such as
 * `{ 'support-band': { disabled: false } }` to show a hidden one.
 *
 * @param {string} name A template or section group: `index`, `page.about`, `metaobject/size_chart`, `header-group`.
 * @param {string} key The section's key in the file, or its type when only one section has it.
 * @param {{ variables?: Record<string, unknown>, globals?: Record<string, unknown>, blocks?: Record<string, object> }} [options]
 */
export function templateSection(name, key, { variables = {}, globals = {}, blocks: changes = {} } = {}) {
  const file = fileOf(name);
  const matches = file.sections[key] ? [key] : Object.keys(file.sections).filter((id) => file.sections[id].type === key);
  if (matches.length !== 1) throw new Error(`${name} has ${matches.length} sections of type ${key}; name one by its key`);
  const [id] = matches;
  const stored = file.sections[id];
  const entry = { ...stored, blocks: Object.fromEntries(Object.entries(stored.blocks ?? {}).map(([blockId, block]) => [blockId, { ...block, ...changes[blockId] }])) };
  const schema = schemaOf(sectionSource(entry.type));
  const ownBlocks = (schema.blocks ?? []).filter((own) => own.name);
  const { blocks, static_blocks } = templateBlocks(entry, ownBlocks);
  const settings = resolveSettings(schema.settings, entry.settings);
  const options = {
    id,
    variables,
    globals: { ...storeGlobals, ...pageContext(name), ...globals },
    group: name.endsWith('-group') ? name : undefined,
    ...(ownBlocks.length ? { sectionBlocks: blocks } : { blocks, staticBlocks: static_blocks }),
  };
  return (args = {}) => section(entry.type, options)({ ...settings, ...args });
}

/**
 * The blocks a section's own schema declares, as a template or section group sets them up, in their order: for stories
 * that render the section with their own objects and settings.
 *
 * @param {string} name A template or section group, such as `product`.
 * @param {string} key The section's key in the file.
 */
export function templateSectionBlocks(name, key) {
  const entry = fileOf(name).sections[key];
  if (!entry) throw new Error(`${name} has no section ${key}`);
  const ownBlocks = (schemaOf(sectionSource(entry.type)).blocks ?? []).filter((own) => own.name);
  return templateBlocks(entry, ownBlocks).blocks;
}

// Sections a layout renders with `{% section %}`, whose settings the theme settings keep.
const staticSection = (type, options) => {
  const current = typeof data.current === 'string' ? data.presets[data.current] : data.current;
  const schema = schemaOf(sectionSource(type));
  return section(type, options)(resolveSettings(schema.settings, current.sections?.[type]?.settings));
};

const groupSections = (name, options) =>
  fileOf(name)
    .order.filter((key) => !fileOf(name).sections[key].disabled)
    .map((key) => templateSection(name, key, options)(options.sections?.[key]));

/**
 * A story `render` function for a whole page as its template lays it out: in `layout/theme.liquid`, the header group,
 * then the template's sections in `<main>`, then the footer group; in `layout/password.liquid`, the password header and
 * footer around them. `variables` adds the page's objects, such as `product`, to every section.
 *
 * @param {string} name A template: `index`, `product`, `page.about`, `metaobject/size_chart`.
 * @param {{ variables?: Record<string, unknown>, globals?: Record<string, unknown>, sections?: Record<string, object> }} [options]
 *   `sections` changes the template's sections' settings by key, such as `{ hero: { header_overlay: false } }`.
 */
export const templatePage =
  (name, { variables = {}, globals = {}, sections = {} } = {}) =>
  () => {
    const file = fileOf(name);
    const context = { variables, globals: { ...pageContext(name), ...globals } };
    const main = groupSections(name, { ...context, sections }).join('');
    if (file.layout === 'password') {
      const options = { variables, globals: { ...storeGlobals, ...context.globals } };
      return `${staticSection('main-password-header', options)}<main id="MainContent" class="password-main">${main}</main><footer>${staticSection('main-password-footer', options)}</footer>`;
    }
    return themeLayout(name, main, context);
  };

// `layout/theme.liquid`'s page: the header group, the template's sections in `<main>`, then the footer group.
const themeLayout = (name, main, context) =>
  [
    `<div class="header-group">${groupSections('header-group', context).join('')}</div>`,
    `<main id="MainContent" class="content-for-layout focus-none" role="main" tabindex="-1" data-template="${name}">${main}</main>`,
    groupSections('footer-group', context).join(''),
  ].join('');

/**
 * A story `render` function for a page whose template is Liquid and renders one section with `{% section %}`, such as
 * `gift_card`: that section in `<main>`, between the header and footer groups. Its args replace the section's settings.
 * `variables` adds the page's objects, such as `gift_card`, to every section.
 *
 * @param {string} name The template: `gift_card`.
 * @param {string} type The section the template renders.
 * @param {{ variables?: Record<string, unknown>, globals?: Record<string, unknown> }} [options]
 */
export const sectionPage =
  (name, type, { variables = {}, globals = {} } = {}) =>
  (args = {}) => {
    const context = { variables, globals: { ...pageContext(name), ...globals } };
    const main = section(type, { id: type, variables, globals: { ...storeGlobals, ...context.globals } })(args);
    return themeLayout(name, main, context);
  };
