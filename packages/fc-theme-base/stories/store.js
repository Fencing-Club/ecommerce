import collectionsSource from '../content/collections-source.json';
import journal from '../content/journal-source.json';
import manifest from '../content/manifest.json';
import navigation from '../content/navigation-source.json';
import pagesSource from '../content/pages-source.json';
import questionsSource from '../content/questions-source.json';
import { metaobjectRecords } from '../tests/helpers/metaobject-records.mjs';
import { assetUrl } from './liquid.js';

// The store's own resources for stories, as the theme's settings and templates point at them: menus, pages,
// collections, the Journal and the size charts from the content pack in `content/`, which the store is installed from. Photos the repo
// doesn't hold, and products, which the content pack doesn't describe, are stand-ins.

const basename = (path) => path.slice(path.lastIndexOf('/') + 1);
const stem = (file) => file.replace(/\.[a-z]+$/i, '');

// The theme's own images, by file name.
const assetImages = Object.keys(import.meta.glob('../assets/*.{jpg,jpeg,png,webp}')).map(basename);

// Sample photos that stand in for store photos the repo doesn't hold.
const samplePhotos = [
  'collection-fie-800n-jacket.jpg',
  'collection-aero-competition-jacket.jpg',
  'collection-knicker-pants-350n.jpg',
  'collection-grip-fencing-glove.jpg',
  'collection-stretch-fencing-pants.jpg',
  'collection-underarm-plastron-800n.jpg',
  'collection-mens-chest-protector.jpg',
  'collection-womens-chest-protector.jpg',
];

// Store files the theme also ships as assets under another name.
const renamed = { 'Fencing_Club-05.png': 'fencing-club-logo.png', 'Fencing_Club-09.png': 'fencing-club-logo-light.png' };

// The size of an image the theme ships, where its proportions matter to the layout.
const sizes = { 'fencing-club-logo.png': [2241, 2725], 'fencing-club-logo-light.png': [2241, 2725] };

const hash = (text) => [...text].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 7);

/** The theme asset that shows for a store image: the same file, the same name as another type, or a sample photo. */
const assetFor = (file) =>
  renamed[file] ??
  (assetImages.includes(file) ? file : assetImages.find((asset) => stem(asset) === stem(file))) ??
  samplePhotos[hash(file) % samplePhotos.length];

/**
 * An image object as Liquid reads it, for a store image by file name.
 *
 * @param {string} file
 * @param {string} [alt]
 */
export const storeImage = (file, alt = '') => {
  const asset = assetFor(file);
  const [width, height] = sizes[asset] ?? [800, 800];
  return { src: assetUrl(asset), alt, width, height, aspect_ratio: width / height, toString: () => assetUrl(asset) };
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

/** The store's collections by handle. Their product counts come from the content pack; their photos are samples. */
export const collections = Object.fromEntries(
  collectionsSource.collections.nodes.map((collection) => [
    collection.handle,
    resource(collection.handle, {
      title: collection.title,
      url: `/collections/${collection.handle}`,
      description: collection.descriptionHtml,
      image: storeImage(`${collection.handle}.jpg`, collection.title),
      featured_image: storeImage(`${collection.handle}.jpg`, collection.title),
      products_count: collection.productHandles.length,
      all_products_count: collection.productHandles.length,
    }),
  ]),
);

const articles = journal.articles.map((article, index) => ({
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
  image: article.image ? storeImage(basename(new URL(article.image.url).pathname), article.image.altText ?? '') : null,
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

/**
 * A product a template names by handle. The content pack has no product details, so its title comes from the handle
 * and its price and photo are stand-ins.
 *
 * @param {string} handle
 */
export const product = (handle) => {
  const id = hash(handle) % 100000;
  const title = titleCase(handle);
  const photo = storeImage(`${handle}.jpg`, title);
  return resource(handle, {
    id,
    title,
    vendor: 'Fencing Club',
    url: `/products/${handle}`,
    price: 2500 + (hash(handle) % 20) * 500,
    compare_at_price: null,
    available: true,
    featured_image: photo,
    media: [{ id: id * 100, media_type: 'image', preview_image: photo }],
    options_with_values: [],
    metafields: { custom: {} },
    variants: [{ id: id * 10 }],
    selected_or_first_available_variant: { id: id * 10, available: true },
  });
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
