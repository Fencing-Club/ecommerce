import { expect, waitFor } from 'storybook/test';
import { loadScript, section, shop, vacationShop } from '../../liquid.js';
import { templateSection } from '../../templates.js';

// A US shopper paying in dollars, who gets free shipping.
const usStore = { shop: { ...shop, currency: 'USD' }, cart: { currency: { iso_code: 'USD', symbol: '$' } } };

/**
 * `sections/announcement-bar.liquid`: the strip above the header. Each announcement is an `_announcement` block on
 * `ui-banner`, and the bar fades between them. A free shipping announcement reads its minimum from the theme settings
 * and shows only to shoppers who get free shipping. The vacation announcement shows while a vacation set in Merchant
 * Kit has its notice running, so outside one the bar has four. Autoplay is off here so the stories hold still.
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
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 4' })).toBeVisible());
    await expect(canvas.getByText('On orders over $375')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop now' })).toHaveAttribute('href', '/collections/all');
    await userEvent.click(canvas.getByRole('button', { name: 'Next announcement' }));
    await waitFor(() => expect(canvas.getByRole('link', { name: 'See policy' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: 'See policy' })).toHaveAttribute('href', '/pages/refund-policy');
    await userEvent.click(canvas.getByRole('button', { name: 'Previous announcement' }));
    await waitFor(() => expect(canvas.getByRole('link', { name: 'Shop now' })).toBeVisible());
  },
};

/** Outside the US the free shipping announcement drops out. */
export const OutsideTheUs = {
  render: templateSection('header-group', 'announcement-bar', {
    globals: { ...usStore, localization: { country: { iso_code: 'CA', name: 'Canada', currency: { iso_code: 'CAD', symbol: '$' } } } },
  }),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 3' })).toBeVisible());
    await expect(canvas.queryByText(/Free US shipping/)).toBeNull();
    await expect(canvas.getByRole('link', { name: 'See policy' })).toBeVisible();
  },
};

const freeShipping = { id: 'shipping', type: '_announcement', settings: { content: 'free_shipping', tone: 'default', link: '/collections/all', link_label: 'Shop now' } };

/** A single announcement has no arrows. */
export const OneAnnouncement = {
  render: section('announcement-bar', { blocks: [freeShipping], globals: usStore }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop now' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Next announcement' })).toBeNull();
  },
};

/** The header group's bar while a vacation set in Merchant Kit is in `phase`, with orders kept or paused. */
const onVacation = (phase, orders) => {
  const { shop: vacationStore, dates } = vacationShop(phase, orders);
  return { dates, render: templateSection('header-group', 'announcement-bar', { globals: { ...usStore, shop: { ...vacationStore, currency: 'USD' } } }) };
};

const beforeYouLeave = onVacation('soon', 'keep');

/** Before the store is away, the vacation announcement leads the rotation, with the bar's other announcements after it. */
export const VacationBeforeYouLeave = {
  render: beforeYouLeave.render,
  play: async ({ canvas, userEvent }) => {
    const { starts, ends, ships } = beforeYouLeave.dates;
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 5' })).toHaveTextContent(`Orders placed ${starts} to ${ends} ship ${ships}.`));
    await expect(canvas.getByRole('link', { name: 'Learn more' })).toHaveAttribute('href', '/pages/shipping-policy');
    await userEvent.click(canvas.getByRole('button', { name: 'Next announcement' }));
    await waitFor(() => expect(canvas.getByText('On orders over $375')).toBeVisible());
  },
};

const away = onVacation('away', 'keep');

/** While the store is away, the vacation announcement is the only one, so no one misses it. */
export const VacationAway = {
  render: away.render,
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText(`Orders placed now ship ${away.dates.ships}.`)).toBeVisible());
    await expect(canvas.getByText('On orders over $375')).not.toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Next announcement' })).toBeNull();
  },
};

const pausedBeforeYouLeave = onVacation('soon', 'pause');

/** With orders paused, the line says when checkout closes. */
export const VacationOrdersPausedBeforeYouLeave = {
  render: pausedBeforeYouLeave.render,
  play: async ({ canvas }) => {
    const { starts, ends } = pausedBeforeYouLeave.dates;
    await waitFor(() => expect(canvas.getByRole('group', { name: '1 of 5' })).toHaveTextContent(`Checkout closes ${starts} to ${ends}.`));
  },
};

const pausedAway = onVacation('away', 'pause');

/** While the store is away with orders paused, the line says when checkout opens again. */
export const VacationOrdersPausedAway = {
  render: pausedAway.render,
  play: async ({ canvas }) => {
    const { ends, opens } = pausedAway.dates;
    await waitFor(() => expect(canvas.getByText(`We're away through ${ends}. Checkout opens again ${opens}.`)).toBeVisible());
  },
};
