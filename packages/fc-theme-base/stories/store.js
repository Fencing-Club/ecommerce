import collectionChanges from '../content/collection-changes.json';
import collectionsSource from '../content/collections-source.json';
import { packCollections } from '../content/collections.mjs';
import journal from '../content/journal-source.json';
import manifest from '../content/manifest.json';
import navigation from '../content/navigation-source.json';
import pagesSource from '../content/pages-source.json';
import questionsSource from '../content/questions-source.json';
import { metaobjectRecords } from '../tests/helpers/metaobject-records.mjs';
import { assetUrl } from './liquid.js';
import catalog from './store-catalog.json';

// The store's own resources for stories, as the theme's settings and templates point at them: menus, pages,
// collections, the Journal and the size charts from the content pack in `content/`, which the store is installed from,
// and products and photos from `store-catalog.json`, a snapshot of contosocamp that `capture-store.mjs` takes. Photos
// load from Shopify's CDN.

const basename = (path) => path.slice(path.lastIndexOf('/') + 1);
const stem = (file) => file.replace(/\.[a-z]+$/i, '');

// The theme's own images, by file name.
const assetImages = Object.keys(import.meta.glob('../assets/*.{jpg,jpeg,png,webp}')).map(basename);

// Store files the theme also ships as assets under another name.
const renamed = { 'Fencing_Club-05.png': 'fencing-club-logo.png', 'Fencing_Club-09.png': 'fencing-club-logo-light.png' };

// The size of an image the theme ships, where its proportions matter to the layout.
const sizes = { 'fencing-club-logo.png': [2241, 2725], 'fencing-club-logo-light.png': [2241, 2725] };

const hash = (text) => [...text].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 7);

/** An image object as Liquid reads it, for a photo on Shopify's CDN as the snapshot records it. */
const cdnImage = ({ url, alt, width, height }, altText = alt) => ({ src: url, alt: altText, width, height, aspect_ratio: width / height, toString: () => url });

/** A theme asset as an image object. */
const assetImage = (asset, alt) => {
  const [width, height] = sizes[asset] ?? [800, 800];
  return { src: assetUrl(asset), alt, width, height, aspect_ratio: width / height, toString: () => assetUrl(asset) };
};

/**
 * An image object as Liquid reads it, for a store image by file name: the theme's own copy when it ships one, else
 * the store's photo. A file the snapshot doesn't have gives none, as a blank setting does, until the snapshot is taken
 * again.
 *
 * @param {string} file
 * @param {string} [alt]
 */
export const storeImage = (file, alt = '') => {
  const asset = renamed[file] ?? (assetImages.includes(file) ? file : assetImages.find((name) => stem(name) === stem(file)));
  if (asset) return assetImage(asset, alt);
  if (catalog.files[file]) return cdnImage(catalog.files[file], alt || catalog.files[file].alt);
  return null;
};

/** A Liquid resource that reads as its handle, as Shopify's do when a template looks one up by it. */
const resource = (handle, fields) => ({ handle, ...fields, toString: () => handle });

const titleCase = (handle) => handle.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

/** A menu link with its nested links, as `linklists` gives them. */
export const menuLink = (item) => ({
  title: item.title,
  handle: item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  url: item.url,
  links: (item.items ?? []).map(menuLink),
});

/** The store's menus by handle. */
export const linklists = Object.fromEntries(
  navigation.menus.map((menu) => [menu.handle, resource(menu.handle, { title: menu.title, links: menu.items.map(menuLink) })]),
);

// Question entries by handle, as Liquid reads a metaobject: each field's `value`, the answer as rich text HTML.
const questions = Object.fromEntries(
  questionsSource.questions.map((entry) => [entry.handle, { question: { value: entry.question }, answer: { value: entry.answer } }]),
);
const faqTopics = Object.fromEntries(
  questionsSource.faqTopics.map((topic) => [topic.handle, { title: { value: topic.title }, questions: { value: topic.questions.map((handle) => questions[handle]) } }]),
);

/** The Question entries or FAQ topics the content pack links to a page, as its `custom` metafields. */
const pageMetafields = (handle) =>
  Object.fromEntries(
    questionsSource.links
      .filter((link) => link.owner === 'PAGE' && link.handles.includes(handle))
      .map((link) => [link.key, { value: link.entries.map((entry) => (link.key === 'faq_topics' ? faqTopics : questions)[entry]) }]),
  );

// The pages the sizing pack adds, such as Size charts.
const sizingPages = manifest.resources.filter((entry) => entry.kind === 'page').map((entry) => entry.data);

