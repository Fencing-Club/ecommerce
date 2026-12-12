import { Drop } from 'liquidjs';
import { assetUrl } from './liquid.js';
import { collections, linklists, productCollections } from './store.js';

// Shopify image and resource objects for stories, using the theme's own sample images.

export const image = (file, alt) => ({ src: assetUrl(file), alt, width: 800, height: 800, aspect_ratio: 1 });

/** A Question entry as Liquid reads it. The answer is the HTML `metafield_tag` renders from its rich text. */
export const question = (text, answer) => ({ question: { value: text }, answer: { value: `<p>${answer}</p>` } });

const product = (id, title, type, file, price) => ({
  id,
  title,
  type,
  url: `#product-${id}`,
  price,
  available: true,
  featured_image: image(file, title),
  variants: [{ id: id * 10 }, { id: id * 10 + 1 }],
  selected_or_first_available_variant: { id: id * 10, available: true },
});

export const products = [
  product(801, 'Competition jacket', 'Jackets', 'collection-aero-competition-jacket.jpg', 6995),
  product(802, 'Fencing glove', 'Gloves', 'collection-grip-fencing-glove.jpg', 2495),
  product(803, 'Fencing socks', 'Footwear', 'collection-fencing-socks-2-pack.jpg', 1800),
];

/**
 * A product option value, which reads as its name and carries the swatch Shopify gives it, whether it's the selected
 * one, and the variant it leads to with that variant's photo.
 */
const optionValue = (name, color, { selected = false, variant = null } = {}) => ({
  name,
  selected,
  variant,
  swatch: color ? { color: { rgb: [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16)).join(' ') } } : null,
  toString: () => name,
});

/**
 * A product as a grid card sees it: photos, a color option, a protection level and a vendor. A color can name the
 * photo its variant shows, by its place in `photos`.
 *
 * @param {{ id: number, title: string, vendor?: string, price: number, compare_at_price?: number, available?: boolean,
 *   photos: string[], colors?: [string, string, number?][], rating?: string, fie?: string, variants?: number }} details
 */
const cardProduct = ({ id, title, vendor = 'Fencing Club', price, compare_at_price = null, available = true, photos, colors = [], rating, fie, variants = 2 }) => {
  const media = photos.map((file, index) => ({ id: id * 100 + index, media_type: 'image', preview_image: image(file, `${title}, photo ${index + 1}`) }));
  const colorValue = ([name, color, photo], index) =>
    optionValue(name, color, {
      selected: index === 0,
      variant: { id: id * 10 + index, url: `#product-${id}?variant=${id * 10 + index}`, featured_media: photo === undefined ? null : media[photo] },
    });
  return {
    id,
    title,
    vendor,
    url: `#product-${id}`,
    price,
    compare_at_price,
    available,
    featured_image: image(photos[0], title),
    media,
    options_with_values: colors.length ? [{ name: 'Color', position: 1, values: colors.map(colorValue) }] : [],
    metafields: { custom: { protection_rating: { value: rating ?? '' }, fie_status: { value: fie ?? '' } } },
    variants: Array.from({ length: variants }, (_, index) => ({ id: id * 10 + index })),
    selected_or_first_available_variant: { id: id * 10, available },
  };
};

