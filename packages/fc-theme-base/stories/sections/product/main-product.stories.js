import { expect, fireEvent, waitFor, within } from 'storybook/test';
import { addOnProducts, bundleShop, kitPieces, productPageProduct } from '../../fixtures.js';
import { loadModule, loadScript, loadStylesheet, section, shop } from '../../liquid.js';
import { product as storeProduct } from '../../store.js';
import { templateSection, templateSectionBlocks } from '../../templates.js';

// A US shopper paying in dollars, so the ships line gives arrival dates. The trust signals are Merchant Kit's, from
// `stories/merchant-kit.json`.
const store = {
  shop: { currency: 'USD', permanent_domain: 'example.myshopify.com', metafields: shop.metafields },
  cart: { currency: { iso_code: 'USD', symbol: '$' } },
  localization: { country: { iso_code: 'US' } },
};

// The buy box's theme blocks as the product template orders them, each with the blocks it holds.
const templateBlocks = templateSectionBlocks('product', 'main');
// The buy box's blocks for the story being shown, in its order, so a variant it loads keeps them.
let buyBox = templateBlocks;

/** The buy buttons block with more lines at the end of the stock and trust lines under it. */
const withLines = (buttons, lines) => ({
  ...buttons,
  static_blocks: buttons.static_blocks.map((list) => ({ ...list, blocks: [...list.blocks, ...lines] })),
});

// The product's buy box module fields, which the story being shown sets, so a variant it loads keeps them.
let moduleFields = {};
// Whether the story being shown has a bundle offer for the product, so a variant it loads keeps it.
let bundled = false;
// Whether the story being shown sells the protector in right hand only, so a variant it loads keeps that.
let rightHandOnly = false;
// Whether the story being shown has size M on sale, so a variant it loads keeps that.
let mOnSale = false;
// The store product the story being shown puts on the page in the protector's place, by handle, if any.
let storeHandle = null;
// Whether the story being shown has Show buy bar on scroll on, so a variant it loads keeps it.
let buyBarOn = true;
// Whether the story being shown gives the protector a 3D model, so a variant it loads keeps it.
let hasModel = false;
// Whether the story being shown sells the protector through a B2B catalog's quantity rules, so a variant it loads keeps them.
let quantityRules = false;
// Whether the story being shown takes the protector's photos away, so a variant it loads has none either.
let noPhotos = false;

/** The protector before it has any photos. */
const withoutPhotos = (product) => {
  const variants = product.variants.map((variant) => ({ ...variant, featured_media: null, featured_image: null, image: null }));
  const find = (variant) => variant && variants.find((candidate) => candidate.id === variant.id);
  return {
    ...product,
    media: [],
    images: [],
    featured_image: null,
    featured_media: null,
    variants,
    selected_variant: find(product.selected_variant) ?? null,
    selected_or_first_available_variant: find(product.selected_or_first_available_variant),
  };
};

/** The protector as a B2B buyer's catalog sets it: 10 to 100 in fives, $2 off each from 25 and $4 off from 50. */
const withQuantityRules = (product) => {
  const variants = product.variants.map((variant) => ({
    ...variant,
    quantity_rule: { min: 10, max: 100, increment: 5 },
    quantity_price_breaks: [
      { minimum_quantity: 25, price: variant.price - 200 },
      { minimum_quantity: 50, price: variant.price - 400 },
    ],
  }));
  const find = (variant) => variant && variants.find((candidate) => candidate.id === variant.id);
  return { ...product, variants, selected_variant: find(product.selected_variant) ?? null, selected_or_first_available_variant: find(product.selected_or_first_available_variant) };
};

/** The protector with a 3D model third among its photos, posed as its first photo, as Shopify gives a model. */
const withModel = (product) => {
  const model = {
    id: 9190,
    media_type: 'model',
    alt: '3D model of the underarm protector',
    preview_image: product.media[0].preview_image,
    sources: [{ format: 'glb', mime_type: 'model/gltf-binary', url: 'https://example.com/underarm-protector.glb' }],
  };
  return { ...product, media: [...product.media.slice(0, 2), model, ...product.media.slice(2)] };
};

/**
 * Shopify XR as a phone with or without AR has it: it takes `data-shopify-xr-hidden` off View in your space only where
 * the phone can show the model in AR.
 */
const shopifyXR = (ar) => () => {
  window.Shopify ??= {};
  window.Shopify.loadFeatures = (features) => {
    for (const feature of features.filter(({ name }) => name === 'shopify-xr')) {
      window.ShopifyXR = {
        addModels: () => {},
        setupXRElements: () => {
          for (const button of ar ? document.querySelectorAll('[data-shopify-xr]') : []) button.removeAttribute('data-shopify-xr-hidden');
        },
      };
      feature.onLoad();
    }
  };
};

