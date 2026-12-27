import { expect, within } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-timeline.liquid` as `templates/page.about.json` sets it up: the shop's journey on a shaded track, with
 * a legend for the dots and a note on planned dates. Each step is a `_milestone` block, done, in progress or planned;
 * planned ones are muted.
 */
export default {
  title: 'Sections/About/Timeline',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-timeline'),
};

export const Timeline = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Allez' })).toBeVisible();
    const steps = canvas.getAllByRole('heading', { level: 3 }).slice(1);
    await expect(steps.map((step) => step.textContent.trim())).toEqual([
      'Fencing Club is founded',
      'Online only, on purpose',
      'Authorized dealer',
      'Club and team kits',
      'Our own certified masks',
      'FIE blades from UNIC',
      'An 800N uniform',
      'Club management platform',
      'White-label fencing store',
    ]);
    await expect(canvas.getByText('Dates for planned work are targets and may move.')).toBeVisible();
    // The legend names each kind of dot once; the four planned milestones and the one in progress carry pills.
    await expect(canvas.getByText('Done')).toBeVisible();
    await expect(canvas.getAllByText('Planned')).toHaveLength(5);
    const masks = canvas.getByRole('heading', { name: 'Our own certified masks' }).closest('.about-milestone');
    await expect(within(masks).getByText('In progress')).toBeVisible();
    const founded = canvas.getByRole('heading', { name: 'Fencing Club is founded' }).closest('.about-milestone');
    await expect(within(founded).getByText('2023')).toBeVisible();
    await expect(within(founded).queryByText('Planned')).toBeNull();
  },
};
