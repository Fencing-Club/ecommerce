import { expect, waitFor, within } from 'storybook/test';
import { loadScript, loadStylesheet, snippet, vacationShop } from '../liquid.js';
import { products } from '../fixtures.js';

const jacket = products[0];
const address = { address1: '17190 128th Pl NE', city: 'Woodinville', province_code: 'WA', zip: '98072', country: 'United States' };
// Our Woodinville store with the chosen size, as Shopify lists it.
const woodinville = { available: true, pick_up_enabled: true, pick_up_time: 'Usually ready in 1 hour', location: { name: 'Woodinville', address } };
// A second pickup store, out of the chosen size.
const seattle = {
  available: false,
  pick_up_enabled: true,
  pick_up_time: 'Usually ready in 2 hours',
  location: { name: 'Seattle', address: { address1: '400 Pine St', city: 'Seattle', province_code: 'WA', zip: '98101', country: 'United States' } },
};
// Shopify lists the partner warehouse too, but it offers no pickup and isn't in our city.
const partnerWarehouse = {
  available: true,
  pick_up_enabled: false,
  location: { name: 'Partner warehouse', address: { address1: '123 Main St', city: 'Toronto', province_code: 'ON', zip: 'A1A 1A1', country: 'Canada' } },
};
// Our Woodinville store as Fencing Club runs it, without pickup.
const woodinvilleWithoutPickup = { available: true, pick_up_enabled: false, location: { name: 'Woodinville', address } };

const variant = (stores) => ({ id: 4601, title: '46 / Right', available: true, store_availabilities: stores });
const product = (first = variant([woodinville])) => ({ ...jacket, has_only_default_variant: false, first_available_variant: first });

const rows = snippet('product-pickup');
const list = (html) => `<div class="product-page__trust" role="list"><div class="shopify-block" role="listitem">${html}</div></div>`;

/**
 * `snippets/product-pickup.liquid`: the pickup and local delivery rows in the list under the buy buttons, where its
 * block's wrapper is a list item, and the Store details drawer the pickup row opens.
 */
export default {
  title: 'Components/Product pickup',
  loaders: [loadStylesheet('section-main-product.css'), loadScript('ui-drawer.js')],
  render: (args) => list(rows(args)),
  args: { product: product(), variant: variant([woodinville, partnerWarehouse]), id: 'StoreDetails', size: '46' },
};

export const PickupAvailable = {
  play: async ({ canvas, userEvent }) => {
    // The drawer's closed, so the row is all that shows.
    await expect(canvas.getByRole('listitem')).toHaveTextContent(/^Pick up in Woodinville Usually ready in 1 hour Store details/);
    await expect(canvas.queryByText(/Local delivery/)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Store details' }));
    const drawer = within(await canvas.findByRole('dialog', { name: 'Store details' }));
    await waitFor(() => expect(drawer.getByRole('heading', { name: 'Woodinville' })).toBeVisible());
    await expect(drawer.getByText('Novus Mens Jacket 350N')).toBeVisible();
    await expect(drawer.getByText('Size 46')).toBeVisible();
    // Only stores that offer pickup are listed.
    await expect(drawer.getAllByRole('listitem')).toHaveLength(1);
    await expect(drawer.getByText('Woodinville WA 98072')).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Get directions. Opens in a new window.' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=17190+128th+Pl+NE%2C+Woodinville%2C+WA+98072',
    );
  },
};

/** With local delivery on, US shoppers see its radius and timing under the pickup row. */
export const LocalDelivery = {
  args: { local_delivery: true, delivery_radius: 15, delivery_time: 'Next business day' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Pick up in Woodinville')).toBeVisible();
    await expect(canvas.getByText('Local delivery within 15 miles')).toBeVisible();
    await expect(canvas.getByText('Next business day')).toBeVisible();
  },
};

/**
 * Without pickup, as Fencing Club runs: local delivery still shows when the size is in stock at our own location, the
 * one in the city the theme's Shipping settings name.
 */
export const LocalDeliveryWithoutPickup = {
  args: {
    product: product(variant([woodinvilleWithoutPickup])),
    variant: variant([woodinvilleWithoutPickup, partnerWarehouse]),
    local_delivery: true,
    delivery_radius: 8,
    delivery_time: 'Next business day',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent(/^Local delivery within 8 miles Next business day$/);
    await expect(canvas.queryByText(/pick ?up/i)).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Store details' })).not.toBeInTheDocument();
  },
};

