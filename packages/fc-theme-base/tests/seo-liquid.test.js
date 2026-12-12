import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Liquid } from 'liquidjs';
import { describe, expect, it } from 'vitest';
import { packCollections } from '../content/collections.mjs';
import { registerShopifyLiquid } from './helpers/shopify-liquid.mjs';

const themeRoot = resolve(import.meta.dirname, '..');
const engine = new Liquid({ root: [resolve(themeRoot, 'snippets')], extname: '.liquid' });
registerShopifyLiquid(engine, {
  readAsset: (name) => readFileSync(resolve(themeRoot, 'assets', name), 'utf8'),
  locale: JSON.parse(readFileSync(resolve(themeRoot, 'locales/en.default.json'), 'utf8')),
});

const origin = 'https://fencing.club';
const globals = {
  settings: { structured_data_enabled: true },
  request: { page_type: 'index', origin, locale: { iso_code: 'en' } },
  canonical_url: `${origin}/`,
  page_title: 'Fencing Club',
  shop: { name: 'Fencing Club', url: origin, address: {}, metafields: {} },
  pages: {},
  routes: { root_url: '/' },
  cart: { currency: { iso_code: 'USD' } },
};

/** Renders a snippet and returns every JSON-LD node it writes, failing on invalid JSON. */
function jsonLdNodes(name, variables = {}, extraGlobals = {}) {
  const html = engine.renderFileSync(name, variables, { globals: { ...globals, ...extraGlobals } });
  const documentFragment = new DOMParser().parseFromString(html, 'text/html');
  const scripts = [...documentFragment.querySelectorAll('script[type="application/ld+json"]')];
  return { documentFragment, nodes: scripts.flatMap((script) => JSON.parse(script.textContent)['@graph'] ?? JSON.parse(script.textContent)) };
}

const homepageTypes = (extraGlobals) => jsonLdNodes('structured-data', {}, extraGlobals).nodes.map((node) => [node['@type']].flat().join('+'));
const nodeOfType = (nodes, type) => nodes.find((node) => [node['@type']].flat().includes(type));

/** Renders a snippet that outputs text and returns it trimmed. */
const renderText = (name, extraGlobals = {}, variables = {}) =>
  engine.renderFileSync(name, variables, { globals: { ...globals, ...extraGlobals } }).trim();

describe('homepage structured data', () => {
  it('lists every social profile the theme settings link', () => {
    const settings = {
      ...globals.settings,
      social_facebook_link: 'https://www.facebook.com/fencingclubstore',
      social_instagram_link: 'https://www.instagram.com/fencingclub.shop',
      social_youtube_link: 'https://www.youtube.com/@fencingclub',
      social_tiktok_link: '',
    };
    const store = nodeOfType(jsonLdNodes('structured-data', {}, { settings }).nodes, 'OnlineStore');
    expect(store.sameAs).toEqual([settings.social_facebook_link, settings.social_instagram_link, settings.social_youtube_link]);
  });

  const refundPage = { 'refund-policy': { url: '/pages/refund-policy' } };
  const shippingPage = { 'shipping-policy': { url: '/pages/shipping-policy' } };

  it.each([
    ['no policy pages', {}, []],
    ['a return policy only', refundPage, ['MerchantReturnPolicy']],
    ['a shipping policy only', shippingPage, ['ShippingService']],
    ['both policies', { ...refundPage, ...shippingPage }, ['MerchantReturnPolicy', 'ShippingService']],
  ])('stays valid with %s', (_name, pages, policyTypes) => {
    expect(homepageTypes({ pages })).toEqual(['WebSite', 'OnlineStore+Store', ...policyTypes, 'WebPage']);
  });

  it("links the theme's own policy pages before Shopify's legal policies", () => {
    const shop = { ...globals.shop, refund_policy: { url: '/policies/refund-policy' }, shipping_policy: { url: '/policies/shipping-policy' } };
    const { nodes } = jsonLdNodes('structured-data', {}, { shop, pages: { ...refundPage, ...shippingPage } });
    expect(nodes.find((node) => node['@type'] === 'MerchantReturnPolicy').merchantReturnLink).toBe(`${origin}/pages/refund-policy`);
    expect(nodes.find((node) => node['@type'] === 'ShippingService').url).toBe(`${origin}/pages/shipping-policy`);

    const legalOnly = jsonLdNodes('structured-data', {}, { shop }).nodes;
    expect(legalOnly.find((node) => node['@type'] === 'MerchantReturnPolicy').merchantReturnLink).toBe(`${origin}/policies/refund-policy`);
  });

  it("times the shipping service by the theme's Shipping settings, which the ships row reads too", () => {
    const settings = { ...globals.settings, shipping_cutoff_hour: 9, shipping_transit_min: 5, shipping_transit_max: 8, shipping_partner_max: 2 };
    const { nodes } = jsonLdNodes('structured-data', {}, { settings, pages: shippingPage });
    const service = nodeOfType(nodes, 'ShippingService');
    expect(service.handlingTime.cutoffTime).toMatch(/^09:00:00[+-]\d{2}:\d{2}$/);
    expect(service.handlingTime.duration).toMatchObject({ minValue: 0, maxValue: 2 });
    expect(service.shippingConditions.transitTime.duration).toMatchObject({ minValue: 5, maxValue: 8 });
  });
});