/** The store's pages by handle, with the Question entries and FAQ topics the content pack links to them. */
export const pages = Object.fromEntries(
  [...pagesSource, ...sizingPages].map((page) => [
    page.handle,
    resource(page.handle, {
      title: page.title,
      url: `/pages/${page.handle}`,
      content: page.body,
      template_suffix: page.templateSuffix ?? '',
      metafields: { custom: pageMetafields(page.handle) },
    }),
  ]),
);

const cents = (amount) => (amount === null || amount === undefined ? null : Math.round(Number(amount) * 100));
const catalogProducts = new Map(catalog.products.map((entry) => [entry.handle, entry]));

/**
 * A store product's square photos, in the store's order, as image objects: the ones a square tile shows whole, for
 * fixtures that show a product on product cards, in quick view or in the cart. Each keeps the store's alt text.
 *
 * @param {string} handle
 */
export const squarePhotos = (handle) => {
  const entry = catalogProducts.get(handle);
  if (!entry) throw new Error(`The store snapshot has no product ${handle}.`);
  return entry.images.filter((photo) => photo.width === photo.height).map((photo) => cdnImage(photo, photo.alt || entry.title));
};

/** A product the snapshot has, as Liquid reads it. */
const snapshotProduct = (entry) => {
  const id = hash(entry.handle) % 100000;
  const images = entry.images.map((photo, index) => cdnImage(photo, photo.alt || `${entry.title}, photo ${index + 1}`));
  const media = images.map((photo, index) => ({ id: id * 100 + index, media_type: 'image', position: index + 1, alt: photo.alt, preview_image: photo }));
  const variants = entry.variants.map((variant, index) => ({
    id: id * 100 + index,
    title: variant.title,
    price: cents(variant.price),
    compare_at_price: cents(variant.compareAtPrice),
    available: variant.available,
    inventory_quantity: variant.quantity,
    options: variant.options,
    option1: variant.options[0] ?? null,
    option2: variant.options[1] ?? null,
    option3: variant.options[2] ?? null,
    url: `/products/${entry.handle}?variant=${id * 100 + index}`,
    featured_media: null,
    // Liquid gives a unit price only for a variant that shows one, and names its unit in lower case, such as ft.
    unit_price: cents(variant.unitPrice?.amount),
    unit_price_measurement: variant.unitPrice ? { reference_value: variant.unitPrice.referenceValue, reference_unit: variant.unitPrice.referenceUnit.toLowerCase() } : null,
  }));
  const firstAvailable = variants.find((variant) => variant.available) ?? variants[0];
  const prices = variants.map((variant) => variant.price);
  const compareAt = variants.map((variant) => variant.compare_at_price).filter((price) => price !== null);
  const options = entry.options.map((option, index) => ({
    name: option.name,
    position: index + 1,
    values: option.values.map((value) => ({
      name: value,
      toString: () => value,
      available: variants.some((variant) => variant.available && variant.options[index] === value),
      variant: variants.find((variant) => variant.options[index] === value) ?? null,
    })),
  }));
  return resource(entry.handle, {
    id,
    title: entry.title,
    vendor: entry.vendor,
    type: entry.type,
    tags: entry.tags,
    url: `/products/${entry.handle}`,
    price: Math.min(...prices),
    price_min: Math.min(...prices),
    price_max: Math.max(...prices),
    price_varies: Math.min(...prices) !== Math.max(...prices),
    compare_at_price: compareAt.length ? Math.min(...compareAt) : null,
    available: variants.some((variant) => variant.available),
    featured_image: images[0] ?? null,
    featured_media: media[0] ?? null,
    images,
    media,
    options: options.map((option) => option.name),
    options_with_values: options,
    has_only_default_variant: entry.options.length === 1 && entry.options[0].name === 'Title',
    metafields: { custom: {} },
    variants,
    first_available_variant: firstAvailable,
    selected_or_first_available_variant: firstAvailable,
  });
};

/**
 * A product a template names by handle, from the store snapshot. A handle the snapshot doesn't have gets a stand-in
 * titled from its handle, with a sample price and no photo, so it shows the theme's placeholder.
 *
 * @param {string} handle
 */
export const product = (handle) => {
  const entry = catalogProducts.get(handle);
  if (entry) return snapshotProduct(entry);
  const id = hash(handle) % 100000;
  const title = titleCase(handle);
  return resource(handle, {
    id,
    title,
    vendor: 'Fencing Club',
    url: `/products/${handle}`,
    price: 2500 + (hash(handle) % 20) * 500,
    compare_at_price: null,
    available: true,
    featured_image: null,
    media: [],
    options_with_values: [],
    metafields: { custom: {} },
    variants: [{ id: id * 10 }],
    selected_or_first_available_variant: { id: id * 10, available: true },
  });
};

