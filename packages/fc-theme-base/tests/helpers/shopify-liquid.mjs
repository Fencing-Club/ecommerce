// Stand-ins for the Shopify-only Liquid tags and filters, so theme files render through liquidjs outside a store.
// The unit tests, the component lab and Storybook all register them from here. They approximate Shopify's output:
// enough to render and test markup, not a replacement for checking the theme on a store.

import { Hash, Tag, evalToken } from 'liquidjs';

const escapeAttribute = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const money = (amount) => `$${(amount / 100).toFixed(2)}`;

// The titles Shopify gives the marks `payment_type_svg_tag` draws.
const paymentNames = {
  american_express: 'American Express',
  diners_club: 'Diners Club',
  discover: 'Discover',
  master: 'Mastercard',
  paypal: 'PayPal',
  visa: 'Visa',
};

// Block tags whose body Shopify handles itself. `stylesheet` keeps its CSS inline; the others render nothing.
function registerBlockTag(engine, name, render) {
  engine.registerTag(name, {
    parse(_token, tokens) {
      this.content = '';
      const stream = this.liquid.parser.parseStream(tokens);
      stream.on('token', (token) => {
        if (token.name === `end${name}`) stream.stop();
        else this.content += token.getText();
      });
      stream.start();
    },
    render() {
      return render(this.content);
    },
  });
}

// Block tags whose Liquid body renders as usual, wrapped in `open` and `close`.
function registerRenderedBlockTag(engine, name, { open = '', close = '' } = {}) {
  engine.registerTag(name, {
    parse(token, tokens) {
      this.templates = [];
      const stream = this.liquid.parser.parseStream(tokens);
      stream
        .on(`tag:end${name}`, () => stream.stop())
        .on('template', (template) => this.templates.push(template))
        .on('end', () => {
          throw new Error(`tag ${token.getText()} not closed`);
        });
      stream.start();
    },
    *render(context, emitter) {
      emitter.write(open);
      yield this.liquid.renderer.renderTemplates(this.templates, context, emitter);
      emitter.write(close);
    },
  });
}

// Blocks whose body Shopify doesn't render as Liquid, so neither rule below applies inside them.
const unparsedBlocks = new Set(['raw', 'comment', 'doc', 'schema', 'javascript', 'stylesheet']);

// Whether a quote opened inside `markup` is still open at its end.
const quoteOpen = (markup) => {
  let quote;
  for (const char of markup) {
    if (quote) quote = char === quote ? undefined : quote;
    else if (char === "'" || char === '"') quote = char;
  }
  return quote !== undefined;
};

/**
 * Liquid source as Shopify reads it, where it differs from liquidjs. Merchant Kit's tests keep the same rules in
 * apps/merchant-kit/tests/shopifyLiquid.ts. Shopify splits a template on its first `%}` after
 * `{%` and its first `}` after `{{`, even inside quotes, so an output tag with a brace in it breaks there; this throws
 * for one. And when `{%-` or `{{-` trims a run of text that's only whitespace, Shopify keeps the run's first character,
 * unless the tag before it trimmed the run away already. So a snippet that starts with `{% enddoc %}` and a line break
 * before `{%- liquid` puts that line break before its output. This keeps the character, and the run's other lines
 * inside the tag, so error line numbers don't move.
 */
export function shopifySource(source, file = 'template') {
  const delimiter = /\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}?/g;
  let output = '';
  let at = 0;
  let previous = '';
  let unparsed;
  let depth = 0;
  for (const match of String(source).matchAll(delimiter)) {
    let text = source.slice(at, match.index);
    let token = match[0];
    at = match.index + token.length;
    const name = /^\{%-?\s*(\w+)/.exec(token)?.[1];
    if (unparsed) {
      if (name === unparsed) depth++;
      else if (name === `end${unparsed}` && --depth === 0) unparsed = undefined;
      output += text + token;
      previous = token;
      continue;
    }
    if (token.startsWith('{{') && (!token.endsWith('}}') || quoteOpen(token))) {
      const line = source.slice(0, match.index).split('\n').length;
      throw new Error(`${file}:${line}: Shopify ends an output tag at its first }, so ${token} breaks there.`);
    }
    const trimmedBefore = previous.endsWith('-%}') || previous.endsWith('-}}');
    if (token[2] === '-' && !trimmedBefore && /^\s+$/.test(text)) {
      token = token.slice(0, 2) + text.slice(1) + token.slice(3);
      text = text[0];
    }
    if (unparsedBlocks.has(name)) {
      unparsed = name;
      depth = 1;
    }
    output += text + token;
    previous = token;
  }
  return output + source.slice(at);
}

