import { expect } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-principles.liquid` as `templates/page.about.json` sets it up: what the shop stands for, as feature
 * blocks with their icons above the text, then a warehouse photo beside how it operates and the company behind it. The
 * photo and the copy sit in a static row group, so merchants can reorder them, drop the photo or add to the copy.
 */
export default {
  title: 'Sections/About/Principles',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
};

export const Principles = {
  render: templateSection('page.about', 'about-principles'),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Prêts' })).toBeVisible();
    await expect(canvas.getByText("Before the bout, you settle into your stance. Here's ours.")).toBeVisible();
    for (const label of ['Built for clubs', 'Fair pricing', 'Direct sourcing', 'Real support']) await expect(canvas.getByText(label)).toBeVisible();
    await expect(canvas.getByText('How we operate')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Our own stock, our own team' })).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeVisible();
    await expect(canvas.getByText(/We're a true direct retailer/)).toBeVisible();
    await expect(canvas.getByText(/Every question, order, and return comes back to our own team/)).toBeVisible();
    await expect(canvas.getByText(/operated by Fencing Club LLC/)).toBeVisible();
  },
};

/** Without the photo, the copy takes the row on its own. */
export const WithoutPhoto = {
  render: section('about-principles', {
    staticBlocks: [
      {
        id: 'operations',
        type: 'group',
        settings: { direction: 'row', gap: 'xl', align: 'center' },
        blocks: [
          {
            id: 'copy',
            type: 'group',
            settings: { direction: 'column', gap: 'lg' },
            blocks: [
              { id: 'heading', type: 'heading', settings: { heading: 'Our own stock, our own team', tag: 'h3', size: 'md' } },
              { id: 'text', type: 'text', settings: { text: '<p>We hold our own inventory.</p>', style: 'lead' } },
            ],
          },
        ],
      },
    ],
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 3, name: 'Our own stock, our own team' })).toBeVisible();
    await expect(canvas.getByText('We hold our own inventory.')).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeNull();
  },
};
