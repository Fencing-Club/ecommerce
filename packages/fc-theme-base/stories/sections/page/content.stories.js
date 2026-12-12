import { expect } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';

const blocks = [
  {
    id: 'header',
    type: 'group',
    settings: { direction: 'column', gap: 'md', align: 'start' },
    blocks: [
      { id: 'eyebrow', type: 'text', settings: { text: '<p>From Fencing Club</p>', style: 'eyebrow' } },
      { id: 'heading', type: 'heading', settings: { heading: 'A fencing-only shop', size: 'xl' } },
    ],
  },
  { id: 'intro', type: 'text', settings: { text: '<p>Dependable gear, fair prices, and support from people who fence.</p>', style: 'lead' } },
  { id: 'button', type: 'button', settings: { label: 'Shop all gear', link: '/collections/all' } },
];

/**
 * `sections/content.liquid` as its preset adds it, with a button: any blocks in a column on the homepage's section
 * shell, for building a new page.
 */
export default {
  title: 'Sections/Page/Content',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css')],
  render: section('content', { blocks }),
};

export const PageWidth = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('From Fencing Club')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'A fencing-only shop' })).toBeVisible();
    await expect(canvas.getByText('Dependable gear, fair prices, and support from people who fence.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all gear' })).toHaveAttribute('href', '/collections/all');
  },
};

/** Narrow centers the blocks in the reading column of the page and article templates. */
export const Narrow = {
  args: { width: 'narrow' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'A fencing-only shop' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all gear' })).toBeVisible();
  },
};

/** The shell's own settings: a muted background, loose space above and below, and an anchor for links to jump to. */
export const MutedWithAnchor = {
  args: { surface: 'muted', spacing: 'loose', anchor: 'Our shop' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.ownerDocument.getElementById('our-shop')).toContainElement(canvas.getByRole('heading', { level: 2 }));
  },
};

/** On the dark background, the blocks take the light color roles. */
export const Dark = {
  args: { surface: 'inverted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'A fencing-only shop' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all gear' })).toBeVisible();
  },
};