describe('breadcrumb structured data', () => {
  // The store's main menu and collections, from the content pack.
  const content = (name) => JSON.parse(readFileSync(resolve(themeRoot, 'content', name), 'utf8'));
  const toLinks = (items) => items.map((item) => ({ title: item.title, url: item.url, links: toLinks(item.items ?? []) }));
  const mainMenu = content('navigation-source.json').menus.find((menu) => menu.handle === 'main-menu');
  const linklists = { 'main-menu': { links: toLinks(mainMenu.items) } };
  const packed = packCollections(content('collections-source.json').collections.nodes, content('collection-changes.json'));
  const storeProduct = (handle, title) => ({
    title,
    collections: packed.filter((collection) => collection.productHandles.includes(handle)).map((collection) => ({ handle: collection.handle })),
  });
  const trail = (variables, extraGlobals = {}) => {
    const { documentFragment, nodes } = jsonLdNodes('collection-category-tree', { style: 'breadcrumbs', ...variables }, { linklists, ...extraGlobals });
    // The … menu repeats the middle levels, so the full trail leaves it out.
    const visible = [...documentFragment.querySelectorAll('nav a, nav [aria-current]')]
      .filter((item) => !item.closest('.ui-breadcrumbs__menu'))
      .map((item) => item.textContent.trim());
    return { visible, breadcrumbs: nodes[0] };
  };

  it('lists the same trail as the visible breadcrumbs, naming a heading that repeats the level above once', () => {
    // The Masks column heading under Masks links to Masks again.
    const { visible, breadcrumbs } = trail(
      { product: storeProduct('novus-epee-fencing-mask-350n', 'Novus Epee Mask 350N') },
      { canonical_url: `${origin}/products/novus-epee-fencing-mask-350n?variant=1` },
    );
    expect(visible).toEqual(['Home', 'Masks', 'Epee', 'Novus Epee Mask 350N']);
    expect(breadcrumbs.itemListElement.map((item) => item.name)).toEqual(visible);
    expect(breadcrumbs.itemListElement.map((item) => item.position)).toEqual([1, 2, 3, 4]);
    expect(breadcrumbs.itemListElement.map((item) => item.item)).toEqual([
      `${origin}/`,
      `${origin}/collections/masks`,
      `${origin}/collections/epee-masks`,
      `${origin}/products/novus-epee-fencing-mask-350n`,
    ]);
  });

  it('gives a collection under a repeated heading the same levels as its products', () => {
    const { visible, breadcrumbs } = trail({ collection: { handle: 'foil-masks', title: 'Foil Masks' } }, { canonical_url: `${origin}/collections/foil-masks` });
    expect(visible).toEqual(['Home', 'Masks', 'Foil']);
    expect(breadcrumbs.itemListElement.map((item) => item.item)).toEqual([`${origin}/`, `${origin}/collections/masks`, `${origin}/collections/foil-masks`]);
  });

  it('names every level above a collection three levels down', () => {
    expect(trail({ collection: { handle: 'mens-uniforms', title: 'Mens Uniforms' } }).visible).toEqual(['Home', 'Clothing', 'Uniforms', 'Men']);
  });

  it('puts a product under the deepest menu collection holding it', () => {
    // The jacket is also in Clothing, one level up, and the kids jacket in Club Gear's Kids, two levels down.
    expect(trail({ product: storeProduct('novus-mens-fencing-jacket-350n', 'Novus Mens Jacket 350N') }).visible).toEqual(['Home', 'Clothing', 'Uniforms', 'Men', 'Novus Mens Jacket 350N']);
    expect(trail({ product: storeProduct('novus-kids-fencing-jacket-350n', 'Novus Kids Jacket 350N') }).visible).toEqual(['Home', 'Clothing', 'Uniforms', 'Kids', 'Novus Kids Jacket 350N']);
  });

  it('takes the first place in the menu when two are as deep', () => {
    // The underarm protector is in every uniform collection.
    expect(trail({ product: storeProduct('novus-fencing-underarm-protector-350n', 'Novus Underarm Protector 350N') }).visible).toEqual([
      'Home',
      'Clothing',
      'Uniforms',
      'Men',
      'Novus Underarm Protector 350N',
    ]);
  });

  it('matches menu links to collections by handle, whatever else their address carries', () => {
    const localized = (links) => links.map((link) => ({ ...link, url: `${origin}/fr${link.url}?sort_by=best-selling`, links: localized(link.links) }));
    const { visible } = trail({ collection: { handle: 'foil-masks', title: 'Foil Masks' } }, { linklists: { 'main-menu': { links: localized(linklists['main-menu'].links) } } });
    expect(visible).toEqual(['Home', 'Masks', 'Foil']);
  });

  it('gives a page outside the menu Home and its title', () => {
    expect(trail({ collection: { handle: 'sale', title: 'Sale' } }).visible).toEqual(['Home', 'Sale']);
  });

  it('counts a grandparent and a parent in order', () => {
    const { nodes } = jsonLdNodes(
      'ui-breadcrumbs',
      { root_label: 'Home', root_url: '/', grandparent_label: 'The Journal', grandparent_url: '/blogs/journal', parent_label: 'Gear', parent_url: '/blogs/journal/tagged/gear', current_label: 'Fencing glove rules' },
      { canonical_url: `${origin}/blogs/journal/fencing-glove-rules` },
    );
    expect(nodes[0].itemListElement.map((item) => [item.position, item.name, item.item])).toEqual([
      [1, 'Home', `${origin}/`],
      [2, 'The Journal', `${origin}/blogs/journal`],
      [3, 'Gear', `${origin}/blogs/journal/tagged/gear`],
      [4, 'Fencing glove rules', `${origin}/blogs/journal/fencing-glove-rules`],
    ]);
  });

  it('writes nothing when structured data is off', () => {
    const { nodes } = jsonLdNodes('ui-breadcrumbs', { root_label: 'Home', root_url: '/', current_label: 'FAQ' }, { settings: {} });
    expect(nodes).toEqual([]);
  });
});

