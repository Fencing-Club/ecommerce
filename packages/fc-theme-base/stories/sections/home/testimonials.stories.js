import { expect, waitFor } from 'storybook/test';
import { loadScript, loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/testimonials.liquid` as `templates/index.json` sets it up: customer quotes in a carousel, three at a time on
 * desktop. Each is a `_testimonial` block.
 */
export default {
  title: 'Sections/Home/Testimonials',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-home.css'), loadScript('fc-carousel.js')],
  render: templateSection('index', 'testimonials'),
};

export const Quotes = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Loved by the fencing community' })).toBeVisible();
    await expect(canvas.getByText('Marguerite Lavoie')).toBeVisible();
    await expect(canvas.getAllByRole('img', { name: '5 out of 5 stars' }).length).toBeGreaterThanOrEqual(3);
    await userEvent.click(canvas.getByRole('button', { name: 'Next testimonial' }));
    await waitFor(() => expect(canvas.getByRole('tab', { name: 'Testimonial 2' })).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(canvas.getByText('Priya Raman')).toBeVisible());
  },
};
