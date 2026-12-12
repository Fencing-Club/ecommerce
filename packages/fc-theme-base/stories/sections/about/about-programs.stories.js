import { expect, within } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-programs.liquid` as `templates/page.about.json` sets it up: pricing for clubs, schools and teams. Each
 * card is a `_program` block that leads with its offer; a card with a badge, such as Coming soon, leads with its title
 * instead.
 */
export default {
  title: 'Sections/About/Programs',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-programs'),
};

export const Programs = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Pricing built for clubs, schools, and teams' })).toBeVisible();
    const titles = canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim());
    await expect(titles).toEqual(['Club member pricing', 'Bulk and team kitting', 'Club partnerships']);
    const clubPricing = canvas.getByRole('heading', { name: 'Club member pricing' }).closest('.about-program');
    await expect(within(clubPricing).getByText('15%').parentElement).toHaveTextContent('Up to 15% off house-brand gear');
    const partnerships = canvas.getByRole('heading', { name: 'Club partnerships' }).closest('.about-program');
    await expect(within(partnerships).getByText('Coming soon')).toBeVisible();
    await expect(within(partnerships).getByText('Partner clubs only')).toBeVisible();
    await expect(within(partnerships).queryByText(/%/)).toBeNull();
  },
};