describe('product structured data', () => {
  const variant = (id, options, stock = {}) => ({
    id,
    title: options.join(' / '),
    options,
    price: 7595,
    available: true,
    barcode: '',
    inventory_management: 'shopify',
    inventory_policy: 'deny',
    inventory_quantity: 5,
    ...stock,
  });
  const variants = [variant(1, ['S']), variant(2, ['M'])];
  const product = (overrides = {}) => ({
    id: 7,
    title: 'Novus Epee Mask 350N',
    description: '<p>An entry-level 350N mask.</p>',
    vendor: 'Fencing Club',
    options: ['Size'],
    variants,
    selected_or_first_available_variant: variants[0],
    images: [],
    metafields: {},
    ...overrides,
  });
  const productNodes = (overrides, extraGlobals = {}) =>
    jsonLdNodes(
      'structured-data',
      {},
      { request: { ...globals.request, page_type: 'product' }, canonical_url: `${origin}/products/novus-epee-mask`, product: product(overrides), ...extraGlobals },
    ).nodes;
  const group = (overrides, extraGlobals) => nodeOfType(productNodes(overrides, extraGlobals), 'ProductGroup');

  it('gives the product the @id the page points to, with or without variants', () => {
    const productId = `${origin}/products/novus-epee-mask#product`;
    const nodes = productNodes({});
    expect(nodeOfType(nodes, 'ItemPage').mainEntity).toEqual({ '@id': productId });
    expect(nodeOfType(nodes, 'ProductGroup')['@id']).toBe(productId);
    expect(nodeOfType(productNodes({ variants: [variants[0]] }), 'Product')['@id']).toBe(productId);
  });

  it('describes the product in plain text, with its paragraphs apart, on the group only', () => {
    const description = '<p>Stretch fabric lets you lunge.</p>\n<p>It&#39;s light &amp; washable.<br>Pair it with knickers.</p><ul><li>Back zip</li><li>350N</li></ul>';
    const described = group({ description });
    expect(described.description).toBe("Stretch fabric lets you lunge. It's light & washable. Pair it with knickers. Back zip 350N");
    expect(described.hasVariant.map((item) => item.description)).toEqual([undefined, undefined]);
  });

  it("lists the product's photos, up to ten", () => {
    const images = Array.from({ length: 12 }, (_, index) => ({ src: `//fencing.club/cdn/shop/files/photo-${index}.jpg`, width: 1000, height: 1000 }));
    expect(group({ images }).image).toEqual(images.slice(0, 10).map((image) => `https:${image.src}`));
  });

  it('rates the product from its reviews metafields once it has reviews', () => {
    const reviews = (count) => ({ reviews: { rating: { value: { rating: '4.29', scale_min: '1.0', scale_max: '5.0' } }, rating_count: { value: count } } });
    expect(group({ metafields: reviews(7) }).aggregateRating).toEqual({ '@type': 'AggregateRating', ratingValue: 4.29, bestRating: 5, worstRating: 1, ratingCount: 7 });
    expect(nodeOfType(productNodes({ variants: [variants[0]], metafields: reviews(7) }), 'Product').aggregateRating.ratingCount).toBe(7);
    expect(group({ metafields: reviews(0) }).aggregateRating).toBeUndefined();
    expect(group({}).aggregateRating).toBeUndefined();
  });

  it('maps options to properties by name, with hand in additionalProperty whatever the metafield says', () => {
    // The metafield lists properties by position, so it no longer lines up once the options move.
    const metafields = { structured_data: { schema_option_properties: { value: ['size', 'additionalProperty'] } } };
    const jacket = group({ options: ['Hand Orientation', 'Size'], variants: [variant(1, ['Right', '44']), variant(2, ['Left', '46'])], metafields });
    expect(jacket.variesBy).toEqual(['https://schema.org/size']);
    expect(jacket.hasVariant.map((item) => [item.size, item.additionalProperty.map((property) => [property.name, property.value])])).toEqual([
      ['44', [['Hand Orientation', 'Right']]],
      ['46', [['Hand Orientation', 'Left']]],
    ]);
  });

  it("takes a property from the metafield only for an option whose name names none, and gives each property one option", () => {
    const metafields = { structured_data: { schema_option_properties: { value: ['additionalProperty', 'pattern', 'size'] } } };
    const blade = group({ options: ['Colour', 'Blade', 'Grip size'], variants: [variant(1, ['Red', 'Maraging', '5']), variant(2, ['Blue', 'Carbon', '4'])], metafields });
    expect(blade.variesBy).toEqual(['https://schema.org/color', 'https://schema.org/pattern', 'https://schema.org/size']);
    expect(blade.hasVariant[0]).toMatchObject({ color: 'Red', pattern: 'Maraging', size: '5' });

    const twoSizes = group({ options: ['Size', 'Blade size'], variants: [variant(1, ['M', '5']), variant(2, ['L', '5'])] });
    expect(twoSizes.variesBy).toEqual(['https://schema.org/size']);
    expect(twoSizes.hasVariant[0]).toMatchObject({ size: 'M', additionalProperty: [{ name: 'Blade size', value: '5' }] });
  });

  it('puts a variant on pre-order when Shopify tracks its stock, it has none and it keeps selling', () => {
    const stock = [
      variant(1, ['S']),
      variant(2, ['M'], { inventory_policy: 'continue', inventory_quantity: 0 }),
      variant(3, ['L'], { inventory_management: null, inventory_policy: 'continue', inventory_quantity: 0 }),
      variant(4, ['XL'], { available: false, inventory_quantity: 0 }),
    ];
    expect(group({ variants: stock }).hasVariant.map((item) => item.offers.availability)).toEqual([
      'https://schema.org/InStock',
      'https://schema.org/PreOrder',
      'https://schema.org/InStock',
      'https://schema.org/OutOfStock',
    ]);
  });

  it("has the store sell every offer, under the store's return policy and shipping service when it has them", () => {
    const pages = { 'refund-policy': { url: '/pages/refund-policy' }, 'shipping-policy': { url: '/pages/shipping-policy' } };
    const nodes = productNodes({}, { pages });
    expect(nodeOfType(nodes, 'OnlineStore')['@id']).toBe(`${origin}/#organization`);
    expect(nodeOfType(nodes, 'ProductGroup').hasVariant[0].offers).toMatchObject({
      seller: { '@id': `${origin}/#organization` },
      hasMerchantReturnPolicy: { '@id': `${origin}/#return-policy` },
      shippingDetails: { '@type': 'OfferShippingDetails', hasShippingService: { '@id': `${origin}/#shipping-standard-us` } },
    });

    const offer = group({}).hasVariant[0].offers;
    expect(offer.seller).toEqual({ '@id': `${origin}/#organization` });
    expect(offer.hasMerchantReturnPolicy).toBeUndefined();
    expect(offer.shippingDetails).toBeUndefined();
  });
});