/** Only the partner warehouse has the size, so there's no local delivery and, without pickup, nothing to show. */
export const PartnerWarehouseWithoutPickup = {
  args: {
    product: product(variant([woodinvilleWithoutPickup])),
    variant: variant([partnerWarehouse]),
    local_delivery: true,
    delivery_radius: 8,
    delivery_time: 'Next business day',
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('listitem')).not.toBeInTheDocument();
  },
};

/** A size the store doesn't have: one muted line replaces the pickup and local delivery rows. */
export const NoPickupForThisSize = {
  args: {
    variant: variant([{ ...woodinville, available: false }, partnerWarehouse]),
    size: '52',
    local_delivery: true,
    delivery_radius: 15,
    delivery_time: 'Next business day',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent('No pickup or local delivery in size 52');
    await expect(canvas.queryByRole('button', { name: 'Store details' })).not.toBeInTheDocument();
  },
};

/** A size the store never stocked isn't in its list, so the product's first available variant says pickup exists. */
export const SizeNeverStocked = {
  args: { variant: variant([partnerWarehouse]), size: '52' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent('No pickup in size 52');
  },
};

/** With more than one pickup store, each lists whether it has the size, with its own directions. */
export const SeveralStores = {
  args: { variant: variant([woodinville, seattle]) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Store details' }));
    const drawer = within(await canvas.findByRole('dialog', { name: 'Store details' }));
    await waitFor(() => expect(drawer.getByRole('heading', { name: 'Seattle' })).toBeVisible());
    const [first, second] = drawer.getAllByRole('listitem');
    await expect(first).toHaveTextContent('Pickup available');
    await expect(second).toHaveTextContent('Pickup unavailable');
    await expect(second).toHaveTextContent('Not in stock here');
    await expect(drawer.getByRole('link', { name: 'Get directions to Seattle Opens in a new window.' })).toBeVisible();
  },
};

/** Without a store that offers pickup or local delivery, or once the size is sold out, there's nothing to show. */
export const NoPickup = {
  args: { product: product(variant([woodinvilleWithoutPickup])), variant: variant([woodinvilleWithoutPickup, partnerWarehouse]) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('listitem')).not.toBeInTheDocument();
    await expect(canvas.queryByText(/pick ?up/i)).not.toBeInTheDocument();
  },
};

export const SoldOut = {
  args: { variant: { ...variant([{ ...woodinville, available: false }]), available: false } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('listitem')).not.toBeInTheDocument();
    await expect(canvas.queryByText(/pick ?up/i)).not.toBeInTheDocument();
  },
};

const away = vacationShop('away', 'keep');
const localDelivery = { local_delivery: true, delivery_radius: 8, delivery_time: 'Next business day' };

/**
 * While the store is away on a vacation set in Merchant Kit and still taking orders, pickup is ready and local delivery
 * runs from the day orders ship, as checkout names those options.
 */
export const WhileAway = {
  args: localDelivery,
  render: (args) => list(snippet('product-pickup', { globals: { shop: away.shop } })(args)),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent(new RegExp(`^Pick up in Woodinville Ready ${away.dates.ships} Store details`));
    await expect(canvas.getByText(`From ${away.dates.ships}`)).toBeVisible();
    await expect(canvas.queryByText(/Usually ready|Next business day/)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Store details' }));
    const drawer = within(await canvas.findByRole('dialog', { name: 'Store details' }));
    await waitFor(() => expect(drawer.getByRole('listitem')).toHaveTextContent(`Pickup available Ready ${away.dates.ships}`));
  },
};

const paused = vacationShop('away', 'pause');

/** With orders paused, checkout is closed, so neither row shows; the ships row says when checkout opens. */
export const WhileAwayOrdersPaused = {
  args: localDelivery,
  render: (args) => list(snippet('product-pickup', { globals: { shop: paused.shop } })(args)),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('listitem')).not.toBeInTheDocument();
    await expect(canvas.queryByText(/pick ?up|local delivery/i)).not.toBeInTheDocument();
  },
};
