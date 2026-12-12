import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-story.liquid` as `templates/page.about.json` sets it up: how the shop began, with its belief line set
 * as a quote and a full-width photo under the text. The hero's "Read our story" button points at it.
 */
export default {
  title: 'Sections/About/Story',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-story'),
};

export const Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: "It started in other people's clubs" })).toBeVisible();
    await expect(canvas.getByText(/Before Fencing Club, we spent years/)).toBeVisible();
    await expect(canvas.getByText('Cost and access should never stand between a fencer and the sport.')).toBeVisible();
    await expect(canvas.getByText(/So in 2023 we opened Fencing Club/)).toBeVisible();
    await expect(canvasElement.querySelector('#our-story img')).toBeVisible();
    await expect(canvasElement.querySelector('#our-story')).toContainElement(canvas.getByRole('heading', { level: 2 }));
  },
};