export const cardProducts = {
  /** Another brand's jacket on sale: 800N FIE, five photos and five colors, three with their own photo. */
  sale: cardProduct({
    id: 811,
    title: 'FIE 800N Competition Jacket',
    vendor: 'Fence With Fun (FWF)',
    price: 23920,
    compare_at_price: 29900,
    // The card shows the first four photos; Navy's photo is the fifth.
    photos: [
      'collection-fie-800n-jacket.jpg',
      'collection-aero-competition-jacket.jpg',
      'collection-stretch-fencing-pants.jpg',
      'collection-underarm-plastron-800n.jpg',
      'collection-mens-chest-protector.jpg',
    ],
    colors: [['White', '#ffffff', 0], ['Black', '#101012', 1], ['Navy', '#1e2a44', 4], ['Red', '#b91c1c'], ['Blue', '#1d4ed8']],
    rating: '800N',
    fie: 'FIE',
  }),
  /** Our own brand, so no logo: one photo, 350N, full price. */
  ownBrand: cardProduct({ id: 812, title: 'Knicker Pants 350N', price: 8900, photos: ['collection-knicker-pants-350n.jpg'], rating: '350N', fie: 'Non-FIE' }),
  /** Sold out with every variant gone. */
  soldOut: cardProduct({ id: 813, title: 'Novus Stretch Pants 350N', price: 7900, compare_at_price: 9900, available: false, photos: ['collection-stretch-fencing-pants.jpg'], rating: '350N' }),
  /** A single-variant product quick add puts straight in the cart. */
  single: cardProduct({ id: 814, title: 'Fencing Socks, 2 Pack', price: 1800, photos: ['collection-fencing-socks-2-pack.jpg'], variants: 1 }),
  /** A name long enough to need two lines. */
  longName: cardProduct({ id: 815, title: 'Stretch Fencing Pants 800N FIE with Adjustable Suspenders and Reinforced Knees', vendor: 'Blaise Freres (BF)', price: 21900, photos: ['collection-stretch-fencing-pants.jpg'], rating: '800N', fie: 'FIE' }),
};

export const articles = [
  {
    title: 'Choosing your first fencing kit',
    url: '#article-kit',
    published_at: '2026-08-10',
    excerpt: 'Compare the equipment you need for club training.',
    image: image('collection-fie-800n-jacket.jpg', 'Fencing jacket'),
  },
  {
    title: 'Taking care of your equipment',
    url: '#article-care',
    published_at: '2026-08-17',
    excerpt: 'Prepare your bag and keep equipment ready for practice.',
    image: null,
  },
];

export const brandLogos = ['fwf', 'favero', 'blaise', 'asics'].map((name) => image(`${name}.png`, name.toUpperCase()));

/**
 * One value of a Shopify collection filter, with the URLs that add or remove it.
 *
 * @param {string} param
 * @param {string} label
 * @param {number} count
 * @param {{ active?: boolean, value?: string, swatch?: object | null }} [options]
 */
const filterValue = (param, label, count, { active = false, value = label, swatch = null } = {}) => {
  const slug = `${param.split('.').pop()}-${String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return { param_name: param, label, value, count, active, swatch, url_to_add: `#add-${slug}`, url_to_remove: `#remove-${slug}` };
};

/** A list filter as `collection.filters` holds it: `values` are `[label, count, options]`. */
const listFilter = (label, param, values, presentation = 'text') => {
  const all = values.map(([valueLabel, count, options]) => filterValue(param, valueLabel, count, options));
  return { label, type: 'list', param_name: param, presentation, values: all, active_values: all.filter((value) => value.active) };
};

/** Collection filters shaped like Shopify's, named by what they filter. Pass the labels to switch on. */
export const collectionFilters = {
  weapon: (on = []) => listFilter('Weapon', 'filter.p.m.custom.weapon', [['Foil', 64], ['Épée', 71], ['Sabre', 58]].map(([l, c]) => [l, c, { active: on.includes(l) }])),
  protection: (on = []) => listFilter('Safety Level', 'filter.p.m.custom.protection_rating', [['350N', 46], ['800N', 50], ['1600N', 0]].map(([l, c]) => [l, c, { active: on.includes(l) }])),
  fie: (on = []) => listFilter('FIE Rating', 'filter.p.m.custom.fie_status', [['FIE', 55], ['Non-FIE', 41]].map(([l, c]) => [l, c, { active: on.includes(l) }])),
  hand: (on = []) => listFilter('Hand', 'filter.v.option.hand', [['Left-handed', 9], ['Right-handed', 41]].map(([l, c]) => [l, c, { active: on.includes(l) }])),
  size: (on = []) => listFilter('Size', 'filter.v.option.size', ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'Kids'].map((l, i) => [l, i === 6 ? 14 : 20, { active: on.includes(l) }])),
  color: (on = []) =>
    listFilter(
      'Color',
      'filter.v.option.color',
      [['White', '#ffffff'], ['Black', '#101012'], ['Navy', '#1e2a44'], ['Grey', '#9aa0a6'], ['Red', '#c10007'], ['Blue', '#1447e6']].map(([l, hex]) => [
        l,
        12,
        { active: on.includes(l), swatch: { color: { rgb: [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(' ') } } },
      ]),
      'swatch',
    ),
  brand: (on = []) =>
    listFilter('Brand', 'filter.p.vendor', [['Fencing Club', 81], ['FWF', 22], ['Blaise', 14], ['NEPS', 9], ['Allstar', 8], ['Uhlmann', 6], ['PBT', 4], ['Absolute', 2]].map(([l, c]) => [l, c, { active: on.includes(l) }])),
  availability: (inStock = false) => listFilter('Availability', 'filter.v.availability', [['In stock', 120, { active: inStock, value: '1' }], ['Out of stock', 17, { value: '0' }]]),
  price: (max = null) => ({
    label: 'Price',
    type: 'price_range',
    range_max: 38900,
    url_to_remove: '#remove-price',
    min_value: { param_name: 'filter.v.price.gte', value: null },
    max_value: { param_name: 'filter.v.price.lte', value: max },
  }),
};

