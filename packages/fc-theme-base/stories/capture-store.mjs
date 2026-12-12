// Captures what stories show from contosocamp, the store the theme is rehearsed on: its products, its collections' and
// Journal articles' photos, and the images the theme's templates and settings name. Photos stay on Shopify's CDN; the snapshot holds
// their links. Read-only. Authenticate first:
//
//   shopify store auth --store contosocamp.myshopify.com --scopes read_products,read_files,read_content
//   node packages/fc-theme-base/stories/capture-store.mjs

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const store = 'contosocamp.myshopify.com';
const theme = new URL('../', import.meta.url);
const cli = join(dirname(createRequire(import.meta.url).resolve('@shopify/cli/package.json')), 'bin', 'run.js');
const scratch = mkdtempSync(join(tmpdir(), 'fc-store-'));

function query(text, variables = {}) {
  const output = join(scratch, 'result.json');
  try {
    execFileSync(process.execPath, [cli, 'store', 'execute', '--store', store, '--no-input', '--query', text, '--variables', JSON.stringify(variables), '--output-file', output], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  } catch (error) {
    throw new Error(`Shopify CLI failed: ${error.stderr ?? error.message}`);
  }
  const result = JSON.parse(readFileSync(output, 'utf8'));
  if (result.errors) throw new Error(JSON.stringify(result.errors));
  return result.data ?? result;
}

function every(text, field) {
  const nodes = [];
  let after = null;
  do {
    const page = query(text, { after })[field];
    nodes.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

const imageFields = 'url altText width height';
const image = (value) => (value ? { url: value.url, alt: value.altText ?? '', width: value.width, height: value.height } : null);
const fileName = (url) => new URL(url).pathname.split('/').pop();

// The shop images the theme's JSON names, such as `shopify://shop_images/fwf.png`.
const named = new Set();
for (const folder of ['templates', 'sections', 'config']) {
  for (const entry of readdirSync(new URL(folder, theme), { recursive: true }).filter((name) => name.endsWith('.json'))) {
    const text = readFileSync(new URL(`${folder}/${entry.replaceAll('\\', '/')}`, theme), 'utf8');
    for (const match of text.matchAll(/shopify:\/\/shop_images\/([^"]+)/g)) named.add(match[1]);
  }
}

try {
  const files = every(`query($after: String) { files(first: 100, after: $after) { nodes { ... on MediaImage { alt image { ${imageFields} } } } pageInfo { hasNextPage endCursor } } }`, 'files')
    .filter((file) => file.image && named.has(fileName(file.image.url)))
    .map((file) => [fileName(file.image.url), image({ ...file.image, altText: file.alt })]);

  const collections = every(`query($after: String) { collections(first: 100, after: $after) { nodes { handle image { ${imageFields} } } pageInfo { hasNextPage endCursor } } }`, 'collections')
    .filter((collection) => collection.image)
    .map((collection) => [collection.handle, image(collection.image)]);

  const articles = query(`{ blogs(first: 10) { nodes { handle articles(first: 250) { nodes { handle image { ${imageFields} } } } } } }`)
    .blogs.nodes.find((blog) => blog.handle === 'journal')
    .articles.nodes.filter((article) => article.image)
    .map((article) => [article.handle, image(article.image)]);

  const products = every(
    `query($after: String) { products(first: 50, after: $after) { nodes { handle title vendor productType tags
      media(first: 6) { nodes { preview { image { ${imageFields} } } } }
      options { name optionValues { name } }
      variants(first: 100) { nodes { title price compareAtPrice availableForSale inventoryQuantity selectedOptions { value }
        unitPrice { amount } unitPriceMeasurement { referenceValue referenceUnit } } } }
      pageInfo { hasNextPage endCursor } } }`,
    'products',
  ).map((product) => ({
    handle: product.handle,
    title: product.title,
    vendor: product.vendor,
    type: product.productType,
    tags: product.tags,
    images: product.media.nodes.map((media) => image(media.preview?.image)).filter(Boolean),
    options: product.options.map((option) => ({ name: option.name, values: option.optionValues.map((value) => value.name) })),
    variants: product.variants.nodes.map((variant) => ({
      title: variant.title,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      available: variant.availableForSale,
      quantity: variant.inventoryQuantity,
      options: variant.selectedOptions.map((option) => option.value),
      // Only a variant set to show its unit price has one.
      ...(variant.unitPrice && { unitPrice: { amount: variant.unitPrice.amount, ...variant.unitPriceMeasurement } }),
    })),
  }));

  const sorted = (entries) => Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
  const snapshot = { store, files: sorted(files), collections: sorted(collections), articles: sorted(articles), products };
  writeFileSync(new URL('./store-catalog.json', import.meta.url), `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`${products.length} products, ${collections.length} collection photos, ${articles.length} article photos, ${files.length} of ${named.size} named images`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
