import { expect, within } from 'storybook/test';
import { blogs } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-blog.liquid` as `templates/blog.json` sets it up, on the store's Journal: tag filters in the
 * template's order, the newest article as the feature, then the rest as cards.
 */
export default {
  title: 'Sections/Journal/Blog',
  parameters: { layout: 'fullscreen' },
  render: templateSection('blog', 'main-blog', { variables: { blog: blogs.journal } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'The Journal' })).toBeVisible();
    await expect(canvas.getByText(/Technique, gear guides, and stories/)).toBeVisible();

    const filters = canvas.getByRole('navigation', { name: 'Filter articles by tag' });
    await expect(within(filters).getAllByRole('link').map((link) => link.textContent.trim())).toEqual(['All', 'Technique', 'Gear', 'Training']);
    await expect(within(filters).getByRole('link', { name: 'Gear' })).toHaveAttribute('href', '/blogs/journal/tagged/gear');

    const feature = canvas.getByRole('heading', { level: 2, name: 'How to choose your first foil' });
    await expect(within(feature).getByRole('link')).toHaveAttribute('href', '/blogs/journal/how-to-choose-your-first-foil');
    await expect(canvas.getByText('By Fencing Club')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Read article' })).toHaveAttribute('href', '/blogs/journal/how-to-choose-your-first-foil');

    const archive = canvas.getByRole('region', { name: 'Past articles' });
    await expect(within(archive).getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent.trim())).toEqual([
      'Caring for your FIE mask',
      'Footwork drills for faster lunges',
    ]);
  },
};