describe('article structured data', () => {
  const article = (author) => ({
    title: 'How to Structure a 90-Minute Fencing Practice',
    author,
    published_at: '2026-08-31T20:07:08-07:00',
    updated_at: '2026-08-31T20:07:10-07:00',
    content: '<p>Warm up, then footwork.</p>',
  });
  const articleGlobals = (author) => ({
    request: { ...globals.request, page_type: 'article' },
    canonical_url: `${origin}/blogs/journal/practice`,
    article: article(author),
    blog: { title: 'The Journal', url: '/blogs/journal' },
  });

  it('credits the store when the shop account wrote it, and a person otherwise', () => {
    const byStore = nodeOfType(jsonLdNodes('structured-data', {}, articleGlobals('Fencing Club')).nodes, 'BlogPosting');
    expect(byStore.author).toEqual({ '@id': `${origin}/#organization` });
    expect(byStore.articleBody).toBeUndefined();
    const byPerson = nodeOfType(jsonLdNodes('structured-data', {}, articleGlobals('Sam Lee')).nodes, 'BlogPosting');
    expect(byPerson.author).toEqual({ '@type': 'Person', name: 'Sam Lee' });
  });
});

describe('collection list structured data', () => {
  it('lists the collections the page shows', () => {
    const collections = [{ title: 'Masks', url: '/collections/masks' }, { title: 'Blades', url: '/collections/blades' }];
    const { nodes } = jsonLdNodes(
      'structured-data',
      { collection_item_list_enabled: true, collection_item_list: collections, collection_item_count: 30, collection_position_offset: 28 },
      { request: { ...globals.request, page_type: 'list-collections' }, canonical_url: `${origin}/collections?page=2`, page_title: 'Collections' },
    );
    expect(nodeOfType(nodes, 'CollectionPage').mainEntity).toEqual({ '@id': `${origin}/collections?page=2#item-list` });
    expect(nodeOfType(nodes, 'ItemList').itemListElement.map((item) => [item.position, item.name, item.url])).toEqual([
      [29, 'Masks', `${origin}/collections/masks`],
      [30, 'Blades', `${origin}/collections/blades`],
    ]);
  });
});

