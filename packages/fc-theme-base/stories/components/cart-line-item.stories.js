import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';
import { squarePhotos, product as storeProduct } from '../store.js';

// A Shopify cart line item for one of the store's products, at its lowest price and with its first square photo, with
// the fields cart-line-item.liquid reads.
const line = ({ handle, options = [], quantity = 1, available = true, stock = null, components = [], properties = {} }) => {
  const { title, price, compare_at_price: compareAt, variants } = storeProduct(handle);
  // The unit price is that of the variant at the lowest price.
  const { unit_price: unitPrice, unit_price_measurement: unitPriceMeasurement } = variants.find((variant) => variant.price === price);
  const picture = { ...squarePhotos(handle)[0], alt: '' };
  return lineItem({ title, options, price, compareAt, unitPrice, unitPriceMeasurement, quantity, picture, available, stock, components, properties });
};
const lineItem = ({ title, options, price, compareAt, unitPrice, unitPriceMeasurement, quantity, picture, available, stock, components, properties }) => ({
  key: `${title}:key`,
  quantity,
  url: '#product',
  url_to_remove: '#remove',
  properties,
  product: { title, has_only_default_variant: options.length === 0 },
  variant: {
    id: 1,
    available,
    price,
    compare_at_price: compareAt,
    quantity_price_breaks: [],
    quantity_rule: { min: 1, increment: 1, max: null },
    inventory_management: stock === null ? null : 'shopify',
    inventory_policy: 'deny',
    inventory_quantity: stock,
  },
  image: picture,
  options_with_values: options.map(([name, value]) => ({ name, value })),
  original_line_price: price * quantity,
  final_line_price: price * quantity,
  unit_price: unitPrice,
  unit_price_measurement: unitPriceMeasurement,
  item_components: components,
  instructions: { can_update_quantity: true, can_remove: true },
});
const component = (title, variant, quantity = 1) => ({ quantity, product: { title, has_only_default_variant: !variant }, variant: { title: variant || 'Default Title' } });

/**
 * `snippets/cart-line-item.liquid`: one product row, drawn the same way in the cart flyout and on the cart page. The
 * row sits in the cart page's container, without its page spacing, for the cart's type and paragraph spacing.
 */
export default {
  title: 'Components/Cart line item',
  render: (args) =>
    `<div class="fc-cart-page" style="max-width: 56rem; margin: 0; padding: 0"><ul class="fc-lines" role="list">${snippet('cart-line-item', { stylesheets: ['cart-experience.css'] })(args)}</ul></div>`,
  args: {
    context: 'drawer',
    item: line({ handle: 'novus-mens-fencing-jacket-350n', options: [['Hand Orientation', 'Right'], ['Size', '48']] }),
  },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Novus Mens Jacket 350N' })).toHaveAttribute('href', '#product');
    await expect(canvas.getByText('Right, 48')).toBeVisible();
    await expect(canvas.getByText('$74.00')).toBeVisible();
    await expect(canvas.getByText('$69.95')).toBeVisible();
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for Novus Mens Jacket 350N' })).toHaveValue(1);
    await expect(canvas.getByRole('link', { name: 'Remove Novus Mens Jacket 350N' })).toHaveAttribute('href', '#remove');
    await expect(canvas.queryByText('Unit price')).toBeNull();
  },
};