/** The store's main menu and collections, which a collection page's tiles, tree and breadcrumbs read, and the routes. */
export const collectionMenu = {
  linklists,
  collections,
  routes: { root_url: '/', search_url: '/search', cart_url: '/cart', all_products_collection_url: '/collections/all' },
};

/**
 * A collection as its page sees it.
 *
 * @param {{ handle?: string, title?: string, products?: object[], filters?: object[], count?: number }} [details]
 */
export const collectionPage = ({ handle = 'clothing', title = 'Clothing', products: items = Object.values(cardProducts), filters = [], count } = {}) => ({
  id: 9001,
  handle,
  title,
  url: `/collections/${handle}`,
  description:
    '<p>Jackets, knickers, plastrons and gloves for every level, from 350N club kit to 800N FIE for international events. We stock every item in our Woodinville warehouse, and our own team packs your order.</p>',
  products: items,
  products_count: count ?? items.length,
  all_products_count: 137,
  filters,
  all_vendors: ['Fencing Club', 'Fence With Fun (FWF)', 'Blaise Freres (BF)', 'Favero'],
  sort_by: '',
  default_sort_by: 'best-selling',
  sort_options: [
    { name: 'Featured', value: 'manual' },
    { name: 'Best selling', value: 'best-selling' },
    { name: 'Price, low to high', value: 'price-ascending' },
    { name: 'Price, high to low', value: 'price-descending' },
  ],
});

const chartEntry = (handle, size, height, chest) => ({
  system: { type: 'size_chart_entry', handle },
  size_label: { value: size },
  height_cm: { value: height },
  chest_cm: { value: chest },
});

/** A complete size_chart entry, as the product's custom.size_chart field gives it. */
export const sizeChart = {
  system: { type: 'size_chart', handle: 'underarm-protectors', url: '/pages/size-charts/underarm-protectors' },
  title: { value: 'Underarm protectors' },
  entries: {
    value: [
      chartEntry('underarm-xs', 'XS', '158–164', '88–92'),
      chartEntry('underarm-s', 'S', '164–170', '92–96'),
      chartEntry('underarm-m', 'M', '170–176', '96–100'),
      chartEntry('underarm-l', 'L', '176–182', '100–104'),
      chartEntry('underarm-xl', 'XL', '182–188', '104–108'),
    ],
  },
  measurement_keys: { value: ['height_cm', 'chest_cm'] },
  measurement_labels: { value: ['Height (cm)', 'Chest (cm)'] },
  imperial_keys: { value: null },
  imperial_labels: { value: null },
  guide: {
    value: {
      system: { type: 'measurement_guide' },
      title: { value: 'Chest' },
      instructions: { value: 'Measure around the fullest part of your chest, under your arms.' },
      image: { value: image('collection-underarm-plastron-800n.jpg', '') },
      alt_text: { value: 'Where to measure your chest' },
    },
  },
  fit_advice: { value: '' },
};

