import { expect, within } from 'storybook/test';
import { section } from '../../liquid.js';
import { blogs } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-blog.liquid` as `templates/blog.json` sets it up, on the store's Journal: the static Breadcrumbs block,
 * the static header group with the page's heading and intro, tag filters in the template's order, the newest article
 * as the feature, then the rest as cards. A tag's page adds the tag to the breadcrumbs.
 */
export default {
  title: 'Sections/Journal/Blog',
  parameters: { layout: 'fullscreen' },
  render: templateSection('blog', 'main-blog', { variables: { blog: blogs.journal } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const breadcrumb = canvas.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(within(breadcrumb).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(within(breadcrumb).getByText('The Journal')).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('heading', { level: 1, name: 'The Journal' })).toBeVisible();
    await expect(canvas.getByText(/Technique, gear guides, and stories/)).toBeVisible();

    const filters = canvas.getByRole('navigation', { name: 'Filter articles by tag' });
    await expect(within(filters).getAllByRole('link').map((link) => link.textContent.trim())).toEqual(['All', 'Technique', 'Gear', 'Training', 'Competition', 'Club Life']);
    await expect(within(filters).getByRole('link', { name: 'Gear' })).toHaveAttribute('href', '/blogs/journal/tagged/gear');

    const feature = canvas.getByRole('heading', { level: 2, name: 'How to wash fencing whites without damaging them' });
    await expect(within(feature).getByRole('link')).toHaveAttribute('href', '/blogs/journal/how-to-wash-fencing-whites-without-damaging-them');
    await expect(canvas.getByText('By Fencing Club')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Read article' })).toHaveAttribute('href', '/blogs/journal/how-to-wash-fencing-whites-without-damaging-them');
    const archive = canvas.getByRole('region', { name: 'Past articles' });
    await expect(within(archive).getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent.trim())).toEqual([
      'How to structure a 90-minute fencing practice',
      'How to set up electrical fencing pistes for club practice',
      'How to find and repair dead spots on a fencing lamé',
      'How a fencing uniform should fit',
      'Flying with fencing weapons and gear',
      'Fencing glove rules and fit for foil, epee, and saber',
    ]);
  },
};

export const Tag = {
  render: templateSection('blog', 'main-blog', { variables: { blog: blogs.journal, current_tags: ['gear'] } }),
  play: async ({ canvas }) => {
    const breadcrumb = canvas.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(within(breadcrumb).getByRole('link', { name: 'The Journal' })).toHaveAttribute('href', '/blogs/journal');
    // The tag reads as the articles write it.
    await expect(within(breadcrumb).getByText('Gear')).toHaveAttribute('aria-current', 'page');
    const filters = canvas.getByRole('navigation', { name: 'Filter articles by tag' });
    await expect(within(filters).getByRole('link', { name: 'Gear' })).toHaveAttribute('aria-current', 'page');
  },
};

/** The header group takes other blocks too, such as an eyebrow over the heading. */
export const Eyebrow = {
  render: section('main-blog', {
    staticBlocks: [
      { id: 'breadcrumbs', type: 'breadcrumbs', settings: {} },
      {
        id: 'header',
        type: 'group',
        settings: { direction: 'column', gap: 'md', align: 'stretch' },
        blocks: [
          { id: 'eyebrow', type: 'text', settings: { text: '<p>From the club</p>', style: 'eyebrow' } },
          { id: 'heading', type: 'heading', settings: { heading: 'The Journal', tag: 'h1', size: 'xl' } },
        ],
      },
    ],
    variables: { blog: blogs.journal },
    globals: { request: { page_type: 'blog' } },
  }),
  play: async ({ canvas }) => {
    const heading = canvas.getByRole('heading', { level: 1, name: 'The Journal' });
    const eyebrow = canvas.getByText('From the club');
    await expect(eyebrow.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.queryByText(/Technique, gear guides, and stories/)).toBeNull();
  },
};