/**
 * Makes `engine` read every template as Shopify does (`shopifySource`): the ones it parses from a string and the ones it
 * loads by name, such as snippets for `render`.
 */
export function shopifyParsing(engine) {
  const parse = engine.parse.bind(engine);
  engine.parse = (html, filepath) => parse(shopifySource(html, filepath), filepath);
  const fs = engine.options.fs;
  // liquidjs's own file system is a read-only module, so these are new properties over it rather than assignments.
  engine.options.fs = Object.create(fs, {
    readFile: { value: async (file) => shopifySource(await fs.readFile(file), file) },
    readFileSync: { value: (file) => shopifySource(fs.readFileSync(file), file) },
  });
}

// The defaults a section's or block's {% schema %} declares, so its settings read as they would on a store before a
// merchant edits them. A default written as a `t:` key reads as its text in `schemaLocale`
// (locales/en.default.schema.json), as Shopify fills it in.
export function schemaDefaults(source, schemaLocale = {}) {
  const schema = source.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/)?.[1];
  if (!schema) return {};
  const settings = JSON.parse(schema).settings ?? [];
  const translate = (value) =>
    typeof value === 'string' && value.startsWith('t:') ? (value.slice(2).split('.').reduce((node, key) => node?.[key], schemaLocale) ?? value) : value;
  return Object.fromEntries(settings.filter((setting) => setting.id && setting.default !== undefined).map((setting) => [setting.id, translate(setting.default)]));
}

// `{% content_for 'blocks' %}` renders the theme blocks of the section or block it sits in, each from
// `blocks/<type>.liquid` with `block` set, inside the `shopify-block` wrapper Shopify adds.
// `{% content_for 'block', type: 'x', id: 'y' %}` renders one static block, taking its settings from the parent's
// `static_blocks` when one has that id; other arguments become variables of the block. As on a store, a section's
// `blocks` leaves its static blocks out, and a static block marked `disabled`, hidden in the editor, renders nothing.
// Blocks are arrays of `{ id, type, settings, blocks, static_blocks }`. A parent's `theme_blocks`, when set, are the
// blocks to render, so its `blocks` can hide their settings as a store does.
function registerContentFor(engine, readBlock, schemaLocale) {
  const parsed = new Map();
  const load = (type) => {
    if (!parsed.has(type)) {
      const source = readBlock?.(type);
      if (source === undefined) throw new Error(`No block file blocks/${type}.liquid`);
      parsed.set(type, { templates: engine.parse(source), defaults: schemaDefaults(source, schemaLocale) });
    }
    return parsed.get(type);
  };

  engine.registerTag(
    'content_for',
    class extends Tag {
      constructor(token, remainTokens, liquid) {
        super(token, remainTokens, liquid);
        this.kind = this.tokenizer.readValue();
        this.arguments = new Hash(this.tokenizer);
      }

      *render(context, emitter) {
        const kind = yield evalToken(this.kind, context);
        const { type, id, ...variables } = yield this.arguments.render(context);
        const parent = context.getSync(['content_for_parent']) ?? context.getSync(['section']) ?? {};
        let blocks;
        if (kind === 'blocks') blocks = parent.theme_blocks ?? parent.blocks ?? [];
        else if (kind === 'block') blocks = [(parent.static_blocks ?? []).find((block) => block.id === id) ?? { id, type }].filter((block) => !block.disabled);
        else throw new Error(`content_for '${kind}' is not supported`);

        for (const block of blocks) {
          const { templates, defaults } = load(block.type);
          const resolved = { shopify_attributes: '', blocks: [], ...block, settings: { ...defaults, ...block.settings } };
          emitter.write(`<div id="shopify-block-${block.id}" class="shopify-block">`);
          context.push({ ...variables, block: resolved, content_for_parent: resolved });
          yield this.liquid.renderer.renderTemplates(templates, context, emitter);
          context.pop();
          emitter.write('</div>');
        }
      }
    },
  );
}

