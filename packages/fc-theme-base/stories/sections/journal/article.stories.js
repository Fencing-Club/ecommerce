import { expect, within } from 'storybook/test';
import { loadScript, section } from '../../liquid.js';
import { blogs } from '../../store.js';
import { templateSection } from '../../templates.js';

const journal = blogs.journal;
const firstFoil = journal.articles.find((article) => article.handle === 'how-to-choose-your-first-foil');
const routes = { root_url: '/', search_url: '/search', cart_url: '/cart', all_products_collection_url: '/collections/all' };

/**
 * `sections/main-article.liquid` as `templates/article.json` sets it up, on a store Journal article: its `_article-title`
 * block with breadcrumbs through the Journal and the article's first tag, then the photo, share button and content
 * blocks, then links into the shop and the next articles to read.
 */
export default {
  title: 'Sections/Journal/Article',
  // The layout loads the disclosure the share button builds on; the button's own script tag loads `share.js`.
  loaders: [loadScript('details-disclosure.js')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('article', 'main-article', {
    variables: { article: firstFoil, blog: journal },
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
    await expect(canvas.getByText('2 min read')).toBeVisible();
    await expect(canvas.queryByText(/^By /)).toBeNull();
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

/** The author shows before the date when the title block's Show author is on. */
export const Author = {
  render: section('main-article', {
    blocks: [{ id: 'title', type: '_article-title', settings: { show_author: true } }],
    variables: { article: firstFoil, blog: journal },
    globals: { routes },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('By Fencing Club')).toBeVisible();
    await expect(canvas.getByText('June 18, 2026')).toBeVisible();
  },
};

/**
 * A merchant can add theme blocks between the article's own: a button after the content, in the reading column, then
 * the share button.
 */
export const WithBlocks = {
  render: section('main-article', {
    blocks: [
      { id: 'title', type: '_article-title', settings: {} },
      { id: 'featured_image', type: '_article-image', settings: {} },
      { id: 'content', type: '_article-content', settings: {} },
      { id: 'shop', type: 'button', settings: { label: 'Shop foils', link: '/collections/foil-weapons' } },
      { id: 'share', type: '_article-share', settings: {} },
    ],
    variables: { article: firstFoil, blog: journal },
    globals: { routes },
  }),
  play: async ({ canvas }) => {
    const button = canvas.getByRole('link', { name: 'Shop foils' });
    await expect(button).toHaveAttribute('href', '/collections/foil-weapons');
    const content = canvas.getByText(/Your first foil sets the tone/);
    await expect(content.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(button.compareDocumentPosition(canvas.getAllByText('Share')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
