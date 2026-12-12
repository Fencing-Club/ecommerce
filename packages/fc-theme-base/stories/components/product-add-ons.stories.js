import { expect, within } from 'storybook/test';
import { loadModule, loadScript, loadStylesheet, snippet } from '../liquid.js';
import { product } from '../store.js';

/** A store product on the variant with these option values, as the product page has it once they're picked. */
const onVariant = (entry, title) => {
  const variant = entry.variants.find((candidate) => candidate.title === title);
  return { ...entry, selected_variant: variant, selected_or_first_available_variant: variant };
};

// contosocamp's electric foil, with the extras the Pen's Variants board draws: a spare blade, whose blade size the
// foil settles, felt pads in three colors, and a body cord with one variant.
const foil = onVariant(product('standard-electric-foil-french'), 'Right / #5');
const extras = ['unic-foil-blade-non-fie', 'foil-felt-pad', 'unic-foil-saber-body-cord'].map(product);
const withExtras = (main, list) => ({ ...main, metafields: { ...main.metafields, custom: { ...main.metafields?.custom, sold_with: { value: list } } } });

/**
 * `snippets/product-add-ons.liquid`: Add to your order, extras to tick that go to the cart with the product. Ticking
 * an extra with options gives it a row of dropdowns, and Add another a row more, each row one item. An option the
 * product settles, like the blade size on a foil, gets no dropdown.
 */
export default {
  title: 'Components/Product add-ons',
  loaders: [loadStylesheet('section-main-product.css'), loadScript('ui-select.js'), loadModule('product-modules.js')],
  render: snippet('product-add-ons', { globals: { cart: { currency: { iso_code: 'USD', symbol: '$' } } } }),
  args: { product: withExtras(foil, extras), variant: foil.selected_variant },
  decorators: [(story) => `<div style="max-width: 46rem">${story()}</div>`],
};

export const MixAndMatch = {
  play: async ({ canvas, userEvent }) => {
    const group = within(canvas.getByRole('group', { name: 'Add to your order' }));
    const blade = group.getByRole('checkbox', { name: /^Unic Foil Blade \(Non-FIE\)/ });
    await expect(blade).toHaveAccessibleName('Unic Foil Blade (Non-FIE) +$59.95');
    await expect(group.queryByRole('combobox')).not.toBeInTheDocument();

    // Ticking the blade gives it a row for stiffness and wiring. The foil settles the blade size, so it has none.
    await userEvent.click(blade);
    await expect(group.getByRole('combobox', { name: /^Stiffness for Unic Foil Blade \(Non-FIE\), item 1/ })).toHaveTextContent('Stiffness Medium');
    await expect(group.queryByRole('combobox', { name: /^Blade size/ })).not.toBeInTheDocument();
    await expect(group.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    await userEvent.click(group.getByRole('combobox', { name: /^Wiring for Unic Foil Blade \(Non-FIE\), item 1/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'German Point' }));
    await expect(blade).toHaveAccessibleName('Unic Foil Blade (Non-FIE) +$73.95');

    // Add another copies the last row, and the price counts both. Each row can be removed once there are two.
    await userEvent.click(group.getByRole('button', { name: 'Add another Unic Foil Blade (Non-FIE)' }));
    await expect(group.getByRole('combobox', { name: /^Wiring for Unic Foil Blade \(Non-FIE\), item 2/ })).toHaveTextContent('Wiring German Point');
    await expect(blade).toHaveAccessibleName('Unic Foil Blade (Non-FIE) +$147.90');
    await userEvent.click(group.getByRole('combobox', { name: /^Wiring for Unic Foil Blade \(Non-FIE\), item 2/ }));
    await userEvent.click(canvas.getByRole('option', { name: 'Bare' }));
    await expect(blade).toHaveAccessibleName('Unic Foil Blade (Non-FIE) +$133.90');

    // Removing the first leaves the second, now item 1. One row can't be removed, so focus moves to Add another.
    await userEvent.click(group.getByRole('button', { name: 'Remove Unic Foil Blade (Non-FIE), item 1' }));
    await expect(group.getByRole('combobox', { name: /^Wiring for Unic Foil Blade \(Non-FIE\), item 1/ })).toHaveTextContent('Wiring Bare');
    await expect(group.queryByRole('combobox', { name: /item 2/ })).not.toBeInTheDocument();
    await expect(group.getByRole('button', { name: 'Add another Unic Foil Blade (Non-FIE)' })).toHaveFocus();
    await expect(blade).toHaveAccessibleName('Unic Foil Blade (Non-FIE) +$59.95');

    // Unticking clears the rows.
    await userEvent.click(blade);
    await expect(group.queryByRole('combobox')).not.toBeInTheDocument();

    // An extra with one variant has no rows.
    await userEvent.click(group.getByRole('checkbox', { name: /^Unic Foil\/Saber Body Cord/ }));
    await expect(group.queryByRole('combobox')).not.toBeInTheDocument();
  },
};
