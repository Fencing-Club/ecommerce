import { expect, within } from 'storybook/test';
import { loadModule, loadScript, loadStylesheet, snippet } from '../liquid.js';
import { bundleShop } from '../fixtures.js';
import { product } from '../store.js';

/**
 * contosocamp's rubber saber grip in black, red and blue at $5.45, with red down to its last two, on the color named.
 */
const grip = (title = 'Black') => {
  const entry = product('rubber-saber-grip');
  const variants = entry.variants.map((variant) =>
    variant.title === 'Red' ? { ...variant, inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 2 } : variant,
  );
  const chosen = variants.find((variant) => variant.title === title);
  return { ...entry, variants, selected_variant: chosen, selected_or_first_available_variant: chosen };
};

const quantity = (canvas) => canvas.getByRole('spinbutton', { name: /^Quantity/ });
const buyRow = snippet('product-buy-row');

/**
 * `snippets/product-bundle.liquid`: Bundle and save, packs to pick above the product form's buy row, each with its
 * price per item, total and saving. Picking a pack sets the quantity, and a new quantity picks the biggest pack it
 * reaches. Mix and match gives the count a row of dropdowns per item, so one pack can hold several colors; a row can't
 * take stock the other rows already have. The packs and the buy row sit in the product page's buy box wrappers; the
 * story's form goes nowhere, so Add to cart stays on the story.
 */
export default {
  title: 'Components/Product bundle',
  loaders: [loadStylesheet('section-main-product.css'), loadScript('ui-select.js'), loadModule('product-modules.js')],
  render: snippet('product-bundle', { globals: { cart: { currency: { iso_code: 'USD', symbol: '$' } } } }),
  args: { product: grip(), variant: grip().selected_variant, shop: bundleShop(grip().id), id_prefix: 'story', form_id: 'story-form' },
  decorators: [
    (story, { args }) => `
      <div class="product-page__options" style="max-width: 46rem">
        <div class="shopify-block"><div class="product-page__module">${story()}</div></div>
        <div class="shopify-block">
          <div class="product-page__block product-page__buttons">
            <form id="story-form" class="product-page__actions" onsubmit="event.preventDefault()">
              ${buyRow({ product: args.product, variant: args.variant, form_id: 'story-form', quantity_id: 'story-quantity' })}
            </form>
          </div>
        </div>
      </div>`,
  ],
};