const quickViewSizes = ['XS', 'S', 'M', 'L', 'XL'];
const quickViewHands = ['Right', 'Left'];
const woodinville = { available: true, pick_up_enabled: true, location: { address: { city: 'Woodinville', province_code: 'WA' } } };
const quickViewPhotos = ['collection-underarm-plastron-800n.jpg', 'collection-fie-800n-jacket.jpg', 'collection-aero-competition-jacket.jpg'].map(
  (file, index) => {
    const photo = image(file, `Novus Underarm Protector 350N, photo ${index + 1}`);
    return { ...photo, id: 9100 + index, media_type: 'image', preview_image: photo };
  },
);
// Every size in both hands. XL is sold out, and M right-handed is the one in our Woodinville store.
const quickViewVariants = quickViewSizes.flatMap((size, sizeIndex) =>
  quickViewHands.map((hand, handIndex) => ({
    id: 9200 + sizeIndex * 2 + handIndex,
    title: `${hand} / ${size}`,
    options: [hand, size],
    available: size !== 'XL',
    price: 2195,
    compare_at_price: null,
    featured_media: null,
    store_availabilities: [{ ...woodinville, available: size === 'M' && hand === 'Right' }],
    url: `/products/novus-underarm-protector?variant=${9200 + sizeIndex * 2 + handIndex}`,
  })),
);

/**
 * The product quick view shows, as `sections/product-quick-view.liquid` sees it: sizes in both hands, three photos, a
 * rating and a size chart. With a variant id it's that variant's page, as `?variant=` gives it; without one nothing is
 * chosen yet.
 *
 * @param {number} [variantId]
 */
export const quickViewProduct = (variantId) => {
  const chosen = quickViewVariants.find((variant) => variant.id === variantId) ?? null;
  const current = chosen ?? quickViewVariants[0];
  let nextValue = 9300;
  const values = (names, position) =>
    names.map((name) => ({
      id: nextValue++,
      name,
      selected: current.options[position - 1] === name,
      available: name !== 'XL',
      swatch: null,
      toString: () => name,
    }));
  return {
    id: 9001,
    handle: 'novus-underarm-protector',
    title: 'Novus Underarm Protector 350N',
    vendor: 'FWF',
    url: '/products/novus-underarm-protector',
    description: '<p>A light 350N underarm protector for club training and domestic events, worn under the jacket on your weapon arm.</p>',
    price: 2195,
    compare_at_price: null,
    available: true,
    featured_image: quickViewPhotos[0],
    media: quickViewPhotos,
    has_only_default_variant: false,
    options_with_values: [
      { name: 'Hand Orientation', position: 1, values: values(quickViewHands, 1) },
      { name: 'Size', position: 2, values: values(quickViewSizes, 2) },
    ],
    variants: quickViewVariants,
    selected_variant: chosen,
    selected_or_first_available_variant: current,
    metafields: {
      custom: { protection_rating: { value: '350N' }, fie_status: { value: 'Non-FIE' }, size_chart: { value: sizeChart }, subtitle: { value: '' } },
      // The same totals as reviewData, so the buy box and Reviews agree on the product page.
      reviews: { rating: { value: { rating: 4.8, scale_max: 5 } }, rating_count: { value: 126 } },
    },
  };
};

const productPagePhotos = [
  'collection-underarm-plastron-800n.jpg',
  'collection-fie-800n-jacket.jpg',
  'collection-aero-competition-jacket.jpg',
  'collection-mens-chest-protector.jpg',
  'collection-knicker-pants-350n.jpg',
  'collection-grip-fencing-glove.jpg',
].map((file, index) => {
  const photo = image(file, `Novus Underarm Protector 350N, photo ${index + 1}`);
  return { ...photo, id: 9100 + index, media_type: 'image', preview_image: photo };
});

/**
 * The product page's product: quick view's protector with six photos. Size M right-handed has its own photo, the
 * third, and size S right-handed has two left.
 *
 * @param {number} [variantId]
 */
/**
 * A product the buy box's modules offer with the main one: a variant for each mix of `options`, given as `[name,
 * values]` pairs in the store's order, or a single default variant without any. The first option changes fastest from
 * one variant to the next. `soldOut` lists variant titles that are out of stock, such as Left / XS.
 */
