import { expect } from 'storybook/test';
import { section } from '../../liquid.js';
import { pages } from '../../store.js';

/**
 * `sections/support-band.liquid` as its preset adds it: a static Support band block on the page gutter, asking
 * shoppers to get in touch.
 */
export default {
  title: 'Sections/Page/Support band',
  parameters: { layout: 'fullscreen' },
  render: section('support-band', { globals: { pages } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Questions?' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/pages/contact');
  },
};

/** The band takes the 404 page's copy and a second button. */
export const TwoButtons = {
  render: section('support-band', {
    globals: { pages },
    staticBlocks: [
      {
        id: 'support-band',
        type: 'support-band',
        settings: {
          heading: 'Looking for something we no longer stock?',
          text: "Tell us the model and we'll tell you what replaced it, or find you the closest equivalent.",
          primary_label: 'Contact us',
          secondary_label: 'Browse all gear',
          secondary_link: '/collections/all',
        },
      },
    ],
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Looking for something we no longer stock?' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Browse all gear' })).toHaveAttribute('href', '/collections/all');
  },
};
