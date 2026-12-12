import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-stats.liquid` as `templates/page.about.json` sets it up: the shop's numbers on a dark band, with a
 * scoring box's lamps beside the call and the figures on a ruled scoreboard. Each figure is a `_stat` block.
 */
export default {
  title: 'Sections/About/Stats',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-stats'),
};

export const Stats = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Touché' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Measured, not marketed.' })).toBeVisible();
    await expect(canvas.getByText(/Most of what we sell is our own brand/)).toBeVisible();
    for (const [number, label] of [
      ['9,700+', 'Orders shipped'],
      ['7,400+', 'Fencers equipped'],
      ['4', 'Authorized brands'],
      ['11+', 'Countries shipped to'],
      ['0', 'Middlemen'],
    ]) {
      await expect(canvas.getByText(label).previousElementSibling).toHaveTextContent(number);
    }
  },
};