/** The store's floor cable wire, sold by the foot: 25 feet, with the price per foot under the name. */
export const UnitPrice = {
  args: { item: line({ handle: 'body-cord-and-floor-cable-wire', quantity: 25 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('$25.00')).toBeVisible();
    await expect(canvas.getByText('Unit price').parentElement).toHaveTextContent('Unit price$1.00/ft');
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for Body Cord and Floor Cable Wire' })).toHaveValue(25);
  },
};

/** The store's kids training kit, with the epee, mask and vest it holds. */
export const Kit = {
  args: {
    item: line({
      handle: 'kids-plastic-training-epee-kit',
      options: [['Color', 'Red']],
      components: [component('Kids Plastic Training Epee', 'Red'), component('Kids Plastic Training Mask', 'Red'), component('Kids Plastic Training Vest', 'Red')],
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('3 included items'));
    await expect(canvas.getByText('Kids Plastic Training Mask')).toBeVisible();
    await expect(canvas.getAllByText('Red')).not.toHaveLength(0);
  },
};

/** A custom weapon: the weapon builder marks the line with _build, and each other property is a part and its choice. */
export const CustomWeapon = {
  args: {
    item: line({
      handle: 'standard-electric-epee-pistol',
      options: [['Hand orientation', 'Right'], ['Blade size', '#5']],
      properties: { _build: 'weapon', Blade: 'Maraging, size 5', Point: 'German', Guard: 'Aluminium', Grip: 'Pistol, medium, right' },
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('4 selected parts'));
    await expect(canvas.getByText('Blade')).toBeVisible();
    await expect(canvas.getByText('Maraging, size 5')).toBeVisible();
    await expect(canvas.getByText('Pistol, medium, right')).toBeVisible();
    await expect(canvas.queryByText(/Blade:/)).toBeNull();
    await expect(canvas.queryByText(/_build/)).toBeNull();
  },
};

/** Properties on any other line, as an app adds them, show as detail lines. */
export const LineProperties = {
  args: {
    item: line({
      handle: 'novus-mens-fencing-jacket-350n',
      options: [['Hand Orientation', 'Right'], ['Size', '48']],
      properties: { 'Name on back': 'Okafor', _app: 'hidden' },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Name on back: Okafor')).toBeVisible();
    await expect(canvas.queryByText(/_app/)).toBeNull();
  },
};

// The store's $50 gift card, sent to someone: Shopify's recipient properties as the product form adds them.
const giftCard = lineItem({
  title: 'Fencing Club gift card',
  options: [['Denominations', '$50']],
  price: 5000,
  compareAt: null,
  quantity: 1,
  picture: null,
  available: true,
  stock: null,
  components: [],
  properties: {
    __shopify_send_gift_card_to_recipient: 'true',
    'Recipient email': 'sam@example.com',
    'Recipient name': 'Sam Lee',
    Message: 'Happy birthday! See you at the club.',
    'Send on': '2026-12-24',
    __shopify_offset: '480',
  },
});

/** A gift card sent to someone names them and the send date under the amount, and leaves the message out. */
export const GiftCard = {
  args: { item: { ...giftCard, product: { ...giftCard.product, 'gift_card?': true } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('$50', { exact: true })).toBeVisible();
    await expect(canvas.getByText('To Sam Lee, sam@example.com')).toBeVisible();
    await expect(canvas.getByText('Sends Dec 24')).toBeVisible();
    await expect(canvas.queryByText(/Happy birthday/)).toBeNull();
    await expect(canvas.queryByText(/Recipient email/)).toBeNull();
    await expect(canvas.queryByText(/Send on/)).toBeNull();
    await expect(canvas.queryByText(/__shopify/)).toBeNull();
  },
};

/** Without a name or a send date, the line names the email alone. */
export const GiftCardEmailOnly = {
  args: {
    item: {
      ...giftCard,
      product: { ...giftCard.product, 'gift_card?': true },
      properties: { __shopify_send_gift_card_to_recipient: 'true', 'Recipient email': 'sam@example.com', 'Recipient name': '', Message: '', 'Send on': '' },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('To sam@example.com')).toBeVisible();
    await expect(canvas.queryByText(/^Sends/)).toBeNull();
  },
};

export const StockLimit = {
  args: { item: line({ handle: '3-weapon-washable-pro-grip-glove', options: [['Hand Orientation', 'Right'], ['Size', '8']], quantity: 2, stock: 2 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Only 2 in stock.');
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for 3-Weapon Washable Pro-Grip Glove' })).toHaveAttribute('max', '2');
  },
};

export const Unavailable = {
  args: {
    item: line({ handle: 'novus-fencing-underarm-protector-350n', options: [['Hand Orientation', 'Right'], ['Size', 'M']], available: false }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No longer available')).toBeVisible();
    await expect(canvas.getByText('Remove it to check out.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Remove Novus Underarm Protector 350N' })).toBeVisible();
    await expect(canvas.queryByRole('spinbutton')).toBeNull();
  },
};
