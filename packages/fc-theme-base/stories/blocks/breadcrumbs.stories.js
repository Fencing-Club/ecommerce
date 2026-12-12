import { expect, within } from 'storybook/test';
import { collectionMenu, collectionPage, productPageProduct } from '../fixtures.js';
import { block } from '../liquid.js';
import { blogs, linklists } from '../store.js';

const journal = blogs.journal;
const article = journal.articles[0];
const trail = (canvas) => within(canvas.getByRole('navigation', { name: 'Breadcrumb' }));
const at = (page_type, objects = {}) => block('breadcrumbs', { globals: { request: { page_type }, ...collectionMenu, ...objects } });

/**
 * `blocks/breadcrumbs.liquid`: the trail for the page it's on, for a hero that shows its own breadcrumbs. It renders
 * `ui-breadcrumbs`, as the Breadcrumbs section does; products and collections follow the main menu.
 */
export default {
  title: 'Blocks/Breadcrumbs',
};

export const Page = {
  render: at('page', { page: { title: 'Size charts' } }),
  play: async ({ canvas }) => {
    await expect(trail(canvas).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(trail(canvas).getByText('Size charts')).toHaveAttribute('aria-current', 'page');
  },
};

export const WithParentPage = {
  render: at('page', { page: { title: 'Masks' } }),
  args: { parent_page: { title: 'Size charts', url: '/pages/size-charts' } },
  play: async ({ canvas }) => {
    await expect(trail(canvas).getByRole('link', { name: 'Size charts' })).toHaveAttribute('href', '/pages/size-charts');
    await expect(trail(canvas).getByText('Masks')).toHaveAttribute('aria-current', 'page');
  },
};

/** A collection's trail follows the main menu, as the collection banner's does. */
export const Collection = {
  render: at('collection', { collection: collectionPage({ handle: 'mens-uniforms', title: 'Mens Uniforms' }), linklists }),
  play: async ({ canvas }) => {
    await expect(trail(canvas).getByRole('link', { name: 'Clothing' })).toHaveAttribute('href', '/collections/clothing');
    await expect(trail(canvas).getByRole('link', { name: 'Uniforms' })).toHaveAttribute('href', '/collections/uniforms');
    await expect(trail(canvas).getByText('Men')).toHaveAttribute('aria-current', 'page');
  },
};

export const Product = {
  render: at('product', { product: productPageProduct(9204) }),
  play: async ({ canvas }) => {
    await expect(trail(canvas).getByRole('link', { name: 'Men' })).toHaveAttribute('href', '/collections/mens-uniforms');
    await expect(trail(canvas).getByText('Novus Underarm Protector 350N')).toHaveAttribute('aria-current', 'page');
  },
};

/** An article reads Home, the Journal, its first tag, then its title. */
export const Article = {
  render: at('article', { article, blog: journal }),
  play: async ({ canvas }) => {
    await expect(trail(canvas).getByRole('link', { name: journal.title })).toHaveAttribute('href', journal.url);
    const tag = article.tags[0];
    await expect(trail(canvas).getByRole('link', { name: tag })).toHaveAttribute('href', `${journal.url}/tagged/${tag.toLowerCase()}`);
    await expect(trail(canvas).getByText(article.title)).toHaveAttribute('aria-current', 'page');
  },
};

/** The Journal filtered by a tag names the tag as its articles list it. */
export const BlogTag = {
  render: at('blog', { blog: journal, current_tags: [article.tags[0].toLowerCase()] }),
  play: async ({ canvas }) => {
    await expect(trail(canvas).getByRole('link', { name: journal.title })).toHaveAttribute('href', journal.url);
    await expect(trail(canvas).getByText(article.tags[0])).toHaveAttribute('aria-current', 'page');
  },
};