const buyBoxProduct = ({ id, title, photo, price, options = [], soldOut = [] }) => {
  const combos = options.reduce((list, [, values]) => values.flatMap((value) => list.map((combo) => [...combo, value])), [[]]);
  const variants = (options.length > 0 ? combos : [['Default Title']]).map((values, index) => ({
    id: id * 10 + index,
    title: values.join(' / '),
    options: values,
    available: !soldOut.includes(values.join(' / ')),
    price,
  }));
  return {
    id,
    title,
    url: `/products/${title.toLowerCase().replaceAll(' ', '-')}`,
    available: true,
    featured_image: image(photo, title),
    has_only_default_variant: options.length === 0,
    options: options.length > 0 ? options.map(([name]) => name) : ['Title'],
    options_with_values: options.map(([name, values], index) => ({ name, position: index + 1, values: values.map((value) => ({ name: value })) })),
    variants,
    selected_or_first_available_variant: variants.find((variant) => variant.available),
  };
};

/**
 * The shop's bundle offers, as the bundle discount app copies them into custom.bundle_offers: one that covers the
 * product with this id, Buy 3 to save 10%, 5 to save 15% and 10 to save 20%, counting a product's variants together
 * so Mix and match is allowed, or as changed.
 */
export const bundleShop = (productId, changes = {}) => ({
  metafields: {
    custom: {
      bundle_offers: {
        value: [
          {
            id: 'gid://shopify/DiscountAutomaticNode/1',
            title: 'Small parts',
            startsAt: '2026-01-01T00:00:00Z',
            endsAt: null,
            count: 'product',
            defaultQuantity: null,
            packs: [
              { quantity: 3, percent: 10, label: '' },
              { quantity: 5, percent: 15, label: '' },
              { quantity: 10, percent: 20, label: '' },
            ],
            include: { products: [String(productId)], collections: [] },
            exclude: { products: [], collections: [] },
            ...changes,
          },
        ],
      },
    },
  },
});

/** Complete the kit's pieces for the product page story, in the main product's sizes. */
export const kitPieces = [
  buyBoxProduct({
    id: 9401,
    title: 'Novus Jacket 350N',
    photo: 'collection-fie-800n-jacket.jpg',
    price: 6900,
    options: [
      ['Hand', quickViewHands],
      ['Size', quickViewSizes],
    ],
    soldOut: ['Left / XS'],
  }),
  buyBoxProduct({ id: 9402, title: 'Knicker Pants 350N', photo: 'collection-knicker-pants-350n.jpg', price: 8900, options: [['Size', quickViewSizes]] }),
];

/**
 * Add to your order's extras for the product page story: a chest protector with one variant, socks in colors and
 * sizes, and a glove whose hand follows the protector's while its sizes are its own.
 */
export const addOnProducts = [
  buyBoxProduct({ id: 9411, title: 'Chest protector', photo: 'collection-mens-chest-protector.jpg', price: 3900 }),
  buyBoxProduct({
    id: 9412,
    title: 'Fencing socks',
    photo: 'collection-fencing-socks-2-pack.jpg',
    price: 1800,
    options: [
      ['Color', ['White', 'Black']],
      ['Size', ['S', 'M', 'L']],
    ],
  }),
  buyBoxProduct({
    id: 9413,
    title: 'Grip glove',
    photo: 'collection-grip-fencing-glove.jpg',
    price: 4500,
    options: [
      ['Hand Orientation', quickViewHands],
      ['Size', ['6', '7', '8', '9']],
    ],
  }),
];

/**
 * The product page's product: the quick view's, with every photo and a low-stock variant. It's in the same collections
 * as the store's own Novus underarm protector, which its breadcrumbs follow down the main menu.
 *
 * @param {number} [variantId]
 */