/** The protector in right hand only: its Hand option has one value. */
const inRightHandOnly = (product) => {
  const variants = product.variants.filter((variant) => variant.options[0] === 'Right');
  const find = (variant) => variant && variants.find((candidate) => candidate.id === variant.id);
  return {
    ...product,
    variants,
    options_with_values: product.options_with_values.map((option) => (option.position === 1 ? { ...option, values: option.values.filter((value) => value.name === 'Right') } : option)),
    selected_variant: find(product.selected_variant) ?? null,
    selected_or_first_available_variant: find(product.selected_or_first_available_variant) ?? variants[0],
  };
};

/** The protector with size M on sale, $21.95 down from $24.95. */
const withMOnSale = (product) => {
  const variants = product.variants.map((variant) => (variant.options[1] === 'M' ? { ...variant, compare_at_price: 2495 } : variant));
  const find = (variant) => variant && variants.find((candidate) => candidate.id === variant.id);
  return { ...product, variants, selected_variant: find(product.selected_variant) ?? null, selected_or_first_available_variant: find(product.selected_or_first_available_variant) };
};

// The shop with a bundle offer that covers the product, keeping Merchant Kit's trust signals.
const withBundles = (productId) => {
  const bundles = bundleShop(productId);
  return { ...store.shop, ...bundles, metafields: { ...store.shop.metafields, ...bundles.metafields } };
};

const renderSection = (variantId) => {
  if (storeHandle) return section('main-product', { blocks: buyBox, variables: { product: storeProduct(storeHandle) }, globals: store })({});
  let product = rightHandOnly ? inRightHandOnly(productPageProduct(variantId)) : productPageProduct(variantId);
  if (mOnSale) product = withMOnSale(product);
  if (hasModel) product = withModel(product);
  if (quantityRules) product = withQuantityRules(product);
  if (noPhotos) product = withoutPhotos(product);
  const custom = { ...product.metafields.custom, ...moduleFields };
  return section('main-product', {
    blocks: buyBox,
    variables: { product: { ...product, metafields: { ...product.metafields, custom } } },
    globals: bundled ? { ...store, shop: withBundles(product.id) } : store,
  })({ restock_form: true, sticky_bar: buyBarOn });
};

// Back-in-stock signups the stories sent to Merchant Kit's app proxy: the email `fail@example.com` gets an error.
const signups = [];
// The lines each add to the cart asked for. The cart never answers, so the button keeps showing its progress.
const cartAdds = [];

/** Answers `product-options` as the store would, by rendering the section again for the `?variant=` asked for. */
const serveVariants = () => {
  if (window.productPageStoryFetch) return;
  window.productPageStoryFetch = true;
  // layout/theme.liquid sets the store's routes on every page.
  window.routes ??= { cart_add_url: '/cart/add', cart_url: '/cart' };
  const storeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.pathname === '/apps/merchant-kit/restock') {
      const body = JSON.parse(init.body);
      signups.push(body);
      const failed = body.email === 'fail@example.com';
      return Response.json(failed ? { error: 'unavailable' } : { ok: true }, { status: failed ? 503 : 200 });
    }
    if (url.pathname === '/cart/add') {
      const items = init.body.getAll('items[][id]').map((id, index) => [Number(id), Number(init.body.getAll('items[][quantity]')[index])]);
      cartAdds.push(items.length ? items : [[Number(init.body.get('id')), Number(init.body.get('quantity'))]]);
      return new Promise(() => {});
    }
    if (url.searchParams.get('section_id') !== 'story' || !url.pathname.startsWith('/products/')) return storeFetch(input, init);
    return new Response(renderSection(Number(url.searchParams.get('variant'))), { headers: { 'Content-Type': 'text/html' } });
  };
};

const buyBar = (canvasElement) => canvasElement.querySelector('[data-product-sticky]');

/**
 * `sections/main-product.liquid`: the product page's photos beside the buy box, whose parts are theme blocks. Every
 * option starts on the first variant in stock, as in Dawn; picking another loads that variant's price, stock and
 * buttons, and brings its photo to the front. The ships line counts down to the day's cutoff. Photos open the photo
 * viewer, Size guide opens the size chart drawer, and the buy bar takes over once Add to cart scrolls away. The tall
 * space after the section is there to scroll into.
 */
