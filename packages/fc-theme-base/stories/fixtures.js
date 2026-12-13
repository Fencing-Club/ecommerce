import { Drop } from 'liquidjs';
import { assetUrl } from './liquid.js';
import { blogs, collections, linklists, metaobjects, productCollections, squarePhotos, product as storeProduct } from './store.js';

// Shopify image and resource objects for stories. Products are the store's own, from the snapshot `store.js` reads, with
// their square photos, since the theme shows product photos whole on square tiles. The theme's sample images stand in
// for other pictures, such as an article's.

// The sizes of the theme's sample images: the collection banners, the mega menu's photos and the brand logos.
const sampleSizes = { 'fwf.png': [245, 128], 'favero.png': [260, 97], 'blaise.png': [248, 120], 'asics.png': [268, 106] };
const sampleSize = (file) => {
  if (file.startsWith('collection-')) return [1408, 768];
  if (file.startsWith('mega-')) return [900, 525];
  return sampleSizes[file];
};

/** One of the theme's sample images, at its own size. */
export const image = (file, alt) => {
  const [width, height] = sampleSize(file);
  return { src: assetUrl(file), alt, width, height, aspect_ratio: width / height };
};

/** A Question entry as Liquid reads it. The answer is the HTML `metafield_tag` renders from its rich text. */
export const question = (text, answer) => ({ question: { value: text }, answer: { value: `<p>${answer}</p>` } });

/** A store product with only its square photos. */
const squareProduct = (handle) => {
  const entry = storeProduct(handle);
  const photos = squarePhotos(handle);
  const media = photos.map((photo, index) => ({ id: entry.id * 100 + index, media_type: 'image', position: index + 1, alt: photo.alt, preview_image: photo }));
  return { ...entry, featured_image: photos[0], featured_media: media[0], images: photos, media };
};

/** The store's Novus jacket, pro-grip glove and two-pair socks. */
export const products = ['novus-mens-fencing-jacket-350n', '3-weapon-washable-pro-grip-glove', 'standard-socks-2-pack'].map(squareProduct);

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
 * A store product as a grid card sees it: its name, brand, price and square photos, a color option, and the protection
 * level and FIE status the snapshot doesn't keep. `photos` picks the photos by their place among the square ones. A
 * color can name the photo its variant shows, by its place in the card's photos; its swatch is the color Shopify keeps
 * for it.
 *
 * @param {{ id: number, handle: string, photos?: number[], colors?: [string, string, number?][], available?: boolean,
 *   rating?: string, fie?: string }} details
 */
const cardProduct = ({ id, handle, photos, colors = [], available = true, rating, fie }) => {
  const entry = storeProduct(handle);
  const square = squarePhotos(handle);
  const pictures = photos ? photos.map((index) => square[index]) : square;
  const media = pictures.map((photo, index) => ({ id: id * 100 + index, media_type: 'image', preview_image: photo }));
  const colorValue = ([name, color, photo], index) =>
    optionValue(name, color, {
      selected: index === 0,
      variant: { id: id * 100 + index, url: `#product-${id}?variant=${id * 100 + index}`, featured_media: photo === undefined ? null : media[photo] },
    });
  return {
    id,
    title: entry.title,
    vendor: entry.vendor,
    url: `#product-${id}`,
    price: entry.price,
    compare_at_price: entry.compare_at_price,
    available,
    featured_image: pictures[0],
    media,
    options_with_values: colors.length ? [{ name: 'Color', position: 1, values: colors.map(colorValue) }] : [],
    metafields: { custom: { protection_rating: { value: rating ?? '' }, fie_status: { value: fie ?? '' } } },
    variants: entry.variants.map((_, index) => ({ id: id * 100 + index })),
    selected_or_first_available_variant: { id: id * 100, available },
  };
};