// `{% paginate blog.articles by 7 %}` renders the first page, as a store does until the shopper pages on: inside it the
// list holds its first 7 items, and `paginate` describes the pages. As on Shopify, one page has no page links, and more
// link the next two pages and the last, with an ellipsis between.
function registerPaginate(engine) {
  engine.registerTag(
    'paginate',
    class extends Tag {
      constructor(token, remainTokens, liquid) {
        super(token, remainTokens, liquid);
        this.list = this.tokenizer.readValue();
        this.tokenizer.skipBlank();
        if (this.tokenizer.readIdentifier().content !== 'by') throw new Error(`Cannot read ${token.getText()}`);
        this.size = this.tokenizer.readValue();
        this.templates = [];
        const stream = liquid.parser.parseStream(remainTokens);
        stream
          .on('tag:endpaginate', () => stream.stop())
          .on('template', (template) => this.templates.push(template))
          .on('end', () => {
            throw new Error(`tag ${token.getText()} not closed`);
          });
        stream.start();
      }

      *render(context, emitter) {
        const list = (yield evalToken(this.list, context)) ?? [];
        const size = Number(yield evalToken(this.size, context));
        const pages = Math.max(1, Math.ceil(list.length / size));
        const link = (page) => ({ title: page, url: `?page=${page}`, is_link: true });
        const parts = [];
        for (let page = 1; pages > 1 && page <= pages; page += 1) {
          if (page === 1) parts.push({ title: 1, is_link: false });
          else if (page < 4 || page === pages) parts.push(link(page));
          else if (parts.at(-1).title !== '&hellip;') parts.push({ title: '&hellip;', is_link: false });
        }
        const paginate = {
          current_page: 1,
          current_offset: 0,
          page_size: size,
          items: list.length,
          pages,
          parts,
          previous: null,
          next: pages > 1 ? link(2) : null,
        };
        // The list's own path, such as `blog.articles`, reads as the first page.
        const [root, ...keys] = this.list.getText().split('.');
        const firstPage = (object, [key, ...rest]) => ({ ...object, [key]: rest.length ? firstPage(object[key], rest) : list.slice(0, size) });
        context.push({ paginate, [root]: keys.length ? firstPage(context.getSync([root]), keys) : list.slice(0, size) });
        yield this.liquid.renderer.renderTemplates(this.templates, context, emitter);
        context.pop();
      }
    },
  );
}

// `{% form 'customer', id: 'x', class: 'y' %}` renders a <form> around its body, with `form` set to a fresh form: no
// errors and not yet posted. A `form_state` variable, such as `{ errors: ..., 'posted_successfully?': true }`, stands
// in for a submitted one.
function registerForm(engine) {
  engine.registerTag(
    'form',
    class extends Tag {
      constructor(token, remainTokens, liquid) {
        super(token, remainTokens, liquid);
        this.kind = this.tokenizer.readValue();
        this.arguments = new Hash(this.tokenizer);
        this.templates = [];
        const stream = liquid.parser.parseStream(remainTokens);
        stream
          .on('tag:endform', () => stream.stop())
          .on('template', (template) => this.templates.push(template))
          .on('end', () => {
            throw new Error(`tag ${token.getText()} not closed`);
          });
        stream.start();
      }

      *render(context, emitter) {
        const kind = yield evalToken(this.kind, context);
        const { id, class: className } = yield this.arguments.render(context);
        const attributes = [`method="post"`, `action="/${kind === 'customer' || kind === 'contact' ? 'contact' : kind}"`];
        if (id) attributes.push(`id="${escapeAttribute(id)}"`);
        if (className) attributes.push(`class="${escapeAttribute(className)}"`);
        emitter.write(`<form ${attributes.join(' ')}><input type="hidden" name="form_type" value="${escapeAttribute(kind)}">`);
        const state = context.getSync(['form_state']) ?? {};
        context.push({ form: { errors: null, 'posted_successfully?': false, email: '', ...state } });
        yield this.liquid.renderer.renderTemplates(this.templates, context, emitter);
        context.pop();
        emitter.write('</form>');
      }
    },
  );
}

const walletButton = (name) =>
  `<button type="button" style="flex: 1; height: var(--shopify-accelerated-checkout-button-inline-size); border: 0; border-radius: var(--shopify-accelerated-checkout-button-border-radius); background: var(--foreground); color: var(--background); font-size: var(--text-sm); font-weight: 600;">${name}</button>`;

/**
 * The cart's `additional_checkout_buttons` and `content_for_additional_checkout_buttons` globals. Shopify draws the
 * express checkout buttons in a closed shadow root from the store's payment settings; these are plain stand-ins in a
 * row, sized by the custom properties the theme sets on Shopify's element.
 */