export const Packs = {
  play: async ({ canvas, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await expect(packs.getByRole('radio', { name: /^Buy 1 / })).toBeChecked();
    await expect(packs.getByRole('radio', { name: /^Buy 1 / })).toHaveAccessibleName('Buy 1 $5.45 each $5.45');
    // As in the cart, 10% comes off each grip rounded down to the cent: 54 of 54.5 cents, so each is $4.91.
    await expect(packs.getByRole('radio', { name: /^Buy 3/ })).toHaveAccessibleName('Buy 3 Save 10% $4.91 each $14.73');
    await expect(packs.getByRole('radio', { name: /^Buy 10/ })).toHaveAccessibleName('Buy 10 Save 20% $4.36 each $43.60');
    await expect(quantity(canvas)).toHaveValue(1);

    await userEvent.click(packs.getByRole('radio', { name: /^Buy 5/ }));
    await expect(quantity(canvas)).toHaveValue(5);
    await expect(canvas.queryByRole('combobox')).not.toBeInTheDocument();
  },
};

/**
 * Any count can go to the cart. A quantity between packs picks the biggest pack it reaches, as the discount does, and
 * that pack's row shows the count: 2 is Buy 1's row at full price, and 4 is Buy 3's at 10% off.
 */
export const AnyCount = {
  play: async ({ canvas, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await userEvent.click(canvas.getByRole('button', { name: /^Increase quantity/ }));
    await expect(packs.getByRole('radio', { name: /^Buy 2 / })).toBeChecked();
    await expect(packs.getByRole('radio', { name: /^Buy 2 / })).toHaveAccessibleName('Buy 2 $5.45 each $10.90');

    await userEvent.click(canvas.getByRole('button', { name: /^Increase quantity/ }));
    await userEvent.click(canvas.getByRole('button', { name: /^Increase quantity/ }));
    await expect(packs.getByRole('radio', { name: /^Buy 4 / })).toBeChecked();
    await expect(packs.getByRole('radio', { name: /^Buy 4 / })).toHaveAccessibleName('Buy 4 Save 10% $4.91 each $19.64');
    await expect(packs.getByRole('radio', { name: /^Buy 1 / })).not.toBeChecked();

    // Picking a pack again sets the quantity to its size.
    await userEvent.click(packs.getByRole('radio', { name: /^Buy 10/ }));
    await expect(quantity(canvas)).toHaveValue(10);
    await expect(packs.getByRole('radio', { name: /^Buy 3 / })).toBeInTheDocument();
  },
};

export const MixAndMatch = {
  play: async ({ canvas, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await userEvent.click(packs.getByRole('radio', { name: /^Buy 5/ }));

    // Mix and match gives the pack a row per item, each starting on the color picked above.
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Mix and match' }));
    await expect(canvas.getAllByRole('combobox')).toHaveLength(5);
    await expect(canvas.getByRole('combobox', { name: /^Color for item 5/ })).toHaveTextContent('Color Black');

    // Red has two left. Once two rows take them, the other rows can't pick red.
    for (const item of [2, 3]) {
      await userEvent.click(canvas.getByRole('combobox', { name: new RegExp(`^Color for item ${item}`) }));
      await userEvent.click(canvas.getByRole('option', { name: 'Red' }));
    }
    await userEvent.click(canvas.getByRole('combobox', { name: /^Color for item 4/ }));
    await expect(canvas.getByRole('option', { name: 'Red' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');

    // A smaller pack drops rows from the end; a bigger one adds rows copying the last, here red, which is gone, so
    // they move to the first color in stock.
    await userEvent.click(packs.getByRole('radio', { name: /^Buy 3/ }));
    await expect(canvas.getAllByRole('combobox')).toHaveLength(3);
    await expect(canvas.getByRole('combobox', { name: /^Color for item 3/ })).toHaveTextContent('Color Red');
    await userEvent.click(packs.getByRole('radio', { name: /^Buy 10/ }));
    await expect(canvas.getAllByRole('combobox')).toHaveLength(10);
    await expect(canvas.getByRole('combobox', { name: /^Color for item 4/ })).toHaveTextContent('Color Black');

    // Turning it off goes back to one color for the whole pack.
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Mix and match' }));
    await expect(canvas.queryByRole('combobox')).not.toBeInTheDocument();
  },
};

/**
 * An offer that counts each variant on its own has no Mix and match. Its packs show smallest first, in whatever order
 * the offer lists them.
 */
export const OneColorPerPack = {
  args: {
    shop: bundleShop(grip().id, {
      count: 'variant',
      packs: [
        { quantity: 10, percent: 20 },
        { quantity: 3, percent: 10 },
      ],
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('checkbox', { name: 'Mix and match' })).not.toBeInTheDocument();
    const counts = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }))
      .getAllByRole('radio')
      .map((radio) => radio.value);
    await expect(counts).toEqual(['1', '3', '10']);
  },
};

/** An offer can pick a pack to start on and mark one Most popular, on its top edge: here Buy 5 for both. */
export const DefaultPack = {
  args: {
    shop: bundleShop(grip().id, {
      defaultQuantity: 5,
      popularQuantity: 5,
      packs: [
        { quantity: 3, percent: 10 },
        { quantity: 5, percent: 15 },
        { quantity: 10, percent: 20 },
      ],
    }),
  },
  play: async ({ canvas }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await expect(packs.getByRole('radio', { name: /^Buy 5/ })).toBeChecked();
    await expect(packs.getByRole('radio', { name: /^Buy 5/ })).toHaveAccessibleName('Buy 5 Save 15% Most popular $4.64 each $23.20');
    await expect(quantity(canvas)).toHaveValue(5);
  },
};

/**
 * An offer of fixed amounts takes its amount off each item: here 50 cents off each of 3, and $1 off each of 5. Mix and
 * match totals its rows the same way.
 */
export const FixedAmount = {
  args: {
    shop: bundleShop(grip().id, {
      packs: [
        { quantity: 3, amount: 0.5 },
        { quantity: 5, amount: 1 },
      ],
    }),
  },
  play: async ({ canvas, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await expect(packs.getByRole('radio', { name: /^Buy 3/ })).toHaveAccessibleName('Buy 3 Save $0.50 each $4.95 each $14.85');
    await expect(packs.getByRole('radio', { name: /^Buy 5/ })).toHaveAccessibleName('Buy 5 Save $1.00 each $4.45 each $22.25');
    await userEvent.click(packs.getByRole('radio', { name: /^Buy 5/ }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Mix and match' }));
    await expect(packs.getByRole('radio', { name: /^Buy 5/ })).toHaveAccessibleName('Buy 5 Save $1.00 each $4.45 each $22.25');
  },
};

/** On red, with two left: only Buy 1 fits, until Mix and match lets the pack take other colors too. */
export const LowStock = {
  args: { product: grip('Red'), variant: grip('Red').selected_variant },
  play: async ({ canvas, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await expect(packs.getByRole('radio', { name: /^Buy 3/ })).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Mix and match' }));
    await expect(packs.getByRole('radio', { name: /^Buy 3/ })).toBeEnabled();
  },
};