export const cardProducts = {
  /** The store's 800N FIE saber glove, on sale, with six photos. */
  sale: cardProduct({ id: 811, handle: 'saber-electric-800n-pro-grip-glove-fie', rating: '800N', fie: 'FIE' }),
  /**
   * The store's hex nut on sale, in five colors, each with its photo. Yellow comes third here, but its photo is the
   * card's fifth.
   */
  colors: cardProduct({
    id: 816,
    handle: 'hex-nut-aluminum',
    colors: [['Red', '#b91c1c', 0], ['Silver', '#c0c0c0', 1], ['Yellow', '#d4a017', 4], ['Blue', '#1d4ed8', 2], ['Black', '#101012', 3]],
  }),
  /** Our own brand, so no logo: the store's Novus epee mask at full price, 350N, with only its first photo. */
  ownBrand: cardProduct({ id: 812, handle: 'novus-epee-fencing-mask-350n', photos: [0], rating: '350N', fie: 'Non-FIE' }),
  /** The store's Novus pants, sold out with every variant gone. */
  soldOut: cardProduct({ id: 813, handle: 'novus-mens-fencing-pants-350n', available: false, rating: '350N' }),
  /** A single-variant product quick add puts straight in the cart: the store's chest protector straps. */
  single: cardProduct({ id: 814, handle: 'mens-chest-protector-straps' }),
  /** A name long enough to need two lines, and another brand's logo: the store's ASICS shoe, with a photo in White/Black only. */
  longName: cardProduct({
    id: 815,
    handle: 'asics-mens-gel-rocket-12-volleyball-shoe',
    colors: [['White/Black', '#ffffff', 0], ['Black/Gunmetal', '#2b2d31'], ['White/Grey', '#d1d5db'], ['Blue/White', '#1d4ed8']],
  }),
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
  hand: (on = []) => listFilter('Hand', 'filter.v.option.hand-orientation', [['Left-handed', 9], ['Right-handed', 41]].map(([l, c]) => [l, c, { active: on.includes(l) }])),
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
export const collectionPage = ({ handle = 'clothing', title = 'Clothing', heading, products: items = Object.values(cardProducts), filters = [], count } = {}) => ({
  id: 9001,
  handle,
  title,
  metafields: { custom: heading ? { page_heading: { value: heading } } : {} },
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
      // The store's chest and height illustration.
      image: metaobjects.measurement_guide.body.image,
      alt_text: { value: 'Where to measure your chest' },
    },
  },
  fit_advice: { value: '' },
};

const quickViewSizes = ['XS', 'S', 'M', 'L', 'XL'];
const quickViewHands = ['Right', 'Left'];
// Our Woodinville store, which offers pickup, as Shopify lists it for a variant it stocks.
const woodinville = {
  available: true,
  pick_up_enabled: true,
  pick_up_time: 'Usually ready in 1 hour',
  location: {
    name: 'Woodinville',
    address: { address1: '17190 128th Pl NE', city: 'Woodinville', province_code: 'WA', zip: '98072', country: 'United States' },
  },
};
// The store's photos of its Novus underarm protector.
const protectorPhotos = squarePhotos('novus-fencing-underarm-protector-350n').map((photo, index) => ({ ...photo, id: 9100 + index, media_type: 'image', preview_image: photo }));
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
 * The product quick view shows, as `sections/product-quick-view.liquid` sees it: sizes in both hands, the store's three
 * photos, a rating and a size chart. With a variant id it's that variant's page, as `?variant=` gives it; without one nothing is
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
    featured_image: protectorPhotos[0],
    media: protectorPhotos,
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

/**
 * A store product the buy box's modules offer with the main one, at its lowest price: a variant for each mix of
 * `options`, given as `[name, values]` pairs in the store's order, or a single default variant without any. `options`
 * are the store's unless given. The first option changes fastest from one variant to the next. `soldOut` lists
 * variant titles that are out of stock, such as Left / XS.
 */
const buyBoxProduct = ({ id, handle, options: given, soldOut = [] }) => {
  const entry = storeProduct(handle);
  const { title, price } = entry;
  const options = given ?? (entry.has_only_default_variant ? [] : entry.options_with_values.map((option) => [option.name, option.values.map((value) => value.name)]));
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
    url: entry.url,
    available: true,
    featured_image: squarePhotos(handle)[0],
    has_only_default_variant: options.length === 0,
    options: options.length > 0 ? options.map(([name]) => name) : ['Title'],
    options_with_values: options.map(([name, values], index) => ({ name, position: index + 1, values: values.map((value) => ({ name: value })) })),
    variants,
    selected_or_first_available_variant: variants.find((variant) => variant.available),
  };
};

/**
 * The shop's bundle offers, as Merchant Kit copies them into custom.bundle_offers: one that covers the
 * product with this id, Buy 3 to save 10%, 5 to save 15% and 10 to save 20%, counting a product's variants together
 * so Mix and match is allowed, or as changed.
 */