describe('meta description', () => {
  const collectionGlobals = (vendors) => ({
    request: { ...globals.request, page_type: 'collection' },
    collection: { title: 'Epee Masks', products_count: 12, all_vendors: vendors },
  });

  it.each([
    [[], 'Epee Masks at Fencing Club. Browse 12 products.'],
    [['Leon Paul'], 'Epee Masks at Fencing Club. Browse 12 products from Leon Paul.'],
    [['Leon Paul', 'PBT'], 'Epee Masks at Fencing Club. Browse 12 products from Leon Paul and PBT.'],
    [['Absolute', 'Leon Paul', 'PBT'], 'Epee Masks at Fencing Club. Browse 12 products from Absolute, Leon Paul, and PBT.'],
    [['Absolute', 'Allstar', 'Leon Paul', 'PBT'], 'Epee Masks at Fencing Club. Browse 12 products from Absolute, Allstar, Leon Paul, and more.'],
  ])('describes a collection without one from its brands %j', (vendors, description) => {
    expect(renderText('meta-description', collectionGlobals(vendors))).toBe(description);
  });

  it('describes a blog without one from its latest article', () => {
    const blog = { title: 'The Journal', articles_count: 3, articles: [{ title: 'How to Wash Fencing Whites' }] };
    expect(renderText('meta-description', { request: { ...globals.request, page_type: 'blog' }, blog })).toBe(
      'The Journal from Fencing Club. Latest article: How to Wash Fencing Whites.',
    );
  });

  // Decoding once gives the text back, so the description is ready for an attribute without double escaping.
  const decodeOnce = (html) => {
    const decoder = document.createElement('textarea');
    decoder.innerHTML = html;
    return decoder.value;
  };

  it("keeps the page's own description, escaped once", () => {
    const extra = { ...collectionGlobals(['PBT']), page_description: '<p>Masks &amp; bibs for "épée"</p><p>It&#39;s all here.</p>' };
    expect(decodeOnce(renderText('meta-description', extra))).toBe('Masks & bibs for "épée" It\'s all here.');
  });

  const productGlobals = (product, extra = {}) => ({
    request: { ...globals.request, page_type: 'product' },
    product: { metafields: {}, ...product },
    // Shopify's own description runs the paragraphs together and cuts mid-word.
    page_description: 'The Novus jacket moves with you.It&#39;s light enough to wear through a full evening of club bouts, and it washes at ho',
    ...extra,
  });

  it("describes a product without an SEO description from its own text, cut at a whole word and escaped once", () => {
    const description =
      '<p>The Novus jacket moves with you. Four-way stretch fabric lets you lunge and parry without pulling at your shoulders.</p>\n<p>It&#39;s light enough to wear through a full evening of club bouts.</p>';
    const meta = renderText('meta-description', productGlobals({ description }));
    expect(decodeOnce(meta)).toBe(
      "The Novus jacket moves with you. Four-way stretch fabric lets you lunge and parry without pulling at your shoulders. It's light enough to wear through a full…",
    );
    expect(meta).not.toContain('&amp;#39;');
  });

  it("keeps a product's SEO description as written", () => {
    const seo = 'A light 350N jacket for club fencing.';
    const extra = productGlobals({ description: '<p>Long text.</p>', metafields: { global: { description_tag: { value: seo } } } }, { page_description: seo });
    expect(renderText('meta-description', extra)).toBe(seo);
  });
});

