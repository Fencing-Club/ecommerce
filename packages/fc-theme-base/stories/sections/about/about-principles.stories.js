import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-principles.liquid` as `templates/page.about.json` sets it up: what the shop stands for, as feature
 * blocks with their icons above the text, then a warehouse photo beside how it operates and the company behind it.
 */
export default {
  title: 'Sections/About/Principles',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-principles'),
};

export const Principles = {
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
