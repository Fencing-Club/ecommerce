import { expect } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/journal-highlights.liquid` as `templates/index.json` sets it up: the Journal's three latest posts under a
 * heading.
 */
export default {
  title: 'Sections/Home/Journal highlights',
  loaders: [loadStylesheet('section-shell.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('index', 'journal-highlights'),
};

export const Posts = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'From the journal' })).toBeVisible();
    await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual([
      'How to wash fencing whites without damaging them',
      'How to structure a 90-minute fencing practice',
      'How to set up electrical fencing pistes for club practice',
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

/** In the theme editor, a section with no posts shows its heading and a placeholder, so the merchant can find it. */
export const NoPostsInEditor = {
  render: templateSection('index', 'journal-highlights', { globals: { request: { design_mode: true } } }),
  args: { blog: 'missing' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'From the journal' })).toBeVisible();
    await expect(canvas.getByText('Choose a blog with posts to show its three latest here.')).toBeVisible();
  },
};