export const productPageProduct = (variantId) => {
  const product = quickViewProduct(variantId);
  const variants = product.variants.map((variant) => {
    if (variant.id === 9202) return { ...variant, inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 2 };
    if (variant.id === 9204) return { ...variant, featured_media: productPagePhotos[2] };
    return variant;
  });
  const find = (variant) => variant && variants.find((candidate) => candidate.id === variant.id);
  return {
    ...product,
    collections: productCollections('novus-fencing-underarm-protector-350n'),
    featured_image: productPagePhotos[0],
    media: productPagePhotos,
    variants,
    selected_variant: find(product.selected_variant) ?? null,
    selected_or_first_available_variant: find(product.selected_or_first_available_variant),
  };
};

const detailsPhoto = (file, alt) => ({ ...image(file, alt), media_type: 'image' });
const feature = (file, heading, text) => ({ image: { value: image(file, '') }, heading: { value: heading }, text: { value: text } });
const labelValues = (...labels) => ({ value: labels.map((label) => ({ label })) });

const detailsDescription =
  "<p>The Novus jacket moves with you. Four-way stretch fabric lets you lunge, recover and parry without the jacket pulling at your shoulders, and the back zip keeps the front smooth where touches land.</p><p>It's light enough to wear through a full evening of club bouts, and it washes at home.</p>";

const detailsQuestions = [
  question('Can I wear this jacket at USA Fencing tournaments?', 'Yes, at most domestic events. Wear it with an 800N underarm protector and check your event’s rules.'),
  question('How do I choose between right and left hand?', 'Pick the hand you hold your weapon in. The zip sits on the other side.'),
  question('How should I wash it?', 'Close the back zip and machine wash it cold with a color-safe detergent.'),
  question('Can I return it if the size is wrong?', 'Yes. Unworn gear comes back free within 30 days in the US.'),
  question('When will my order ship?', 'Orders placed by 2pm Pacific time on a business day ship that day.'),
  question('Does it come in kids sizes?', 'Yes. The kids Novus jacket is a separate listing.'),
  question('Is it machine washable at 40°C?', 'Wash it cold to keep the stretch fabric in shape.'),
];

// Review photos come in Judge.me's sizes; the theme shows the compact one and opens the huge one.
const picture = (file) => ({ compact: assetUrl(file), huge: assetUrl(file), original: assetUrl(file) });
/**
 * One review as Judge.me's data holds it. `variant` is the variant's title, such as M / Right; `reply` is the store's
 * reply.
 */
const review = (uuid, reviewer_name, rating, title, body, created_at, thumb_up, { photos = [], verified = true, variant = '', reply = null } = {}) => ({
  uuid,
  reviewer_name,
  rating,
  title,
  body,
  body_html: `<p>${body}</p>`,
  created_at,
  thumb_up,
  verified_buyer: verified,
  product_variant_title: variant,
  pictures_urls: photos.map(picture),
  reply_content: reply,
  shop_reply_name: 'Fencing Club',
});
// The photo gallery holds every review with photos, as Judge.me sends it: the rating as text and the body as HTML.
const galleryEntry = ({ uuid, reviewer_name, rating, title, body_html, created_at, verified_buyer, pictures_urls, shop_reply_name }) => ({
  uuid,
  reviewer_name,
  rating: String(rating),
  title,
  body_html,
  created_at,
  verified_buyer,
  pictures_urls,
  shop_reply_name,
});
const histogramRow = (rating, frequency) => ({ rating, frequency, percentage: Math.round((frequency / 126) * 100) });
const firstPage = [
  review(
    'review-daniel',
    'Daniel K.',
    5,
    "Finally a jacket that doesn't fight me",
    'I lunge a lot and my old jacket pulled across the shoulders. The Novus stretches with me and still feels solid. Five washes in, no issues.',
    '2026-11-26T10:00:00Z',
    24,
    {
      variant: 'M / Right',
      photos: [
        'collection-aero-competition-jacket.jpg',
        'collection-fie-800n-jacket.jpg',
        'collection-stretch-fencing-pants.jpg',
        'collection-knicker-pants-350n.jpg',
        'collection-mens-chest-protector.jpg',
      ],
    },
  ),
  review(
    'review-priya',
    'Priya S.',
    5,
    'Great for long club nights',
    "Light enough that I don't overheat in a two-hour session. The back zip took a week to get used to, now I prefer it.",
    '2026-11-10T10:00:00Z',
    11,
    { verified: false },
  ),
  review(
    'review-tom',
    'Tom W.',
    4,
    'Sleeves run a little long',
    "Comfortable and well made. The sleeves are a touch long on me, but the chest fits perfectly. I'd buy it again.",
    '2026-10-10T10:00:00Z',
    7,
    {
      variant: 'L / Left',
      photos: ['collection-underarm-plastron-800n.jpg'],
      reply: '<p>Thanks, Tom. The sleeves run long so your arm stays covered on a full lunge.</p>',
    },
  ),
];
// A review past the first page whose photos still show in the strip.
const laterReview = review(
  'review-maya',
  'Maya R.',
  5,
  '',
  'Wore it for a full regional weekend on the piste. Still looks new.',
  '2026-09-02T10:00:00Z',
  3,
  { verified: false, photos: ['collection-womens-chest-protector.jpg', 'collection-grip-fencing-glove.jpg', 'collection-fencing-socks-2-pack.jpg'] },
);
/**
 * The review data Judge.me keeps on a product, in its judgeme.review_widget_data field: the totals, a row per star
 * rating, every review with photos, and the first page of reviews.
 */
