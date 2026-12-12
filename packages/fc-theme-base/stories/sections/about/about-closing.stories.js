import { expect } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-closing.liquid` as `templates/page.about.json` sets it up: the About page's last chapter, an
 * invitation to get in touch, on a dark panel. The panel's copy and its button each sit in a static group.
 */
export default {
  title: 'Sections/About/Closing',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
};

export const Closing = {
  render: templateSection('page.about', 'about-closing'),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'La belle' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: "We're just getting started." })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'We back the people building this sport.' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Get in touch' })).toHaveAttribute('href', '/pages/contact');
  },
};

/** The button sits in a static group, so a merchant can add a second action beside it. */
export const TwoActions = {
  render: section('about-closing', {
    staticBlocks: [
      {
        id: 'actions',
        type: 'group',
        settings: { direction: 'row', gap: 'sm', align: 'center' },
        blocks: [
          { id: 'contact', type: 'button', settings: { label: 'Get in touch', link: '/pages/contact', style: 'primary', size: 'lg' } },
          { id: 'programs', type: 'button', settings: { label: 'See our programs', link: '/pages/programs', style: 'outline', size: 'lg' } },
        ],
      },
    ],
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Get in touch' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getByRole('link', { name: 'See our programs' })).toHaveAttribute('href', '/pages/programs');
  },
};