export const expressCheckoutGlobals = {
  additional_checkout_buttons: true,
  content_for_additional_checkout_buttons: `<shopify-accelerated-checkout-cart style="display: flex; gap: 8px;">${['Shop Pay', 'Apple Pay', 'Google Pay'].map(walletButton).join('')}</shopify-accelerated-checkout-cart>`,
};

/**
 * Registers the Shopify tags and filters on a liquidjs engine.
 *
 * @param {import('liquidjs').Liquid} engine
 * @param {object} options
 * @param {object} [options.locale] The parsed `locales/en.default.json`, for the `t` filter.
 * @param {object} [options.schemaLocale] The parsed `locales/en.default.schema.json`, for blocks' `t:` defaults.
 * @param {(name: string) => string} [options.readAsset] Returns an asset's text, for `inline_asset_content`.
 * @param {(type: string) => string | undefined} [options.readBlock] Returns `blocks/<type>.liquid`, for `content_for`.
 */
export function registerShopifyLiquid(engine, { locale = {}, schemaLocale = {}, readAsset, readBlock } = {}) {
  shopifyParsing(engine);
  registerContentFor(engine, readBlock, schemaLocale);
  for (const name of ['doc', 'schema', 'javascript']) registerBlockTag(engine, name, () => '');
  registerForm(engine);
  registerBlockTag(engine, 'stylesheet', (content) => `<style>${content}</style>`);
  // `style` renders its Liquid body inside a <style> element.
  registerRenderedBlockTag(engine, 'style', { open: '<style>', close: '</style>' });
  registerPaginate(engine);

  engine.registerFilter('asset_url', (name) => `/assets/${name}`);
  engine.registerFilter('stylesheet_tag', (url) => `<link rel="stylesheet" href="${escapeAttribute(url)}">`);
  // Files Shopify hosts for every theme, such as the Add to Apple Wallet badge.
  engine.registerFilter('shopify_asset_url', (name) => `https://cdn.shopify.com/s/shopify/${name}`);
  engine.registerFilter('inline_asset_content', (name) => {
    if (!readAsset || !/^[a-z0-9-]+\.svg$/.test(name)) throw new Error(`Cannot inline ${name}`);
    return readAsset(name);
  });
  engine.registerFilter('t', (key, ...options) => {
    let value = key.split('.').reduce((current, part) => current?.[part], locale);
    if (value && typeof value === 'object') value = Object.fromEntries(options).count === 1 ? value.one : value.other;
    if (typeof value !== 'string') return key;
    for (const [name, replacement] of options) value = value.replaceAll(`{{ ${name} }}`, String(replacement));
    // Shopify escapes translations unless the key ends in _html.
    return key.endsWith('_html') ? value : escapeAttribute(value).replaceAll("'", '&#39;');
  });
  // A photo on Shopify's CDN comes at the width asked for, as the store serves it; the theme's own images come as they are.
  engine.registerFilter('image_url', (image, ...options) => {
    const width = Object.fromEntries(options.filter(Array.isArray)).width;
    const cdn = typeof image.src === 'string' && image.src.startsWith('https://cdn.shopify.com/');
    return cdn && width ? `${image.src}${image.src.includes('?') ? '&' : '?'}width=${width}` : image.src;
  });
  engine.registerFilter('image_tag', (url, ...attributes) => {
    const options = Object.fromEntries(attributes);
    const id = options.id ? ` id="${escapeAttribute(options.id)}"` : '';
    return `<img${id} src="${escapeAttribute(url)}" alt="${escapeAttribute(options.alt ?? '')}" class="${escapeAttribute(options.class ?? '')}" loading="${options.loading ?? 'lazy'}">`;
  });
  engine.registerFilter('placeholder_svg_tag', () => '');
  // Shopify prints `%Z` as the zone's abbreviation, such as PST; liquidjs prints its full name.
  const date = engine.filters.date;
  engine.registerFilter('date', function (value, format, ...rest) {
    const zone = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date()).find((part) => part.type === 'timeZoneName').value;
    return date.call(this, value, typeof format === 'string' ? format.replaceAll('%Z', zone) : format, ...rest);
  });
  // A plain card titled with the method's name, where Shopify draws the payment method's mark.
  engine.registerFilter('payment_type_svg_tag', (type, ...attributes) => {
    const name = paymentNames[type] ?? type;
    const options = Object.fromEntries(attributes);
    return `<svg class="${escapeAttribute(options.class ?? '')}" viewBox="0 0 38 24" role="img" aria-labelledby="pi-${type}"><title id="pi-${type}">${escapeAttribute(name)}</title><rect width="37" height="23" x="0.5" y="0.5" rx="3" fill="#fff" stroke="#d4d4d8"/></svg>`;
  });
  // Shopify draws the installments line and the express checkout button itself; these are plain stand-ins. The button
  // is Shopify's plain Buy it now, the one the theme styles. Wallet buttons such as Shop Pay keep Shopify's own look.
  engine.registerFilter('payment_terms', () => '<shopify-payment-terms>Or 4 interest-free payments with Shop Pay</shopify-payment-terms>');
  engine.registerFilter(
    'payment_button',
    () => '<div class="shopify-payment-button"><button type="button" class="shopify-payment-button__button shopify-payment-button__button--unbranded">Buy it now</button></div>',
  );
  engine.registerFilter('video_tag', (media, ...attributes) => {
    const options = Object.fromEntries(attributes);
    const sources = (media.sources ?? []).map((source) => `<source src="${escapeAttribute(source.url)}" type="${escapeAttribute(source.mime_type)}">`).join('');
    return `<video${options.controls ? ' controls' : ''} playsinline preload="${options.preload ?? 'metadata'}" poster="${escapeAttribute(media.preview_image?.src ?? '')}">${sources}</video>`;
  });
  engine.registerFilter('external_video_tag', (media, ...attributes) => {
    const options = Object.fromEntries(attributes);
    return `<iframe class="${escapeAttribute(options.class ?? '')}" src="https://www.youtube.com/embed/${escapeAttribute(media.external_id ?? '')}" title="${escapeAttribute(media.alt ?? '')}" loading="lazy" allowfullscreen></iframe>`;
  });
  // Shopify's model viewer draws the poster until the model loads. Stories don't load the viewer, so its poster shows in
  // the poster slot instead.
  engine.registerFilter('model_viewer_tag', (media, ...attributes) => {
    const options = { alt: media.alt, ...Object.fromEntries(attributes) };
    delete options.image_size;
    const extra = Object.entries(options).map(([name, value]) => ` ${name}="${escapeAttribute(value ?? '')}"`).join('');
    const source = media.sources?.find((candidate) => candidate.format === 'glb')?.url ?? '';
    const poster = media.preview_image?.src ?? '';
    return `<model-viewer src="${escapeAttribute(source)}" camera-controls poster="${escapeAttribute(poster)}"${extra}><img slot="poster" src="${escapeAttribute(poster)}" alt=""></model-viewer>`;
  });
  // As on Shopify, a whole number divided by a whole number rounds down. Liquid here reads 100.0 as 100, so only a
  // divisor the template writes as a whole number, such as 200, counts as one.
  engine.registerFilter('divided_by', function (dividend, divisor) {
    const quotient = Number(dividend) / Number(divisor);
    const whole = /^-?\d+$/.test(this.token.args[0]?.getText?.() ?? '') && Number.isInteger(Number(dividend));
    return whole ? Math.floor(quotient) : quotient;
  });
  engine.registerFilter('money', money);
  engine.registerFilter('money_without_currency', (amount) => (amount / 100).toFixed(2));
  engine.registerFilter('money_with_currency', (amount) => `${money(amount)} USD`);
  engine.registerFilter('money_without_trailing_zeros', (amount) => money(amount).replace(/\.00$/, ''));
  // As on Shopify: the price per reference amount, which leaves out a reference value of 1, so $1.00/ft or $2.50/100g.
  engine.registerFilter('unit_price_with_measurement', (amount, { reference_value: value, reference_unit: unit }) => `${money(amount)}/${value === 1 ? '' : value}${unit}`);
  // With a strftime format, such as '%b %Y', the date reads that way; otherwise as Shopify's long date.
  engine.registerFilter('time_tag', (value, format) => {
    const date = new Date(value);
    const part = (options) => new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(date);
    const tokens = { '%b': () => part({ month: 'short' }), '%B': () => part({ month: 'long' }), '%d': () => part({ day: '2-digit' }), '%e': () => part({ day: 'numeric' }), '%Y': () => part({ year: 'numeric' }) };
    const label =
      typeof format === 'string' ? format.replace(/%[bBdeY]/g, (token) => tokens[token]()) : part({ year: 'numeric', month: 'long', day: 'numeric' });
    return `<time datetime="${escapeAttribute(value)}">${escapeAttribute(label)}</time>`;
  });
  // A gift card code in groups of four, as Shopify prints it: GZ7K 4MPX 9QTR WH2D.
  engine.registerFilter('format_code', (code) => String(code).match(/.{1,4}/g)?.join(' ') ?? '');
  // As Shopify's, with no dash at either end: Fence With Fun (FWF) is fence-with-fun-fwf.
  engine.registerFilter('handle', (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  engine.registerFilter('url_for_vendor', (vendor) => `/collections/vendors?q=${encodeURIComponent(vendor)}`);
  engine.registerFilter('pluralize', (count, singular, plural) => (count === 1 ? singular : plural));
  // Shopify prints nil as null.
  engine.registerFilter('json', (value) => JSON.stringify(value ?? null));
  // Shopify writes a weight in grams in the store's unit; the stand-in's store weighs in grams.
  engine.registerFilter('weight_with_unit', (grams) => `${grams} g`);
  // A rich text field renders as HTML; fixtures give that HTML as the field's value.
  engine.registerFilter('metafield_tag', (field) => field?.value ?? '');
  engine.registerFilter('item_count_for_variant', () => 1);
  engine.registerFilter('standard_event_data', () => '{}');
  // Shopify's color filters, on the hex colors color settings print: the WCAG contrast ratio of two colors, to one
  // decimal, and a color with its HSL lightness lowered by a number of percentage points.
  engine.registerFilter('color_contrast', (color, other) => {
    const [lighter, darker] = [luminance(color), luminance(other)].sort((a, b) => b - a);
    return Math.round(((lighter + 0.05) / (darker + 0.05)) * 10) / 10;
  });
  engine.registerFilter('color_darken', (color, points) => darken(color, Number(points)));
}

/**
 * The `settings` object a store would pass: each schema default, overridden by the saved theme settings.
 *
 * @param {object} options
 * @param {object[]} options.schema The parsed `config/settings_schema.json`.
 * @param {object} options.data The parsed `config/settings_data.json`.
 */
export function themeSettings({ schema, data }) {
  const defaults = Object.fromEntries(
    schema.flatMap((group) =>
      (group.settings || []).filter((setting) => setting.id && setting.default !== undefined).map((setting) => [setting.id, setting.default]),
    ),
  );
  const current = typeof data.current === 'string' ? data.presets[data.current] : data.current;
  return { ...defaults, ...current };
}

const rgb = (hex) => {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return `${(value >> 16) & 255},${(value >> 8) & 255},${value & 255}`;
};

/** A hex color's red, green and blue, from 0 to 1. */
const channels = (hex) => rgb(String(hex)).split(',').map((channel) => Number(channel) / 255);

/** A hex color's WCAG relative luminance. */
const luminance = (hex) => {
  const [red, green, blue] = channels(hex).map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** A hex color with its HSL lightness lowered by `points` percentage points, as Shopify's `color_darken`. */
const darken = (hex, points) => {
  const [red, green, blue] = channels(hex);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  const sector = delta === 0 ? 0 : max === red ? (green - blue) / delta : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  const hue = (sector * 60 + 360) % 360;
  const darker = Math.max(0, lightness - points / 100);
  const chroma = saturation * Math.min(darker, 1 - darker);
  const channel = (offset) => {
    const k = (offset + hue / 30) % 12;
    return Math.round(255 * (darker - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[0, 8, 4].map((offset) => channel(offset).toString(16).padStart(2, '0')).join('')}`;
};

/**
 * The color scheme variables `layout/theme.liquid` writes for each scheme in the theme settings, with the first scheme
 * on `:root` as well.
 *
 * @param {Record<string, { settings: Record<string, string> }>} schemes The `color_schemes` theme setting.
 */
export function colorSchemeCss(schemes) {
  return Object.entries(schemes)
    .map(([id, { settings }], index) => {
      const selector = `${index === 0 ? ':root, ' : ''}.color-${id}`;
      return `${selector} {
  --color-background: ${rgb(settings.background)};
  --gradient-background: ${settings.background_gradient || settings.background};
  --color-foreground: ${rgb(settings.text)};
  --color-shadow: ${rgb(settings.shadow)};
  --color-button: ${rgb(settings.button)};
  --color-button-text: ${rgb(settings.button_label)};
  --color-secondary-button: ${rgb(settings.background)};
  --color-secondary-button-text: ${rgb(settings.secondary_button_label)};
  --color-link: ${rgb(settings.secondary_button_label)};
  --color-badge-foreground: ${rgb(settings.text)};
  --color-badge-background: ${rgb(settings.background)};
  --color-badge-border: ${rgb(settings.text)};
}`;
    })
    .join('\n');
}
