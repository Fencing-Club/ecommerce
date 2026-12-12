import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-closing.liquid` as `templates/page.about.json` sets it up: the About page's last chapter, an
 * invitation to get in touch, on a dark panel.
 */
export default {
  title: 'Sections/About/Closing',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-closing'),
};

export const Closing = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'La belle' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: "We're just getting started." })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'We back the people building this sport.' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Get in touch' })).toHaveAttribute('href', '/pages/contact');
  },
};
