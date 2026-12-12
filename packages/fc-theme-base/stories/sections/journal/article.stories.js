import { expect, within } from 'storybook/test';
import { loadScript } from '../../liquid.js';
import { blogs } from '../../store.js';
import { templateSection } from '../../templates.js';

const journal = blogs.journal;
const routes = { root_url: '/', search_url: '/search', cart_url: '/cart', all_products_collection_url: '/collections/all' };

/**
 * `sections/main-article.liquid` as `templates/article.json` sets it up, on a store Journal article: breadcrumbs
 * through the Journal and the article's first tag, the title, photo, share button and content blocks, then links into
 * the shop and the next articles to read.
 */
export default {
  title: 'Sections/Journal/Article',
  // The layout loads the disclosure the share button builds on; the button's own script tag loads `share.js`.
  loaders: [loadScript('details-disclosure.js')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('article', 'main-article', {
    variables: { article: journal.articles.find((article) => article.handle === 'how-to-choose-your-first-foil'), blog: journal },
    globals: { routes },
  }),
};

export const Default = {
  play: async ({ canvas }) => {
    const breadcrumb = canvas.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(within(breadcrumb).getByRole('link', { name: 'The Journal' })).toHaveAttribute('href', '/blogs/journal');
    await expect(within(breadcrumb).getByRole('link', { name: 'Technique' })).toHaveAttribute('href', '/blogs/journal/tagged/technique');
    await expect(within(breadcrumb).getByText('How to choose your first foil')).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('heading', { level: 1, name: 'How to choose your first foil' })).toBeVisible();
    await expect(canvas.getByText(/min read/)).toBeVisible();
    await expect(canvas.getByText(/Your first foil sets the tone/)).toBeVisible();

    const explore = canvas.getByRole('navigation', { name: 'Explore Fencing Club' });
    await expect(within(explore).getByRole('link', { name: /Contact us/ })).toHaveAttribute('href', '/pages/contact');
    await expect(within(explore).getByRole('link', { name: /How we operate/ })).toHaveAttribute('href', '/pages/shipping-policy');
    await expect(within(explore).getByRole('link', { name: /Starter kits/ })).toHaveAttribute('href', '/collections/starter-kits');
    const categories = canvas.getByRole('navigation', { name: 'Shop by category' });
    await expect(within(categories).getByRole('link', { name: /Masks/ })).toHaveAttribute('href', '/collections/masks');

    // Keep reading lists the other articles, not this one.
    const related = canvas.getByRole('region', { name: 'Keep reading' });
    await expect(within(related).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual([
      'How to wash fencing whites without damaging them',
      'How to structure a 90-minute fencing practice',
      'How to set up electrical fencing pistes for club practice',
    ]);
    await expect(canvas.getByRole('link', { name: 'Back to blog' })).toHaveAttribute('href', '/blogs/journal');
  },
};

const comments = [
  { id: 1, author: 'Sam Lee', content: '<p>The grip section helped my daughter pick her first foil.</p>', created_at: '2026-11-02T10:00:00Z', status: 'published' },
  { id: 2, author: 'Priya Shah', content: '<p>Would love the same guide for sabre.</p>', created_at: '2026-11-05T16:30:00Z', status: 'published' },
];

/** With comments on, each comment ends with its author and date, then the form to leave one. */
export const Comments = {
  render: templateSection('article', 'main-article', {
    variables: {
      article: { ...journal.articles[0], comments, comments_count: comments.length },
      blog: { ...journal, 'comments_enabled?': true },
    },
    globals: { routes },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: '2 comments' })).toBeVisible();
    const first = canvas.getByText(/The grip section/).closest('article');
    await expect(within(first).getByText('Sam Lee')).toBeVisible();
    await expect(within(first).getByText('November 2, 2026')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Leave a comment' })).toBeVisible();
  },
};