export default {
  title: 'Sections/Product/Main product',
  parameters: { layout: 'fullscreen' },
  // The section's own stylesheet tag loads as it renders, so the play tests could start before its styles apply.
  loaders: [
    loadStylesheet('section-main-product.css'),
    loadScript('product-form.js'),
    loadScript('ui-drawer.js'),
    loadStylesheet('component-photo-viewer.css'),
    loadModule('photo-gallery.js'),
    loadModule('photo-viewer.js'),
    loadModule('product-options.js'),
    loadModule('product-page.js'),
    loadModule('product-restock.js'),
    loadModule('product-modules.js'),
    loadModule('product-model.js'),
    loadScript('ui-select.js'),
    serveVariants,
  ],
  // Room below the section lets the buy bar's story scroll past the buy row; the theme hides empty divs, so the
  // space holds a non-breaking space. The product page story renders the section without it.
  render: ({ variant, module, sold_with, order = null, added = [], lines = [], bundle = false, right_hand_only = false, m_on_sale = false, store_product = null, buy_bar = true, model = false, quantity_rules = false, no_photos = false, spacer = true }) => {
    storeHandle = store_product;
    quantityRules = quantity_rules;
    noPhotos = no_photos;
    hasModel = model;
    buyBarOn = buy_bar;
    rightHandOnly = right_hand_only;
    mOnSale = m_on_sale;
    // `order` lists the template's blocks by id; `added` are blocks a merchant added, placed by their own ids in it.
    buyBox = order ? order.map((id) => templateBlocks.find((block) => block.id === id) ?? added.find((block) => block.id === id)) : templateBlocks;
    if (lines.length) buyBox = buyBox.map((block) => (block.id === 'buy_buttons' ? withLines(block, lines) : block));
    bundled = bundle;
    moduleFields = {
      ...(module && { buy_box_module: { value: module } }),
      ...(sold_with && { sold_with: { value: sold_with } }),
    };
    const room = spacer ? '<div style="height: 150vh" aria-hidden="true">&nbsp;</div>' : '';
    return `${renderSection(variant)}${room}`;
  },
  args: { variant: undefined, module: undefined, sold_with: undefined, order: null, added: [], lines: [], bundle: false, right_hand_only: false, m_on_sale: false, store_product: null, buy_bar: true, model: false, quantity_rules: false, no_photos: false },
};

/** The lines under the buy buttons. A Trust signals block's wrapper holds a list of its own, so it isn't one. */
const trustLines = (canvas) =>
  canvas.getAllByRole('listitem').filter((item) => item.closest('.product-page__trust') && !item.querySelector('.trust-signals'));

/**
 * As `templates/product.json` sets it up, on size M: the shipping note under the price, the trust signals set to
 * Product pages in Merchant Kit under the buy box, and back-in-stock signups.
 */
export const Default = {
  render: templateSection('product', 'main-product', { variables: { product: productPageProduct(9204) }, globals: store }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Novus Underarm Protector 350N' })).toBeVisible();
    await expect(canvas.getByRole('group', { name: 'Size M' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /^Add to cart/ })).toBeVisible();
    await expect(canvas.getByText(/calculated at checkout/)).toHaveTextContent('Shipping calculated at checkout');
    await expect(canvas.queryByText('Unit price')).toBeNull();
    await expect(canvas.queryByText('Volume pricing')).toBeNull();
    await expect(canvas.getByText('Free 30-day returns')).toBeVisible();
    await expect(canvas.getByText('Prepaid label on US returns')).toBeVisible();
  },
};

export const PickASize = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Novus Underarm Protector 350N' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all FWF' })).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'Rated 4.8 out of 5' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: '126 reviews' })).toHaveAttribute('href', '#product-reviews');

    // Every option starts on the first variant in stock, as in Dawn, so Buy it now is there from the start.
    await expect(canvas.getByRole('group', { name: 'Hand Right' })).toBeVisible();
    await expect(canvas.getByRole('group', { name: 'Size XS' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Buy it now' })).toBeVisible();
    await expect(canvas.getByText('No pickup or local delivery in size XS')).toBeVisible();

    // Picking a size loads that variant, keeps the choice and brings its photo to the front.
    await userEvent.click(canvas.getByRole('radio', { name: 'M' }));
    await waitFor(() => expect(canvas.getByRole('group', { name: 'Size M' })).toBeVisible());
    await expect(canvas.getByRole('radio', { name: 'M' })).toBeChecked();
    await expect(canvas.getByText('In stock in Woodinville, WA')).toBeVisible();
    await expect(canvas.getByText('Pick up in Woodinville')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Buy it now' })).toBeVisible();
    const photos = within(canvas.getByRole('list', { name: 'Photos' }));
    await expect(photos.getAllByRole('button')[0]).toHaveAccessibleName('Open photo 3 of 3');
  },
};

/** An option with only one value, such as a protector sold in right hand only, has no picker; picking a size still finds its variant. */
export const OneValueOption = {
  args: { right_hand_only: true },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole('group', { name: /^Hand/ })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: 'M' }));
    await waitFor(() => expect(canvas.getByRole('group', { name: 'Size M' })).toBeVisible());
    await expect(canvas.getByText('In stock in Woodinville, WA')).toBeVisible();
  },
};

