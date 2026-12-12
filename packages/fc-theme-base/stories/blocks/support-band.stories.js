import { expect } from 'storybook/test';
import { block } from '../liquid.js';
import { pages } from '../store.js';

/**
 * `blocks/support-band.liquid`: the dark band that asks shoppers to get in touch, through
 * `snippets/ui-support-band.liquid`. The primary button links to the Contact page unless it's given a link, and the
 * secondary button shows once it has a label and a link.
 */
export default {
  title: 'Blocks/Support band',
  render: block('support-band', { globals: { pages } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Questions?' })).toBeVisible();
    await expect(canvas.getByText('Cannot find the answer you are looking for? Contact us. We are happy to help.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
  },
};

/** The 404 page's band: two buttons, each with its own link. */
export const TwoButtons = {
  args: {
    heading: 'Looking for something we no longer stock?',
    text: "Tell us the model and we'll tell you what replaced it, or find you the closest equivalent.",
    primary_link: '/pages/contact',
    secondary_label: 'Browse all gear',
    secondary_link: '/collections/all',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getByRole('link', { name: 'Browse all gear' })).toHaveAttribute('href', '/collections/all');
  },
};

/** A secondary label without a link shows no second button. */
export const SecondaryWithoutALink = {
  args: { secondary_label: 'Browse all gear' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('link', { name: 'Browse all gear' })).toBeNull();
  },
};
