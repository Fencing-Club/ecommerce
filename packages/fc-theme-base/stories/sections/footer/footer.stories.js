import { expect, within } from 'storybook/test';
import { templateSection } from '../../templates.js';

/**
 * `sections/footer.liquid` as `sections/footer-group.json` sets it up: the store's footer menus in `_footer-menu`
 * blocks between the static `_footer-brand` and `_footer-contact` blocks, over the static `_footer-legal` row with the
 * copyright and payment marks.
 */
export default {
  title: 'Sections/Footer/Footer',
  parameters: { layout: 'fullscreen' },
  render: templateSection('footer-group', 'footer'),
};

export const Default = {
  play: async ({ canvas }) => {
    const menus = canvas.getByRole('navigation', { name: 'Footer' });
    await expect(within(menus).getByRole('heading', { level: 2, name: 'Support' })).toBeVisible();
    await expect(within(menus).getByRole('link', { name: 'Size guides' })).toHaveAttribute('href', '/pages/size-charts');
    await expect(within(menus).getByRole('link', { name: 'Masks' })).toHaveAttribute('href', '/collections/masks');
    await expect(within(menus).getByRole('link', { name: 'Cookie preferences' })).toHaveAttribute('data-cookie-preferences');

    await expect(canvas.getByRole('heading', { level: 2, name: 'Contact' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Phone +1 (425) 260-2501' })).toHaveAttribute('href', 'tel:+14252602501');
    await expect(canvas.getByRole('link', { name: 'Instagram' })).toBeVisible();

    await expect(within(canvas.getByRole('list', { name: 'Payment methods' })).getAllByRole('img')).toHaveLength(6);
    await expect(canvas.getByText(/^© \d{4} Fencing Club$/)).toBeVisible();
  },
};

/** Copyright and payments with Payment method icons off: the copyright line alone. */
export const WithoutPaymentIcons = {
  render: templateSection('footer-group', 'footer', { blocks: { legal: { settings: { copyright_name: 'Fencing Club', payment_enable: false } } } }),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('list', { name: 'Payment methods' })).toBeNull();
    await expect(canvas.getByText(/^© \d{4} Fencing Club$/)).toBeVisible();
  },
};

/** Copyright and payments with its own name for the copyright line. */
export const CopyrightName = {
  render: templateSection('footer-group', 'footer', { blocks: { legal: { settings: { copyright_name: 'Fencing Club Inc.', payment_enable: true } } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^© \d{4} Fencing Club Inc\.$/)).toBeVisible();
    await expect(canvas.getByRole('list', { name: 'Payment methods' })).toBeVisible();
  },
};
