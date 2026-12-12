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

const quantity = (canvasElement) => canvasElement.querySelector('input[name="quantity"]');

/**
 * `snippets/product-bundle.liquid`: Bundle and save, packs to pick in place of the quantity, each with its price per
 * item, total and saving. The pack sets the quantity. Mix and match gives the pack a row of dropdowns per item, so one
 * pack can hold several colors; a row can't take stock the other rows already have.
 */
export default {
  title: 'Components/Product bundle',
  loaders: [loadStylesheet('section-main-product.css'), loadScript('ui-select.js'), loadModule('product-modules.js')],
  render: snippet('product-bundle', { globals: { cart: { currency: { iso_code: 'USD', symbol: '$' } } } }),
  args: { product: grip(), variant: grip().selected_variant, shop: bundleShop(grip().id), id_prefix: 'story' },
  decorators: [(story) => `<form style="max-width: 46rem">${story()}</form>`],
};

export const Packs = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await expect(packs.getByRole('radio', { name: /^Buy 1 / })).toBeChecked();
    await expect(packs.getByRole('radio', { name: /^Buy 1 / })).toHaveAccessibleName('Buy 1 $5.45 each $5.45');
    // Shopify takes the saving off the line's total, to the cent, so the price per item is rounded from that.
    await expect(packs.getByRole('radio', { name: /^Buy 3/ })).toHaveAccessibleName('Buy 3 Save 10% $4.90 each $14.71');
    await expect(packs.getByRole('radio', { name: /^Buy 10/ })).toHaveAccessibleName('Buy 10 Save 20% $4.36 each $43.60');
    await expect(quantity(canvasElement)).toHaveValue('1');

    await userEvent.click(packs.getByRole('radio', { name: /^Buy 5/ }));
    await expect(quantity(canvasElement)).toHaveValue('5');
    await expect(canvas.queryByRole('combobox')).not.toBeInTheDocument();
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
        { quantity: 10, percent: 20, label: '' },
        { quantity: 3, percent: 10, label: '' },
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

/** An offer can label a pack and pick one to start on: here Buy 5, Most popular. */
export const DefaultPack = {
  args: {
    shop: bundleShop(grip().id, {
      defaultQuantity: 5,
      packs: [
        { quantity: 3, percent: 10, label: '' },
        { quantity: 5, percent: 15, label: 'Most popular' },
        { quantity: 10, percent: 20, label: '' },
      ],
    }),
  },
  play: async ({ canvas, canvasElement }) => {
    const packs = within(canvas.getByRole('radiogroup', { name: 'Bundle and save' }));
    await expect(packs.getByRole('radio', { name: /^Buy 5/ })).toBeChecked();
    await expect(packs.getByRole('radio', { name: /^Buy 5/ })).toHaveAccessibleName('Buy 5 Save 15% Most popular $4.63 each $23.16');
    await expect(quantity(canvasElement)).toHaveValue('5');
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