export const bundleShop = (productId, changes = {}) => ({
  currency: 'USD',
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
            popularQuantity: null,
            packs: [
              { quantity: 3, percent: 10 },
              { quantity: 5, percent: 15 },
              { quantity: 10, percent: 20 },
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

/**
 * Complete the kit's pieces for the product page story: the store's Novus jacket and pants, in the main product's
 * sizes, which stand in for the store's.
 */
export const kitPieces = [
  buyBoxProduct({
    id: 9401,
    handle: 'novus-mens-fencing-jacket-350n',
    options: [
      ['Hand', quickViewHands],
      ['Size', quickViewSizes],
    ],
    soldOut: ['Left / XS'],
  }),
  buyBoxProduct({ id: 9402, handle: 'novus-mens-fencing-pants-350n', options: [['Size', quickViewSizes]] }),
];

/**
 * Add to your order's extras for the product page story, from the store: chest protector straps with one variant,
 * socks in sizes, and a glove whose hand follows the protector's while its sizes are its own.
 */
export const addOnProducts = [
  buyBoxProduct({ id: 9411, handle: 'mens-chest-protector-straps' }),
  buyBoxProduct({ id: 9412, handle: 'standard-socks' }),
  buyBoxProduct({ id: 9413, handle: '3-weapon-washable-pro-grip-glove' }),
];

/**
 * The product page's product: the quick view's, with a low-stock variant. Size M right-handed has its own photo, the
 * third. It's in the same collections as the store's own Novus underarm protector, which its breadcrumbs follow down
 * the main menu.
 *
 * @param {number} [variantId]
 */
export const productPageProduct = (variantId) => {
  const product = quickViewProduct(variantId);
  const variants = product.variants.map((variant) => {
    if (variant.id === 9202) return { ...variant, inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 2 };
    if (variant.id === 9204) return { ...variant, featured_media: protectorPhotos[2] };
    return variant;
  });
  const find = (variant) => variant && variants.find((candidate) => candidate.id === variant.id);
  return {
    ...product,
    collections: productCollections('novus-fencing-underarm-protector-350n'),
    featured_image: protectorPhotos[0],
    media: protectorPhotos,
    variants,
    selected_variant: find(product.selected_variant) ?? null,
    selected_or_first_available_variant: find(product.selected_or_first_available_variant),
  };
};

const giftCardQuestions = [
  question('When does the email arrive?', 'Right after checkout. If you pick a send date, it arrives that day instead, up to 90 days ahead.'),
  question('Does it expire?', 'No, it never expires.'),
  question('Does it count toward free gifts?', 'No, since free gifts ship with an order.'),
];

/**
 * The store's gift card in its four amounts, with `amount` (in cents) chosen. Shopify names its option Denominations.
 * It's emailed, so no variant ships, and it has no photos. It links the Journal's three latest articles, which its page
 * shows as Gift ideas for fencers.
 */
export const giftCardProduct = (amount = 5000) => {
  const variants = [2500, 5000, 10000, 20000].map((price, index) => {
    const title = `$${price / 100}`;
    return { id: 9601 + index, title, options: [title], option1: title, available: true, price, compare_at_price: null, requires_shipping: false };
  });
  const current = variants.find((variant) => variant.price === amount) ?? variants[0];
  const values = variants.map((variant) => ({
    id: variant.id + 10,
    name: variant.title,
    selected: variant === current,
    available: true,
    swatch: null,
    toString: () => variant.title,
  }));
  return {
    id: 9600,
    handle: 'fencing-club-gift-card',
    title: 'Gift card',
    vendor: 'Fencing Club',
    url: '/products/fencing-club-gift-card',
    'gift_card?': true,
    description: '<p>A Fencing Club gift card, emailed with a code to use online.</p>',
    price: 2500,
    compare_at_price: null,
    available: true,
    featured_image: null,
    media: [],
    has_only_default_variant: false,
    options_with_values: [{ name: 'Denominations', position: 1, values }],
    variants,
    selected_variant: current,
    selected_or_first_available_variant: current,
    metafields: {
      custom: {
        subtitle: { value: 'Let them pick their own blade, mask or jacket. It comes by email, so there’s nothing to ship.' },
        questions: { value: giftCardQuestions },
        articles: { value: blogs.journal.articles.slice(0, 3) },
      },
    },
  };
};

/**
 * A $50 gift card as its own page reads it, the Pen's Recipient page: sent as a gift to Sam Lee with a message, with
 * nothing spent, no expiry date and an Apple Wallet pass. `changes` replace its fields, such as `{ balance: 3250 }`
 * for a card that's partly spent. Amounts are in cents.
 */
export const giftCard = (changes = {}) => ({
  balance: 5000,
  initial_value: 5000,
  code: 'GZ7K4MPX9QTRWH2D',
  last_four_characters: 'wh2d',
  enabled: true,
  expired: false,
  expires_on: null,
  message: 'Happy birthday! See you at the club.',
  pass_url: '/gift_cards/1/pass',
  recipient: { name: 'Sam Lee', nickname: 'Sam', email: 'sam@example.com' },
  url: '/gift_cards/1',
  ...changes,
});

// The store's photos of its Novus jacket: front, back, a fencer wearing it, the collar, a team in it and the side.
const jacketPhotos = storeProduct('novus-mens-fencing-jacket-350n').images;
const feature = (photo, heading, text) => ({ image: { value: { ...photo, alt: '' } }, heading: { value: heading }, text: { value: text } });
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

/**
 * A review photo in Judge.me's sizes, from one of the store's photos: the theme shows the compact one and opens the
 * huge one. Review photos crop to fill their tiles, so they can be any shape.
 */
export const reviewPicture = (photo) => ({ compact: `${photo.src}&width=176`, huge: `${photo.src}&width=1600`, original: photo.src });
/** The store's Novus jacket photos as review photos, for reviews of the jacket. */
export const jacketPictures = jacketPhotos.map(reviewPicture);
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
  pictures_urls: photos,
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
      photos: [2, 0, 1, 3, 5].map((index) => jacketPictures[index]),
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
      photos: [jacketPictures[5]],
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
  { verified: false, photos: [4, 0, 3].map((index) => jacketPictures[index]) },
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
  options_with_values: [
    { name: 'Size', values: [{ name: '44' }, { name: '46' }, { name: '48' }, { name: '50' }] },
    { name: 'Hand', values: [{ name: 'Right' }, { name: 'Left' }] },
  ],
  // Weights in grams, which differ by size; the last variant has none. The first is the one shown.
  variants: [
    { id: 701, weight: 600, options: ['44', 'Right'] },
    { id: 702, weight: 625, options: ['46', 'Right'] },
    { id: 703, weight: 650, options: ['48', 'Right'] },
    { id: 704, weight: 0, options: ['50', 'Right'] },
  ],
  selected_or_first_available_variant: { id: 701, weight: 600, options: ['44', 'Right'] },
  media: [0, 2].map((index) => ({ ...jacketPhotos[index], media_type: 'image' })),
  metafields: {
    custom: {
      protection_rating: { value: '350N' },
      fie_status: { value: 'Non-FIE' },
      weapon: { value: ['Foil', 'Epee', 'Saber'] },
      specs: { value: [{ label: { value: 'Closure' }, value: { value: 'Back zip with collar strap' } }] },
      features: {
        value: [
          feature(jacketPhotos[2], 'Four-way stretch', 'Moves with every lunge and recovery, so the jacket never pulls.'),
          feature(jacketPhotos[1], 'Back zip', 'A smooth front with nothing to catch a blade.'),
          feature(jacketPhotos[3], 'Soft lined collar', 'Comfortable against your neck under a mask bib.'),
          feature(jacketPhotos[0], '350N protection', 'Meets EN 13567 Level 1 for club training and domestic events.'),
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
  { id: 'disclosures', type: '_product-disclosures', settings: {} },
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

/**
 * A cart line for one of the store's products at its lowest price, with its first square photo. `options` are the
 * variant's `[name, value]` pairs.
 */
const cartLine = (index, { handle, options = [], quantity = 1, components = [] }) => {
  const { title, price, compare_at_price: compareAt } = storeProduct(handle);
  return {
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
    image: { ...squarePhotos(handle)[0], alt: '' },
    options_with_values: options.map(([name, value]) => ({ name, value })),
    original_line_price: price * quantity,
    final_line_price: price * quantity,
    item_components: components,
    instructions: { can_update_quantity: true, can_remove: true },
  };
};

const kitPart = (title, variant, quantity = 1) => ({ quantity, product: { title, has_only_default_variant: false }, variant: { title: variant } });

/**
 * The store's Novus jacket and pro-grip gloves, both on sale, and its kids training kit with the epee, mask and vest
 * it holds: $199.80.
 */
export const cartLines = [
  cartLine(0, { handle: 'novus-mens-fencing-jacket-350n', options: [['Hand Orientation', 'Right'], ['Size', '48']] }),
  cartLine(1, {
    handle: 'kids-plastic-training-epee-kit',
    options: [['Color', 'Red']],
    components: [kitPart('Kids Plastic Training Epee', 'Red'), kitPart('Kids Plastic Training Mask', 'Red'), kitPart('Kids Plastic Training Vest', 'Red')],
  }),
  cartLine(2, { handle: '3-weapon-washable-pro-grip-glove', options: [['Hand Orientation', 'Right'], ['Size', '8']], quantity: 2 }),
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
