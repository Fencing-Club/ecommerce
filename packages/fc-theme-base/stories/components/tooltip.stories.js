import { expect, screen, waitFor } from 'storybook/test';
import { renderLiquid } from '../liquid.js';

const colors = [
  { label: 'Black', background: '#101012' },
  { label: 'White', background: '#ffffff' },
  { label: 'Navy', background: '#1e2a4a', disabled: true },
];

/**
 * `assets/ui-tooltip.js`: the dark label that names an element with `data-tooltip` on hover or keyboard focus, here a
 * row of colour swatches. It sits above its trigger, inside the window, and screen readers skip it because the swatch
 * already has the name.
 */
export default {
  title: 'Components/Tooltip',
  render: () =>
    `<fieldset style="padding-top: 4rem;"><legend>Colour</legend>${colors
      .map(({ label, background, disabled }) =>
        renderLiquid('ui-swatch', { id: `Tip-${label}`, name: 'tip', value: label, label, background, disabled, checked: label === 'Black' }),
      )
      .join('')}</fieldset>`,
};

const tooltip = () => screen.getByRole('tooltip', { hidden: true });

export const Hover = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByText('White').closest('label'));
    await waitFor(() => expect(tooltip()).toBeVisible());
    await expect(tooltip()).toHaveTextContent('White');
    await expect(canvas.getByRole('radio', { name: 'White' })).toBeEnabled();

    await userEvent.hover(canvas.getByText('Navy').closest('label'));
    await waitFor(() => expect(tooltip()).toHaveTextContent('Navy'));

    await userEvent.unhover(canvas.getByText('Navy').closest('label'));
    await waitFor(() => expect(tooltip()).not.toBeVisible());
  },
};

export const Keyboard = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole('radio', { name: 'Black' })).toHaveFocus();
    await waitFor(() => expect(tooltip()).toHaveTextContent('Black'));
    await waitFor(() => expect(tooltip()).toBeVisible());

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(tooltip()).not.toBeVisible());
  },
};
