import { expect, within } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { pages } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-size-charts.liquid` as `templates/page.size-charts.json` sets it up: every size chart the store has,
 * under the groups the theme's Size charts settings pick, in their order. The charts and groups are the content
 * pack's.
 */
export default {
  title: 'Sections/Size charts/Directory',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('size-chart.css')],
  render: templateSection('page.size-charts', 'main-size-charts', { variables: { page: pages['size-charts'] } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Size charts' })).toBeVisible();
    const groups = canvas.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    await expect(groups).toEqual(['Masks', 'Jackets', 'Pants', 'Gloves', 'Underarm Protectors', 'Chest Protectors', 'Footwear']);
    const footwear = within(canvas.getByRole('heading', { level: 2, name: 'Footwear' }).closest('section'));
    await expect(footwear.getAllByRole('link').map((link) => link.textContent.trim())).toEqual(['Standard socks', 'Elite competition socks']);
    await expect(canvas.getByRole('link', { name: 'Masks' })).toHaveAttribute('href', '/pages/size-charts/masks');
  },
};