/** On sale, the photos show how much the chosen variant saves, as product cards do. A size not on sale shows none. */
export const OnSale = {
  args: { variant: 9204, m_on_sale: true },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText('12% off')).toBeVisible();
    await userEvent.click(canvas.getByRole('radio', { name: 'S' }));
    await waitFor(() => expect(canvas.getByRole('group', { name: 'Size S' })).toBeVisible());
    await expect(canvas.queryByText('12% off')).toBeNull();
  },
};

/** A product with a unit price, as the store's floor cable wire has, shows it under the price, above the shipping note. */
export const UnitPrice = {
  args: { store_product: 'body-cord-and-floor-cable-wire' },
  play: async ({ canvas }) => {
    const unitPrice = canvas.getByText('Unit price').parentElement;
    await expect(unitPrice).toHaveTextContent('Unit price$1.00/ft');
    const shipping = canvas.getByText(/calculated at checkout/);
    await expect(unitPrice.compareDocumentPosition(shipping) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

/**
 * A B2B buyer whose catalog sets quantity rules: the quantity starts at the minimum and steps by the increment, and the
 * rules and volume pricing show under the buy row.
 */
export const QuantityRules = {
  args: { quantity_rules: true },
  play: async ({ canvas, userEvent }) => {
    const quantity = canvas.getAllByRole('spinbutton', { name: /^Quantity/ })[0];
    await expect(quantity).toHaveValue(10);
    await userEvent.click(canvas.getAllByRole('button', { name: /^Increase quantity/ })[0]);
    await expect(quantity).toHaveValue(15);
    await expect(canvas.getByText('Minimum of 10, increments of 5, maximum of 100')).toBeVisible();
    const breaks = within(canvas.getByRole('list', { name: 'Volume pricing' })).getAllByRole('listitem');
    await expect(breaks.map((item) => item.textContent.replace(/\s+/g, ' ').trim())).toEqual(['10+ $21.95 each', '25+ $19.95 each', '50+ $17.95 each']);
  },
};

/** A product without photos keeps the gallery's place with one placeholder tile, and the buy box works as usual. */
export const NoPhotos = {
  args: { no_photos: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Novus Underarm Protector 350N' })).toBeVisible();
    await expect(canvas.queryByRole('list', { name: 'Photos' })).toBeNull();
    await expect(canvas.queryByRole('button', { name: /^View all/ })).toBeNull();
    await expect(canvas.getAllByRole('button', { name: /^Add to cart/ })[0]).toBeEnabled();
  },
};

export const LowStock = {
  args: { variant: 9202 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Only 2 left in size S')).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: 'Add to cart' })[0]).toBeEnabled();
  },
};

export const PartnerWarehouse = {
  args: { variant: 9206 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('In stock at our partner warehouse')).toBeVisible();
    // Under the buttons, the stock line leads the ships row, pickup and the trust signals. US shoppers see partner
    // stock's arrival dates, which allow for its dispatch. The store doesn't have the size, so there's no pickup or
    // local delivery.
    const [stock, ships, pickup, returns] = trustLines(canvas);
    await expect(stock).toHaveTextContent('In stock at our partner warehouse');
    await expect(canvas.getAllByRole('button', { name: 'Add to cart' })[0].compareDocumentPosition(stock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(ships).toHaveTextContent(/^Arrives \w{3} \d+ to \w{3} \d+$/);
    await expect(pickup).toHaveTextContent('No pickup or local delivery in size L');
    await expect(returns).toHaveTextContent(/^Free 30-day returns\s*Prepaid label on US returns$/);
  },
};

export const SoldOut = {
  args: { variant: 9208 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Size XL is sold out')).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: 'Sold out' })[0]).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.queryByRole('button', { name: 'Buy it now' })).toBeNull();
    await expect(canvas.getByText('Email me when size XL is back')).toBeVisible();
    await expect(canvas.getByText('We’ll send one email when it’s back.')).toBeVisible();
  },
};

export const BackInStockSignup = {
  args: { variant: 9208 },
  play: async ({ canvas, userEvent }) => {
    // An earlier story may have left another variant in the address, which the form refuses to sign up for.
    const address = new URL(window.location.href);
    address.searchParams.delete('variant');
    window.history.replaceState(window.history.state, '', address);
    const email = canvas.getByRole('textbox', { name: 'Email' });
    const notify = canvas.getByRole('button', { name: 'Notify me' });

    await userEvent.click(notify);
    await expect(canvas.getByRole('status')).toHaveTextContent('Enter a valid email.');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveFocus();

    await userEvent.type(email, 'fail@example.com');
    await userEvent.click(notify);
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('We couldn’t sign you up. Try again.'));

    await userEvent.clear(email);
    await userEvent.type(email, 'fencer@example.com');
    await userEvent.click(notify);
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Thanks. We’ll email you when it’s back.'));
    await expect(canvas.queryByRole('textbox', { name: 'Email' })).toBeNull();
    await expect(signups.at(-1)).toEqual({ product_id: '9001', variant_id: '9208', email: 'fencer@example.com', country: 'US', host: window.location.hostname, root: '/' });
  },
};

/** A piece has a picker for each option, and picking a size that's sold out in the chosen hand moves to a hand in stock. */
/** The kit's pants, on sale in L. */
const kitOnSale = kitPieces.map((piece) =>
  piece.id === 9402
    ? { ...piece, variants: piece.variants.map((variant) => (variant.options.includes('L') ? { ...variant, compare_at_price: 6000 } : variant)) }
    : piece,
);

export const CompleteTheKit = {
  args: { variant: 9204, module: 'Complete the kit', sold_with: kitOnSale, m_on_sale: true },
  play: async ({ canvas, userEvent }) => {
    const kit = within(canvas.getByRole('list', { name: 'Complete the kit' }));
    // The kit lists the other pieces, none ticked and without pickers, and its button is off until one is.
    await expect(kit.getAllByRole('listitem')).toHaveLength(2);
    await expect(kit.queryByText('Novus Underarm Protector 350N')).toBeNull();
    await expect(kit.getByRole('checkbox', { name: 'Novus Mens Jacket 350N' })).not.toBeChecked();
    await expect(kit.getByRole('checkbox', { name: 'Novus Mens Pants 350N' })).not.toBeChecked();
    await expect(kit.queryAllByRole('combobox')).toHaveLength(0);
    const add = within(canvas.getByRole('list', { name: 'Complete the kit' }).closest('product-kit')).getByRole('button');
    await expect(add).toBeDisabled();

    // Ticking a piece shows its pickers, in the size picked here, and the button counts it.
    await userEvent.click(kit.getByRole('checkbox', { name: 'Novus Mens Jacket 350N' }));
    await expect(kit.getByRole('combobox', { name: /^Size for Novus Mens Jacket 350N/ })).toHaveTextContent('Size M');
    await expect(kit.getByRole('combobox', { name: /^Hand for Novus Mens Jacket 350N/ })).toHaveTextContent('Hand Right');
    await expect(add).toHaveAccessibleName('Add 1 to cart');
    await userEvent.click(kit.getByRole('checkbox', { name: 'Novus Mens Pants 350N' }));
    await expect(kit.getByRole('combobox', { name: /^Size for Novus Mens Pants 350N/ })).toHaveTextContent('Size M');
    await expect(add).toHaveAccessibleName('Add 2 to cart');

    // The pickers follow the store's option order, Hand then Size. XS is sold out left-handed, so with XS picked,
    // picking Left moves the jacket to S, and XS can't be picked while Left is.
    const jacket = within(kit.getAllByRole('listitem')[0]);
    await expect(jacket.getAllByRole('combobox')[0]).toHaveAccessibleName(/^Hand for Novus Mens Jacket 350N/);
    await userEvent.click(jacket.getByRole('combobox', { name: /^Size for/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'XS' }));
    await userEvent.click(jacket.getByRole('combobox', { name: /^Hand for/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'Left' }));
    await expect(jacket.getByRole('combobox', { name: /^Size for/ })).toHaveTextContent('Size S');
    await userEvent.click(jacket.getByRole('combobox', { name: /^Size for/ }));
    await expect(canvas.getByRole('option', { name: 'XS' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(jacket.getByRole('combobox', { name: /^Hand for/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'Right' }));
    await userEvent.click(jacket.getByRole('combobox', { name: /^Size for/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'XS' }));
    await expect(jacket.getByRole('combobox', { name: /^Hand for/ })).toHaveTextContent('Hand Right');

    // A piece's price follows its size, sale price and all: the pants are on sale in L.
    const pants = within(kit.getAllByRole('listitem')[1]);
    await expect(pants.queryByText('$60.00')).toBeNull();
    await userEvent.click(kit.getByRole('combobox', { name: /^Size for Novus Mens Pants 350N/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'L' }));
    await expect(pants.getByText('$60.00')).toBeVisible();

    // The kit's button adds the ticked pieces alone, in the options chosen, in one go, and shows its progress.
    await userEvent.click(add);
    await waitFor(() => expect(cartAdds.at(-1)).toEqual([[94010, 1], [94023, 1]]));
    await expect(add).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.getAllByRole('button', { name: 'Add to cart' })[0]).not.toHaveAttribute('aria-disabled');

    // Unticking a piece hides its pickers again.
    await userEvent.click(kit.getByRole('checkbox', { name: 'Novus Mens Pants 350N' }));
    await expect(pants.queryAllByRole('combobox')).toHaveLength(0);
  },
};

export const AddOns = {
  args: { variant: 9204, module: 'Add to your order', sold_with: addOnProducts },
  play: async ({ canvas, userEvent }) => {
    const extras = within(canvas.getByRole('group', { name: 'Add to your order' }));
    await expect(extras.getByRole('checkbox', { name: 'Mens Chest Protector Straps +$8.95' })).not.toBeChecked();

    // Buy it now buys only this product, so it goes while an extra is ticked and comes back once none is.
    await userEvent.click(extras.getByRole('checkbox', { name: 'Mens Chest Protector Straps +$8.95' }));
    await expect(canvas.queryByRole('button', { name: 'Buy it now' })).not.toBeInTheDocument();
    await userEvent.click(extras.getByRole('checkbox', { name: 'Mens Chest Protector Straps +$8.95' }));
    await expect(canvas.getByRole('button', { name: 'Buy it now' })).toBeVisible();

    // The glove follows the protector's hand, so its rows only ask for its own size.
    await userEvent.click(extras.getByRole('checkbox', { name: '3-Weapon Washable Pro-Grip Glove +$14.95' }));
    await expect(canvas.queryByRole('button', { name: 'Buy it now' })).not.toBeInTheDocument();
    await expect(extras.queryByRole('combobox', { name: /^Hand Orientation for 3-Weapon Washable Pro-Grip Glove/ })).not.toBeInTheDocument();
    await userEvent.click(extras.getByRole('button', { name: 'Add another 3-Weapon Washable Pro-Grip Glove' }));
    await userEvent.click(extras.getByRole('combobox', { name: /^Size for 3-Weapon Washable Pro-Grip Glove, item 2/ }));
    await userEvent.click(canvas.getByRole('option', { name: '8' }));
    await expect(extras.getByRole('checkbox', { name: '3-Weapon Washable Pro-Grip Glove +$29.90' })).toBeChecked();
    await userEvent.click(extras.getByRole('checkbox', { name: 'Mens Chest Protector Straps +$8.95' }));

    // Picking the left hand above keeps the ticks and rows, and the gloves follow it.
    await userEvent.click(canvas.getByRole('radio', { name: 'Left' }));
    await waitFor(() => expect(canvas.getByRole('group', { name: 'Hand Left' })).toBeVisible());
    const kept = within(canvas.getByRole('group', { name: 'Add to your order' }));
    await expect(kept.getByRole('checkbox', { name: 'Mens Chest Protector Straps +$8.95' })).toBeChecked();
    await expect(kept.getByRole('combobox', { name: /^Size for 3-Weapon Washable Pro-Grip Glove, item 2/ })).toHaveTextContent('Size 8');

    // The extras go to the cart with the protector in one add, each glove row its own item, and Add to cart keeps
    // its plain label.
    const add = canvas.getAllByRole('button', { name: 'Add to cart' })[0];
    await userEvent.click(add);
    await waitFor(() => expect(cartAdds.at(-1)).toEqual([[9205, 1], [94110, 1], [94131, 1], [94139, 1]]));
    await expect(add).toHaveAttribute('aria-disabled', 'true');
  },
};

/**
 * Bundle and save, for small parts, when a bundle offer covers the product: picking a pack sets the quantity, and the
 * quantity, which can be any count, picks the biggest pack it reaches.
 */
export const BundleAndSave = {
  args: { variant: 9204, bundle: true },
  play: async ({ canvas, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    const quantity = canvas.getAllByRole('spinbutton', { name: /^Quantity/ })[0];
    await expect(packs.getByRole('radio', { name: /^Buy 1 / })).toBeChecked();
    await userEvent.click(packs.getByRole('radio', { name: /^Buy 5 / }));
    await expect(quantity).toHaveValue(5);
    await userEvent.click(canvas.getAllByRole('button', { name: /^Decrease quantity/ })[0]);
    await expect(packs.getByRole('radio', { name: /^Buy 4 / })).toBeChecked();
    await userEvent.click(canvas.getAllByRole('button', { name: /^Decrease quantity/ })[0]);
    await expect(packs.getByRole('radio', { name: /^Buy 3 / })).toBeChecked();

    // Buy it now buys the pack of one variant, but not Mix and match's rows, so it goes while they show.
    await expect(canvas.getByRole('button', { name: 'Buy it now' })).toBeVisible();
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Mix and match' }));
    await expect(canvas.queryByRole('button', { name: 'Buy it now' })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Mix and match' }));
    await expect(canvas.getByRole('button', { name: 'Buy it now' })).toBeVisible();

    await userEvent.click(canvas.getAllByRole('button', { name: 'Add to cart' })[0]);
    await waitFor(() => expect(cartAdds.at(-1)).toEqual([[9204, 3]]));
  },
};

/**
 * The buy box's blocks go in the order the theme editor sets. Here Bundle and save sits under the buttons and their
 * stock and trust lines, and the pack it picks still sets how many go to the cart.
 */
export const BundleUnderTheButtons = {
  args: {
    variant: 9204,
    bundle: true,
    order: ['head', 'price', 'variant_picker', 'add_ons', 'buy_buttons', 'bundle', 'rewards', 'kit'],
  },
  play: async ({ canvas, userEvent }) => {
    const add = canvas.getAllByRole('button', { name: 'Add to cart' })[0];
    const packs = canvas.getByRole('radiogroup', { name: 'Bundle and save' });
    await expect(add.compareDocumentPosition(packs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.getByText('Free 30-day returns').compareDocumentPosition(packs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(within(packs).getByRole('radio', { name: /^Buy 5 / }));
    await userEvent.click(add);
    await waitFor(() => expect(cartAdds.at(-1)).toEqual([[9204, 5]]));
  },
};

/**
 * Merchants add blocks of their own between the buy box's, such as a link under the buttons. The heading moves as one
 * block, here under the price.
 */
export const MerchantBlocks = {
  args: {
    variant: 9204,
    order: ['price', 'head', 'variant_picker', 'buy_buttons', 'sizing', 'rewards'],
    added: [{ id: 'sizing', type: 'link', settings: { label: 'How our sizes fit', link: '/pages/size-charts', show_arrow: true } }],
  },
  play: async ({ canvas }) => {
    const title = canvas.getByRole('heading', { level: 1, name: 'Novus Underarm Protector 350N' });
    await expect(canvas.getByText(/calculated at checkout/).compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const link = canvas.getByRole('link', { name: 'How our sizes fit' });
    await expect(link).toHaveAttribute('href', '/pages/size-charts');
    await expect(canvas.getByText('Free 30-day returns').compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

/** A trust line added to the list under the buttons, here the free shipping line, joins it as one more line. */
export const FreeShippingLine = {
  args: { variant: 9204, lines: [{ id: 'free_shipping', type: 'trust-line', settings: { content: 'free_shipping', icon: 'truck' } }] },
  play: async ({ canvas }) => {
    const lines = trustLines(canvas);
    await expect(lines).toHaveLength(5);
    await expect(lines[0]).toHaveTextContent('In stock in Woodinville, WA');
    await expect(lines[4]).toHaveTextContent('Free US shipping over $375');
  },
};

/** A size our Woodinville store has gets a pickup row, whose Store details opens the store's address and directions. */
export const StoreDetails = {
  args: { variant: 9204 },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText('Pick up in Woodinville')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Store details' }));
    const drawer = within(await canvas.findByRole('dialog', { name: 'Store details' }));
    await waitFor(() => expect(drawer.getByRole('heading', { name: 'Woodinville' })).toBeVisible());
    await expect(drawer.getByText('Novus Underarm Protector 350N')).toBeVisible();
    await expect(drawer.getByText('Size M')).toBeVisible();
    await expect(drawer.getByText('Pickup available')).toBeVisible();
    await expect(drawer.getByText('Usually ready in 1 hour')).toBeVisible();
    await expect(drawer.getByText('17190 128th Pl NE')).toBeVisible();
    const directions = drawer.getByRole('link', { name: 'Get directions. Opens in a new window.' });
    await expect(directions).toHaveAttribute('href', expect.stringMatching(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=17190/));
    await expect(directions).toHaveAttribute('target', '_blank');
    await userEvent.click(drawer.getByRole('button', { name: 'Close store details' }));
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Store details' })).toHaveFocus());
  },
};

export const Photos = {
  play: async ({ canvas, userEvent }) => {
    // Five photos fit the gallery, so the protector's three need no View all.
    await expect(canvas.queryByRole('button', { name: /^View all/ })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Open photo 2 of 3' }));
    const viewer = within(canvas.getByRole('dialog', { name: 'Photos of Novus Underarm Protector 350N' }));
    await waitFor(() => expect(viewer.getByText('2 of 3')).toBeVisible());
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(viewer.getByText('3 of 3')).toBeVisible());
    await userEvent.click(viewer.getByRole('button', { name: 'Close photos' }));
    await expect(canvas.getByRole('button', { name: 'Open photo 2 of 3' })).toHaveFocus();
  },
};

/**
 * A 3D model sits among the photos with a turn badge and opens in the viewer, which names it from its alt text. A hint
 * shows until the first drag, and the arrow keys move between photos from the model rather than turning it. Desktop
 * has no View in your space, even where Shopify XR finds AR.
 */
export const Model = {
  args: { model: true },
  loaders: [shopifyXR(true)],
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: 'View in your space' })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Open 3D model 3 of 4' }));
    const dialog = canvas.getByRole('dialog', { name: 'Photos of Novus Underarm Protector 350N' });
    const viewer = within(dialog);
    await waitFor(() => expect(viewer.getByText('3 of 4')).toBeVisible());
    await expect(viewer.getByRole('button', { name: 'Show 3D model 3' })).toHaveAttribute('aria-current', 'true');
    const model = dialog.querySelector('model-viewer');
    await expect(model).toHaveAttribute('alt', '3D model of the underarm protector');

    const hint = viewer.getByText('Drag to turn. Scroll to zoom.');
    await expect(hint).toBeVisible();
    await userEvent.pointer([{ keys: '[MouseLeft>]', target: model }, { coords: { x: 60, y: 10 }, target: model }, { keys: '[/MouseLeft]' }]);
    await expect(hint).not.toBeVisible();

    const keysTheModelGot = [];
    model.addEventListener('keydown', (event) => keysTheModelGot.push(event.key));
    fireEvent.keyDown(model, { key: 'ArrowRight' });
    await waitFor(() => expect(viewer.getByText('4 of 4')).toBeVisible());
    await expect(keysTheModelGot).toEqual([]);
    await userEvent.click(viewer.getByRole('button', { name: 'Close photos' }));
    await expect(canvas.getByRole('button', { name: 'Open 3D model 3 of 4' })).toHaveFocus();
  },
};

/** On a phone that can show the model in AR, Shopify XR shows View in your space under the dots. */
export const ModelWithAr = {
  args: { model: true },
  globals: { viewport: { value: 'mobile2' } },
  loaders: [shopifyXR(true)],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Show 3D model 3' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'View in your space' })).toBeVisible();
  },
};

/** A phone that can't show the model in AR has no View in your space. */
export const ModelWithoutAr = {
  args: { model: true },
  globals: { viewport: { value: 'mobile2' } },
  loaders: [shopifyXR(false)],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Show 3D model 3' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'View in your space' })).not.toBeInTheDocument();
  },
};

/** More photos than the gallery fits, as the store's 800N saber glove has, add View all photos, which opens the first. */
export const ManyPhotos = {
  args: { store_product: 'saber-electric-800n-pro-grip-glove-fie' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'View all 6 photos' }));
    const viewer = within(canvas.getByRole('dialog', { name: 'Photos of Saber Electric Pro-Grip Glove 800N (FIE)' }));
    await waitFor(() => expect(viewer.getByText('1 of 6')).toBeVisible());
  },
};

export const SizeGuide = {
  play: async ({ canvas, userEvent }) => {
    const guide = canvas.getByRole('link', { name: 'Size guide' });
    await expect(guide).toHaveAttribute('href', '/pages/size-charts/underarm-protectors');
    await userEvent.click(guide);
    const drawer = canvas.getByRole('dialog', { name: 'Size chart: Underarm protectors' });
    await waitFor(() => expect(drawer).toBeVisible());
    // The chart waits in a template until the drawer first opens.
    await expect(within(drawer).getByRole('table', { name: 'Underarm protectors' })).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Close size chart' }));
    await waitFor(() => expect(guide).toHaveFocus());
  },
};

export const BuyBar = {
  args: { variant: 9204 },
  play: async ({ canvasElement }) => {
    const bar = buyBar(canvasElement);
    window.scrollTo(0, 0);
    await waitFor(() => expect(bar).not.toBeVisible());
    window.scrollTo(0, document.documentElement.scrollHeight);
    await waitFor(() => expect(bar).toBeVisible());
    await expect(within(bar).getByText('Right-handed, size M')).toBeVisible();
    await expect(within(bar).getByRole('button', { name: 'Add to cart' })).toBeVisible();
    window.scrollTo(0, 0);
  },
};

/** With Show buy bar on scroll off, the page has no buy bar, however far it scrolls. */
export const NoBuyBar = {
  args: { variant: 9204, buy_bar: false },
  play: async ({ canvas, canvasElement }) => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await expect(canvasElement.querySelector('[data-product-sticky]')).toBeNull();
    await expect(canvas.getAllByRole('button', { name: 'Add to cart' })).toHaveLength(1);
    window.scrollTo(0, 0);
  },
};

/** On a phone the bar sits along the bottom, where the keyboard opens, so it steps aside while the shopper types. */
export const BuyBarWhileTyping = {
  args: { variant: 9204 },
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvas, canvasElement }) => {
    const bar = buyBar(canvasElement);
    window.scrollTo(0, document.documentElement.scrollHeight);
    await waitFor(() => expect(bar).toBeVisible());
    const quantity = canvas.getAllByRole('spinbutton', { name: /^Quantity/ })[0];
    quantity.focus({ preventScroll: true });
    await waitFor(() => expect(bar).not.toBeVisible());
    quantity.blur();
    await waitFor(() => expect(bar).toBeVisible());
    window.scrollTo(0, 0);
  },
};
