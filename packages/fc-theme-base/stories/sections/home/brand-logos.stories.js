import { expect } from 'storybook/test';
import { brandLogos } from '../../fixtures.js';
import { loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/brand-logos.liquid`: the brands the shop carries, each logo a `_logo` block. The homepage uses the open
 * layout, which spaces them on the page; the About page uses the boxed one, a bordered grid on a muted band.
 */
export default {
  title: 'Sections/Home/Brand logos',
  loaders: [loadStylesheet('section-shell.css')],
  parameters: { layout: 'fullscreen' },
};

/** As `templates/index.json` sets it up. */
export const Logos = {
  render: templateSection('index', 'brand-logos'),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Official dealer for the sport’s best brands' })).toBeVisible();
    await expect(canvasElement.querySelectorAll('img')).toHaveLength(8);
  },
};

/** As `templates/page.about.json` sets it up: boxed, with a lead under the heading. */
export const AboutPage = {
  render: templateSection('page.about', 'brand-logos'),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Official dealer for the brands fencers trust' })).toBeVisible();
    await expect(canvas.getByText(/Every product is genuine and homologated/)).toBeVisible();
    await expect(canvasElement.querySelectorAll('img')).toHaveLength(8);
  },
};

/** A logo with a link goes to the brand's collection. */
export const LinkedLogo = {
  render: section('brand-logos', { blocks: [{ id: 'fwf', type: '_logo', settings: { image: brandLogos[0], link: '/collections/fwf' } }] }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'FWF' })).toHaveAttribute('href', '/collections/fwf');
  },
};
