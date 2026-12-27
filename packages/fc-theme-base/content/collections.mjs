// The pack's collections and the rules its main menu follows. No Node imports: stories read these too.
//
// The main menu is the store's category tree; breadcrumbs, the collection hero's categories and the filter tree read it
// (snippets/collection-category-tree.liquid). A menu item stands for the collection its link names. A heading that
// links to its parent's collection, like Weapons under Weapons, is that parent shown as a column heading, not a place
// of its own.

/** The collection a menu link names, or an empty string for a link that isn't to a collection. */
export function collectionHandle(url) {
  if (!url.includes('/collections/')) return '';
  return url.split('/collections/').at(-1).split(/[?#/]/)[0];
}

/**
 * The captured store collections with the approved changes applied: titles, sort orders and members changed, then
 * the new collections added. `collections-source.json` is a capture of the live store, so changes live in
 * `collection-changes.json`, which recapturing leaves alone.
 */
export function packCollections(captured, changes) {
  const collections = captured.map((collection) => ({ ...collection, productHandles: [...collection.productHandles] }));
  const byHandle = new Map(collections.map((collection) => [collection.handle, collection]));
  const products = new Set(collections.flatMap((collection) => collection.productHandles));
  for (const { handle, title, sortOrder, add = [], remove = [] } of changes.update) {
    const collection = byHandle.get(handle);
    if (!collection) throw new Error(`Unknown collection to change: ${handle}`);
    if (title) collection.title = title;
    if (sortOrder) collection.sortOrder = sortOrder;
    for (const product of remove) {
      if (!collection.productHandles.includes(product)) throw new Error(`${product} isn't in ${handle}`);
      collection.productHandles = collection.productHandles.filter((member) => member !== product);
    }
    for (const product of add) {
      if (!products.has(product)) throw new Error(`Unknown product: ${product}`);
      if (collection.productHandles.includes(product)) throw new Error(`${product} is already in ${handle}`);
      collection.productHandles.push(product);
    }
  }
  for (const collection of changes.create) {
    if (byHandle.has(collection.handle)) throw new Error(`Collection already exists: ${collection.handle}`);
    const unknown = collection.productHandles.filter((product) => !products.has(product));
    if (unknown.length) throw new Error(`Unknown products in ${collection.handle}: ${unknown.join(', ')}`);
    collections.push(collection);
    byHandle.set(collection.handle, collection);
  }
  return collections;
}

/**
 * Every collection place in a menu, in menu order, with the trail down to it. A heading that repeats its parent's
 * collection isn't a place, so the items under it sit one level up.
 */
function menuPlaces(items, trail = []) {
  return items.flatMap((item) => {
    const handle = collectionHandle(item.url);
    const repeatsParent = handle && handle === trail.at(-1)?.handle;
    const here = repeatsParent ? trail : [...trail, { title: item.title, handle }];
    const place = handle && !repeatsParent ? [{ handle, trail: here }] : [];
    return [...place, ...menuPlaces(item.items ?? [], here)];
  });
}

/**
 * Throws unless the main menu works as a category tree: a heading that links to its parent's collection has its
 * parent's title, and no collection sits in two places.
 */
export function checkCategoryMenu(items) {
  const problems = [];
  const walk = (links, above) => {
    for (const item of links) {
      const handle = collectionHandle(item.url);
      if (above && handle && handle === collectionHandle(above.url) && item.title !== above.title) {
        problems.push(`${item.title} under ${above.title} links to ${above.title}'s collection, so it needs its own collection or the title ${above.title}`);
      }
      walk(item.items ?? [], item);
    }
  };
  walk(items);
  const places = new Map();
  for (const place of menuPlaces(items)) places.set(place.handle, [...(places.get(place.handle) ?? []), place.trail.map((step) => step.title).join(' > ')]);
  for (const [handle, trails] of places) {
    if (trails.length > 1) problems.push(`${handle} is in the menu ${trails.length} times: ${trails.join(', ')}`);
  }
  if (problems.length) throw new Error(`The main menu isn't a category tree:\n${problems.join('\n')}`);
}

/**
 * Products whose breadcrumbs could go two ways: they're in two or more menu collections at their deepest level. The
 * trail takes the first in menu order.
 */
export function menuTies(items, collections) {
  const places = menuPlaces(items);
  const members = new Map(collections.map((collection) => [collection.handle, new Set(collection.productHandles)]));
  const products = [...new Set(collections.flatMap((collection) => collection.productHandles))].sort();
  return products.flatMap((product) => {
    const held = places.filter((place) => members.get(place.handle)?.has(product));
    const depth = Math.max(0, ...held.map((place) => place.trail.length));
    const deepest = held.filter((place) => place.trail.length === depth);
    return deepest.length > 1 ? [{ product, trails: deepest.map((place) => place.trail.map((step) => step.title).join(' > ')) }] : [];
  });
}
