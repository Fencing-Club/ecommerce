import { expect, waitFor } from 'storybook/test';
import { loadScript, loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/testimonials.liquid` as `templates/index.json` sets it up: customer quotes in a carousel, three at a time on
 * desktop. Each is a `_testimonial` block, with its stars drawn by `ui-rating`.
 */
export default {
  title: 'Sections/Home/Testimonials',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css'), loadScript('fc-carousel.js')],
};

export const Quotes = {
  render: templateSection('index', 'testimonials'),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Loved by the fencing community' })).toBeVisible();
    await expect(canvas.getByText('Marguerite Lavoie')).toBeVisible();
    await expect(canvas.getAllByRole('img', { name: 'Rated 5.0 out of 5' }).length).toBeGreaterThanOrEqual(3);
    await userEvent.click(canvas.getByRole('button', { name: 'Next testimonial' }));
    await waitFor(() => expect(canvas.getByRole('tab', { name: 'Testimonial 2' })).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(canvas.getByText('Priya Raman')).toBeVisible());
  },
};

const quote = (id, rating) => ({
  id,
  type: '_testimonial',
  settings: { quote: 'The fit guidance was spot on.', name: 'Yuki Tanaka', role: 'Foil coach', rating },
});

/** A rating under five shows its empty stars too; a rating of 0 hides the stars. */
export const Ratings = {
  render: section('testimonials', { blocks: [quote('four', 4), quote('none', 0)] }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('img')).toHaveLength(1);
    await expect(canvas.getByRole('img', { name: 'Rated 4.0 out of 5' })).toBeVisible();
  },
};

/** On a dark background the quote cards and their stars turn light with it. */
export const Dark = {
  render: templateSection('index', 'testimonials'),
  args: { surface: 'inverted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Loved by the fencing community' })).toBeVisible();
    await expect(canvas.getByText('Marguerite Lavoie')).toBeVisible();
  },
};
