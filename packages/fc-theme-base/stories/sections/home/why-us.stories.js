import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/why-us.liquid` as `templates/index.json` sets it up: a photo beside the shop's case. The photo is a static
 * image block; the rest are theme blocks.
 */
export default {
  title: 'Sections/Home/Why us',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('index', 'why-us'),
};

export const Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector('img')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Trusted by competitive fencers, clubs, and coaches nationwide' })).toBeVisible();
    await expect(canvas.getByText('Ships in 1 business day')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Get advice' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getByRole('link', { name: 'Returns policy' })).toHaveAttribute('href', '/pages/refund-policy');
  },
};