describe('plain text', () => {
  const plain = (html, limit) => renderText('plain-text', {}, { html, limit });

  it('puts a space where blocks and lines end, decodes entities and collapses whitespace', () => {
    const html = '<h3>Fit</h3><p>Runs&nbsp;small.<br/>Size up &amp; check the chart.</p>\n\n<ul>\n  <li>Back <strong>zip</strong></li>\n  <li>&quot;350N&quot;</li>\n</ul>';
    expect(plain(html)).toBe('Fit Runs small. Size up & check the chart. Back zip "350N"');
  });

  it.each([
    [100, 'One two three. Four five six seven.'],
    [20, 'One two three. Four…'],
    [18, 'One two three.'],
    [16, 'One two three.'],
  ])('cuts at a whole word within %i characters, with an ellipsis unless a sentence ends', (limit, text) => {
    expect(plain('<p>One two three. Four five six seven.</p>', limit)).toBe(text);
  });

  it('leaves no comma at the cut', () => {
    expect(plain('<p>Red, blue, green</p>', 11)).toBe('Red, blue…');
  });
});

describe('page title', () => {
  const product = { title: 'Novus Mens Jacket 350N', vendor: 'Fencing Club', type: 'Jackets', metafields: {} };
  const productTitle = (overrides, extra = {}) =>
    renderText('meta-title', { request: { ...globals.request, page_type: 'product' }, page_title: product.title, product: { ...product, ...overrides }, ...extra });

  it.each([
    [{}, 'Novus Mens Jacket 350N | Fencing Club Jackets | Fencing Club'],
    [{ vendor: '' }, 'Novus Mens Jacket 350N | Jackets | Fencing Club'],
    [{ vendor: '', type: '' }, 'Novus Mens Jacket 350N | Fencing Club'],
    [{ title: 'Foil & Epee Bag', type: 'Bags' }, 'Foil &amp; Epee Bag | Fencing Club Bags | Fencing Club'],
    // The store's import filled the SEO title in with the name.
    [{ metafields: { global: { title_tag: { value: 'Novus Mens Jacket 350N' } } } }, 'Novus Mens Jacket 350N | Fencing Club Jackets | Fencing Club'],
  ])('names a product without its own SEO title, its brand and type, and the shop: %j', (overrides, title) => {
    expect(productTitle(overrides)).toBe(title);
  });

  it("keeps a product's own SEO title as written", () => {
    const seo = 'Novus 350N Jacket for Club Fencers';
    expect(productTitle({ metafields: { global: { title_tag: { value: seo } } } }, { page_title: seo })).toBe(seo);
  });

  it('gives other pages their tags, page number and the shop name', () => {
    const collection = { request: { ...globals.request, page_type: 'collection' }, page_title: 'Masks', current_tags: ['Epee'], current_page: 2 };
    expect(renderText('meta-title', collection)).toBe('Masks &ndash; tagged &quot;Epee&quot; &ndash; Page 2 &ndash; Fencing Club');
    expect(renderText('meta-title', { page_title: 'Fencing Club', current_page: 1 })).toBe('Fencing Club');
  });
});

