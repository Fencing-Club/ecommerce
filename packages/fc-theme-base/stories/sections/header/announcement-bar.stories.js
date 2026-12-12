import { expect, waitFor } from 'storybook/test';
import { loadScript, section, shop } from '../../liquid.js';
import { templateSection } from '../../templates.js';

// A US shopper paying in dollars, who gets free shipping.
const usStore = { shop: { ...shop, currency: 'USD' }, cart: { currency: { iso_code: 'USD', symbol: '$' } } };

/**
 * `sections/announcement-bar.liquid`: the strip above the header. Each announcement is an `_announcement` block on
 * `ui-banner`, and the bar fades between them. A free shipping announcement reads its minimum from the theme settings
 * and shows only to shoppers who get free shipping. After the bar's own announcements come the trust signals set to
 * Announcement bar in Merchant Kit (`stories/merchant-kit.json`). Autoplay is off here so the stories hold still.
 */
export default {
  title: 'Sections/Header/Announcement bar',
  args: { autoplay: false },
  loaders: [loadScript('fc-carousel.js')],
  parameters: { layout: 'fullscreen' },
};

/** As `sections/header-group.json` sets it up. */
export const Announcements = {
  render: templateSection('header-group', 'announcement-bar', { globals: usStore }),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('region', { name: 'Announcements' })).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 7' })).toBeVisible());
    await expect(canvas.getByText('On orders over $375')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop now' })).toHaveAttribute('href', '/collections/all');
    await userEvent.click(canvas.getByRole('button', { name: 'Next announcement' }));
    await waitFor(() => expect(canvas.getByRole('link', { name: 'See policy' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: 'See policy' })).toHaveAttribute('href', '/pages/refund-policy');
    await userEvent.click(canvas.getByRole('button', { name: 'Previous announcement' }));
    await waitFor(() => expect(canvas.getByRole('link', { name: 'Shop now' })).toBeVisible());
  },
};

/** The trust signals set to Announcement bar follow the bar's own: icon, sentence, detail, and Details for a link. */
export const TrustSignals = {
  render: templateSection('header-group', 'announcement-bar', { globals: usStore }),
  play: async ({ canvas, userEvent }) => {
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 7' })).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: 'Previous announcement' }));
    await waitFor(() => expect(canvas.getByRole('group', { name: '7 of 7' })).toBeVisible());
    await expect(canvas.getByRole('group', { name: '7 of 7' })).toHaveTextContent('Order by Dec 18 for delivery by Christmas');
    await userEvent.click(canvas.getByRole('button', { name: 'Previous announcement' }));
    const shipping = canvas.getByRole('group', { name: '6 of 7' });
    await waitFor(() => expect(shipping).toBeVisible());
    await expect(shipping).toHaveTextContent('Free US shipping over $375');
    await expect(shipping).toHaveTextContent('Orders ship in 1 business day');
    await expect(canvas.getByRole('link', { name: 'Details Free US shipping over $375' })).toHaveAttribute(
      'href',
      '/policies/shipping-policy'
    );
  },
};

/** Outside the US the free shipping announcement drops out. */
export const OutsideTheUs = {
  render: templateSection('header-group', 'announcement-bar', {
    globals: { ...usStore, localization: { country: { iso_code: 'CA', name: 'Canada', currency: { iso_code: 'CAD', symbol: '$' } } } },
  }),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 4' })).toBeVisible());
    await expect(canvas.queryByText(/Free US shipping/)).toBeNull();
    await expect(canvas.queryByText('Order by Dec 18 for delivery by Christmas')).toBeNull();
    await expect(canvas.getByRole('link', { name: 'See policy' })).toBeVisible();
  },
};

const freeShipping = { id: 'shipping', type: '_announcement', settings: { content: 'free_shipping', tone: 'default', link: '/collections/all', link_label: 'Shop now' } };

// Merchant Kit's Rewards alone, with no trust signals for the bar.
const rewardsOnly = { 'app--459324915713': { 'storefront-rewards': shop.metafields['app--459324915713']['storefront-rewards'] } };

/** A single announcement, with no trust signals for the bar, has no arrows. */
export const OneAnnouncement = {
  render: section('announcement-bar', { blocks: [freeShipping], globals: { ...usStore, shop: { ...usStore.shop, metafields: rewardsOnly } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop now' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Next announcement' })).toBeNull();
  },
};
