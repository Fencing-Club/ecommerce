import { expect } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';

/**
 * `sections/main-password-footer.liquid`: the store's social links from the theme settings, the Powered by Shopify
 * line and the store owner's login link. `layout/password.liquid` renders it with `{% section %}`.
 */
export default {
  title: 'Sections/Password/Footer',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-password.css'), loadStylesheet('component-list-social.css')],
  render: section('main-password-footer'),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/fencingclubstore');
    await expect(canvas.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/fencingclub.shop');
    await expect(canvas.getByRole('link', { name: 'Shopify' })).toHaveAttribute('target', '_blank');
    await expect(canvas.getByRole('link', { name: 'Log in here' })).toHaveAttribute('href', '/admin');
  },
};