describe('social meta tags', () => {
  it.each(['https://x.com/fencingclub', 'https://twitter.com/fencingclub/', 'https://x.com/fencingclub?lang=en'])(
    'reads the X handle from %s',
    (link) => {
      const html = renderText('meta-tags', { settings: { social_twitter_link: link } });
      expect(new DOMParser().parseFromString(html, 'text/html').querySelector('meta[name="twitter:site"]').content).toBe('@fencingclub');
    },
  );

  const productTags = (product, extra = {}) => {
    const html = renderText('meta-tags', { request: { ...globals.request, page_type: 'product' }, product, ...extra });
    const documentFragment = new DOMParser().parseFromString(html, 'text/html');
    return (property) => documentFragment.querySelector(`meta[property="${property}"]`)?.content;
  };

  it.each([
    [5, '0.05'],
    [7595, '75.95'],
    [123456, '1234.56'],
  ])('gives the price of %i cents as a plain decimal', (price, amount) => {
    expect(productTags({ selected_or_first_available_variant: { price } })('og:price:amount')).toBe(amount);
  });

  it("shows a variant link's photo, 1200px wide", () => {
    const front = { src: '//fencing.club/cdn/shop/files/front.jpg', width: 800, height: 800, alt: '' };
    const left = { src: '//fencing.club/cdn/shop/files/left.jpg', width: 2400, height: 1600, alt: 'Left-handed jacket' };
    const meta = productTags({ selected_variant: { featured_image: left, price: 7595 }, selected_or_first_available_variant: { price: 7595 } }, { page_image: front });
    expect(['og:image', 'og:image:width', 'og:image:height', 'og:image:alt'].map(meta)).toEqual(['https://fencing.club/cdn/shop/files/left.jpg', '1200', '800', 'Left-handed jacket']);

    // A smaller photo keeps its own size, and one without alt text is named for the page.
    const product = productTags({ selected_or_first_available_variant: { price: 7595 } }, { page_image: front, page_title: 'Novus Mens Jacket 350N' });
    expect(['og:image:width', 'og:image:height', 'og:image:alt'].map(product)).toEqual(['800', '800', 'Novus Mens Jacket 350N']);
  });
});