/**
 * The store's collections by handle, from the content pack, with their products and photos from the snapshot. As on
 * Shopify, a collection without its own photo features its first product's.
 */
export const collections = Object.fromEntries(
  packCollections(collectionsSource.collections.nodes, collectionChanges).map((collection) => {
    const products = collection.productHandles.map(product);
    const photo = catalog.collections[collection.handle];
    const image = photo ? cdnImage(photo, photo.alt || collection.title) : null;
    return [
      collection.handle,
      resource(collection.handle, {
        title: collection.title,
        url: `/collections/${collection.handle}`,
        description: collection.descriptionHtml,
        image,
        featured_image: image ?? products.find((entry) => entry.featured_image)?.featured_image ?? null,
        products,
        products_count: products.length,
        all_products_count: products.length,
      }),
    ];
  }),
);

/**
 * The collections holding a product, as its `collections` gives them.
 *
 * @param {string} handle
 */
export const productCollections = (handle) => Object.values(collections).filter((collection) => collection.products.some((entry) => entry.handle === handle));

// Newest first, as Shopify lists a blog's articles.
const articles = journal.articles.toSorted((a, b) => b.publishDate.localeCompare(a.publishDate)).map((article, index) => ({
  id: 9000 + index,
  handle: article.handle,
  title: article.title,
  url: `/blogs/${journal.handle}/${article.handle}`,
  content: article.body,
  excerpt: article.summary,
  // Liquid gives the author's name.
  author: article.author?.name ?? article.author,
  tags: article.tags ?? [],
  published_at: article.publishDate,
  comments_count: 0,
  image: catalog.articles[article.handle] ? cdnImage(catalog.articles[article.handle], article.image?.altText ?? catalog.articles[article.handle].alt) : null,
}));

/** The store's blogs by handle: the Journal. */
export const blogs = {
  [journal.handle]: resource(journal.handle, {
    title: journal.title,
    url: `/blogs/${journal.handle}`,
    articles,
    articles_count: articles.length,
    all_tags: [...new Set(articles.flatMap((article) => article.tags))],
  }),
};

// The sizing pack's guide illustrations, by name.
const media = Object.fromEntries(
  Object.entries(import.meta.glob('../content/media/*.png', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [stem(basename(path)), url]),
);

/**
 * The store's metaobject entries by type, as `metaobjects` gives them: `metaobjects.size_chart.values` lists every size
 * chart, and `metaobjects.size_chart.masks` is one by handle.
 */
export const metaobjects = {};
for (const record of metaobjectRecords(manifest, (name) => ({ src: media[name] })).values()) {
  const entries = (metaobjects[record.system.type] ??= { values: [] });
  entries.values.push(record);
  entries[record.system.handle] = record;
}

// Setting types whose blank value Shopify gives as nil.
const resourceTypes = new Set([
  'url',
  'link_list',
  'page',
  'collection',
  'product',
  'blog',
  'image_picker',
  'collection_list',
  'product_list',
  'article',
  'metaobject',
  'metaobject_list',
]);

/** A `shopify://` link as the store writes it: `shopify://collections/masks` is `/collections/masks`. */
const storeUrl = (value) => value.replace(/^shopify:\/\//, '/');

/**
 * A setting's value as Liquid reads it on the store: a menu, page, collection, product, blog, image or metaobject setting
 * gives the resource itself, and a link its URL.
 *
 * @param {string | undefined} type The setting's type in its schema.
 * @param {unknown} value The value a template or the theme settings store.
 * @param {string} [metaobjectType] A metaobject setting's `metaobject_type`, whose entries its handles name.
 */
export function resolveSetting(type, value, metaobjectType) {
  if (!resourceTypes.has(type)) return value;
  if (value === '' || value === null || value === undefined) return null;
  switch (type) {
    case 'url':
      return storeUrl(value);
    case 'link_list':
      return linklists[value] ?? null;
    case 'page':
      return pages[value] ?? null;
    case 'collection':
      return collections[value] ?? null;
    case 'product':
      return product(value);
    case 'blog':
      return blogs[value] ?? null;
    case 'image_picker':
      return storeImage(basename(value));
    case 'collection_list':
      return value.map((handle) => collections[handle]).filter(Boolean);
    case 'product_list':
      return value.map(product);
    case 'metaobject':
      return metaobjects[metaobjectType]?.[value] ?? null;
    case 'metaobject_list':
      return value.map((handle) => metaobjects[metaobjectType]?.[handle]).filter(Boolean);
    default:
      return value;
  }
}
