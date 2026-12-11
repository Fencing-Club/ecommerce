import { expect } from 'storybook/test';
import { templateSection } from '../../templates.js';

/**
 * `sections/journal-highlights.liquid` as `templates/index.json` sets it up: the Journal's three latest posts under a
 * heading.
 */
export default {
  title: 'Sections/Home/Journal highlights',
  parameters: { layout: 'fullscreen' },
  render: templateSection('index', 'journal-highlights'),
};

export const Posts = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'From the journal' })).toBeVisible();
    await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual([
      'How to choose your first foil',
      'Caring for your FIE mask',
      'Footwork drills for faster lunges',
    ]);
    await expect(canvas.getByRole('link', { name: 'View all posts' })).toHaveAttribute('href', '/blogs/journal');
  },
};

/** With no posts to show, the section is left out. */
export const NoPosts = {
  args: { blog: 'missing' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading')).toBeNull();
  },
};