export const reviewData = {
  number_of_reviews: 126,
  average_rating: '4.80',
  histogram: [histogramRow(5, 104), histogramRow(4, 15), histogramRow(3, 4), histogramRow(2, 2), histogramRow(1, 1)],
  photo_gallery: [...firstPage, laterReview].filter((entry) => entry.pictures_urls.length > 0).map(galleryEntry),
  sort_key: 'most_helpful',
  pagination: { total_pages: 42, current_page: 1, per_page: 3 },
  reviews: firstPage,
};

/** The product details stories' product: every part's data, a reviews count and linked articles. */
export const detailsJacket = {
  title: "Novus Men's Jacket 350N",
  description: detailsDescription,
  options_with_values: [{ name: 'Size' }, { name: 'Hand' }],
  // Weights in grams, which differ by size.
  variants: [{ weight: 600 }, { weight: 625 }, { weight: 650 }, { weight: 0 }],
  media: [detailsPhoto('collection-fie-800n-jacket.jpg', 'Novus jacket, front'), detailsPhoto('collection-aero-competition-jacket.jpg', 'A fencer wearing the Novus jacket')],
  metafields: {
    custom: {
      protection_rating: { value: '350N' },
      fie_status: { value: 'Non-FIE' },
      weapon: { value: ['Foil', 'Epee', 'Saber'] },
      specs: { value: [{ label: { value: 'Closure' }, value: { value: 'Back zip with collar strap' } }] },
      features: {
        value: [
          feature('collection-stretch-fencing-pants.jpg', 'Four-way stretch', 'Moves with every lunge and recovery, so the jacket never pulls.'),
          feature('collection-fie-800n-jacket.jpg', 'Back zip', 'A smooth front with nothing to catch a blade.'),
          feature('collection-mens-chest-protector.jpg', 'Soft lined collar', 'Comfortable against your neck under a mask bib.'),
          feature('collection-underarm-plastron-800n.jpg', '350N protection', 'Meets EN 13567 Level 1 for club training and domestic events.'),
        ],
      },
      care_symbols: { value: ['wash-cold', 'line-dry', 'no-bleach', 'no-tumble-dry', 'no-iron', 'no-dry-clean'] },
      care_note: { value: 'Use a color-safe detergent with no bleach. Close the back zip before washing.' },
      questions: { value: detailsQuestions },
      articles: { value: articles },
    },
    shopify: { 'gear-material': labelValues('Polyester', 'Elastane') },
    reviews: { rating_count: { value: 126 } },
    judgeme: { review_widget_data: { value: reviewData } },
  },
};

// A reviews app's block stands in for the app the store installs.
const reviewsApp = { id: 'reviews-app', type: 'text', settings: { text: '<p>Reviews from the reviews app</p>' } };
/** Every product details part, with a stand-in for the reviews app's block. */
export const detailsParts = [
  { id: 'overview', type: '_product-overview', settings: {} },
  { id: 'specs', type: '_product-specs', settings: {} },
  { id: 'care', type: '_product-care', settings: {} },
  { id: 'reviews', type: '_product-reviews', settings: {}, blocks: [reviewsApp] },
  { id: 'questions', type: '_product-questions', settings: {} },
  { id: 'guides', type: '_product-guides', settings: {} },
];