describe('product gallery', () => {
  const media = [1, 2, 3, 4].map((id) => ({ id, media_type: 'image', alt: `Photo ${id}`, preview_image: { src: `//fencing.club/cdn/shop/files/${id}.jpg` } }));
  const tiles = (product) => {
    const html = renderText('product-gallery', {}, { product: { title: 'Single Weapon Bag', media, metafields: {}, ...product }, variant: {}, viewer_id: 'viewer' });
    return [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('[data-media-id]')].map((tile) => [
      tile.dataset.mediaId,
      tile.querySelector('[data-photo-open]').dataset.photoOpen,
      tile.querySelector('img').getAttribute('loading'),
    ]);
  };

  it("opens a variant link on the variant's photo, loading it first and keeping its place in the viewer", () => {
    expect(tiles({ selected_variant: { featured_media: media[2] } })).toEqual([
      ['3', '2', 'eager'],
      ['1', '0', 'lazy'],
      ['2', '1', 'lazy'],
      ['4', '3', 'lazy'],
    ]);
    expect(tiles({}).map(([id]) => id)).toEqual(['1', '2', '3', '4']);
  });
});

describe('brand links', () => {
  const brandUrl = (collections) => renderText('brand-url', { collections }, { vendor: 'Leon Paul' });

  it("goes to the brand's collection when it has products", () => {
    expect(brandUrl({ 'leon-paul': { url: '/collections/leon-paul', products_count: 12 } })).toBe('/collections/leon-paul');
  });

  it("falls back to Shopify's vendor page without one, or when it's empty", () => {
    expect(brandUrl({})).toBe('/collections/vendors?q=Leon%20Paul');
    expect(brandUrl({ 'leon-paul': { url: '/collections/leon-paul', products_count: 0 } })).toBe('/collections/vendors?q=Leon%20Paul');
  });
});
