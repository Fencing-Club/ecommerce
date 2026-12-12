import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/featured-picks.liquid` as `templates/index.json` sets it up: three pick cards, two stacked beside one tall.
 * Each card is a `_pick-card` block with `_pick-link` blocks.
 */
export default {
  title: 'Sections/Home/Featured picks',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('index', 'featured-picks'),
};

export const Picks = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Featured picks' })).toBeVisible();
    await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual([
      'Build Your Own Kit',
      'Weapon Builder',
      'Team Fencing Bag',
    ]);
    await expect(canvas.getByRole('link', { name: 'Épée Kits' })).toHaveAttribute('href', '/collections/epee-kits');
    await expect(canvas.getByRole('link', { name: 'Wheel Bags' })).toHaveAttribute('href', '/collections/wheel-bags');
  },
};

/**
 * The shell's own settings: a dark background, compact space above and below, and an anchor that links ending in
 * #gear-up jump to. Every homepage and About section shell has them.
 */
export const DarkAndCompact = {
  args: { surface: 'inverted', spacing: 'compact', anchor: 'Gear up' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Featured picks' })).toBeVisible();
    await expect(canvasElement.ownerDocument.getElementById('gear-up')).toContainElement(canvas.getByRole('heading', { level: 2 }));
  },
};
