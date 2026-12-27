import { expect, within } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-clubs.liquid` as `templates/page.about.json` sets it up: the clubs the team fences at. Each club is a
 * `_club` block, and the dark band under them is the static `_clubs-callout` block.
 */
export default {
  title: 'Sections/About/Clubs',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
};

export const Clubs = {
  render: templateSection('page.about', 'about-clubs'),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'The clubs we call home' })).toBeVisible();
    const names = canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim());
    await expect(names).toEqual(['Kaizen Academy', 'Olympic Epee Masters', 'Rain City Fencing Center', 'Salle Auriol Seattle', 'Free delivery to our home clubs']);
    await expect(canvas.getByRole('link', { name: 'Visit site: Salle Auriol Seattle' })).toHaveAttribute('href', 'https://salleauriol.com');
    await expect(canvas.getAllByRole('link', { name: /^Visit site/ })).toHaveLength(4);
    const kaizen = canvas.getByRole('heading', { name: 'Kaizen Academy' }).parentElement;
    await expect(within(kaizen).getByText('Redmond, WA')).toBeVisible();
    await expect(within(kaizen).getByText('Épée')).toBeVisible();
  },
};

/** A club with no website shows no link. */
export const WithoutSite = {
  render: section('about-clubs', {
    blocks: [{ id: 'club', type: '_club', settings: { discipline: 'Foil', name: 'Rain City Fencing Center', location: 'Bellevue, WA', link: '' } }],
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 3, name: 'Rain City Fencing Center' })).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