/** Shopify's cart, which equals `empty` in Liquid when it holds no items, as the store's does. */
class CartDrop extends Drop {
  constructor(fields) {
    super();
    Object.assign(this, fields);
  }

  valueOf() {
    return this.items;
  }
}

const cartLine = (index, { title, options = [], price, compareAt = null, quantity = 1, picture, components = [] }) => ({
  index,
  key: `${8010 + index}:line`,
  quantity,
  url: `#product-${801 + index}`,
  url_to_remove: `#remove-${index + 1}`,
  properties: {},
  product: { id: 801 + index, title, has_only_default_variant: options.length === 0 },
  variant: {
    id: 8010 + index,
    available: true,
    price,
    compare_at_price: compareAt,
    quantity_price_breaks: [],
    quantity_rule: { min: 1, increment: 1, max: null },
    inventory_management: null,
    inventory_policy: 'deny',
    inventory_quantity: null,
  },
  image: image(picture, ''),
  options_with_values: options.map(([name, value]) => ({ name, value })),
  original_line_price: price * quantity,
  final_line_price: price * quantity,
  item_components: components,
  instructions: { can_update_quantity: true, can_remove: true },
});

const kitPart = (title, variant, quantity = 1) => ({ quantity, product: { title, has_only_default_variant: false }, variant: { title: variant } });

/** A jacket on sale, a starter kit and two gloves: $588.85, under the free shipping minimum. */
export const cartLines = [
  cartLine(0, { title: 'Competition jacket 350N', options: [['Cut', 'Mens'], ['Size', '44']], price: 18995, compareAt: 21995, picture: 'collection-fie-800n-jacket.jpg' }),
  cartLine(1, {
    title: 'Club starter kit',
    price: 32900,
    picture: 'mega-club-kids.jpg',
    components: [kitPart('Foil', 'French grip, size 5'), kitPart('Mask', 'M'), kitPart('Glove', 'M'), kitPart('Fencing socks', 'M', 2)],
  }),
  cartLine(2, { title: 'Grip fencing glove', options: [['Size', 'M']], price: 3495, quantity: 2, picture: 'collection-grip-fencing-glove.jpg' }),
];

/**
 * A cart as Liquid reads it, in dollars.
 *
 * @param {object[]} [items] Lines from `cartLines`; none for an empty cart.
 */
export const storeCart = (items = cartLines) => {
  const total = items.reduce((sum, item) => sum + item.final_line_price, 0);
  return new CartDrop({
    items,
    note: '',
    attributes: {},
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
    items_subtotal_price: total,
    total_price: total,
    cart_level_discount_applications: [],
    discount_applications: [],
    requires_shipping: items.length > 0,
    taxes_included: false,
    currency: { iso_code: 'USD', symbol: '$' },
  });
};

/**
 * A search as its results page sees it: the products, then any pages and articles, which Shopify mixes in one list, and
 * the filters for the products.
 *
 * @param {{ terms?: string, products?: object[], pages?: object[], articles?: object[], filters?: object[] }} [details]
 */
export const searchPage = ({ terms = 'jacket', products: items = [cardProducts.sale, cardProducts.ownBrand, cardProducts.soldOut], pages = [], articles: reads = [], filters = [] } = {}) => {
  const results = [
    ...items.map((item) => ({ ...item, object_type: 'product' })),
    ...pages.map((page) => ({ ...page, object_type: 'page' })),
    ...reads.map((article) => ({ ...article, object_type: 'article' })),
  ];
  return {
    performed: true,
    terms,
    results,
    results_count: results.length,
    filters,
    types: ['product', 'page', 'article'],
    sort_by: '',
    default_sort_by: 'relevance',
    sort_options: [
      { name: 'Relevance', value: 'relevance' },
      { name: 'Price, low to high', value: 'price-ascending' },
      { name: 'Price, high to low', value: 'price-descending' },
    ],
  };
};
