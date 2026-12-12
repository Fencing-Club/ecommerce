import { expect, userEvent, waitFor, within } from 'storybook/test';
import { cardProducts, collectionFilters as f, collectionMenu, searchPage } from '../../fixtures.js';
import { loadModule, loadScript, loadStylesheet } from '../../liquid.js';
import { blogs, pages } from '../../store.js';
import { templateSection } from '../../templates.js';

// Shopify's search filters, as Search & Discovery sets them up for products.
const filters = (on = {}) => [f.availability(), f.price(), f.protection(on.protection), f.fie(), f.brand(on.brand)];

const results = (search, blocks) => templateSection('search', 'main-search', { variables: { search }, globals: { routes: collectionMenu.routes }, blocks });

/**
 * `sections/main-search.liquid` as `templates/search.json` sets it up: the search form and result count, the matching
 * products with the filter drawer and sort, then pages and Journal articles. Shopify drops pages and articles once a
 * product filter is on, so a notice says so. With no results it suggests Theme settings > Popular collections and links
 * to the contact page. Its Support band block, under that, starts hidden.
 */
export default {
  title: 'Sections/Search/Results',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-main-search.css'), loadStylesheet('component-collection-filters.css'), loadModule('collection-filters.js'), loadScript('ui-select.js')],
};

export const Results = {
  render: results(searchPage({ terms: 'fencing', filters: filters(), pages: [pages['shipping-policy']], articles: [blogs.journal.articles[0]] })),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Search results' })).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: 'Search products, guides and help' })).toHaveValue('fencing');
    await expect(canvas.getByText('5 results found for “fencing”')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: '3 matching products' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Saber Electric Pro-Grip Glove 800N (FIE)' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Filters' })).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: /Sort/ })).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { level: 2, name: '2 related reads' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shipping Policy' })).toHaveAttribute('href', '/pages/shipping-policy');
    await expect(canvas.getByRole('heading', { level: 3, name: blogs.journal.articles[0].title })).toBeVisible();
  },
};

/** The filters open in a drawer and apply together. */
export const FilterDrawer = {
  render: Results.render,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    const drawer = await waitFor(() => canvas.getByRole('dialog', { name: 'Filters' }));
    await expect(within(drawer).getByRole('button', { name: 'Apply' })).toBeVisible();
    await expect(within(drawer).getByText('Brand')).toBeVisible();
  },
};

/** A product filter is on, so Shopify leaves out pages and articles and the page says why. */
export const FiltersOn = {
  render: results(searchPage({ terms: 'fencing', products: [cardProducts.sale], filters: filters({ brand: ['FWF'] }) })),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Remove FWF' })).toBeVisible();
    await expect(canvas.getByText('Pages and articles are hidden while product filters are active.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/search?q=fencing&options%5Bprefix%5D=last');
    await expect(canvas.queryByRole('heading', { name: /related read/ })).toBeNull();
  },
};

/** Nothing matches, so the page offers the popular collections and a way to ask. */
export const NoResults = {
  render: results(searchPage({ terms: 'trampoline', products: [] })),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'No results for “trampoline”' })).toBeVisible();
    await expect(canvas.getByText('Check the spelling, or try a broader term.')).toBeVisible();
    await expect(canvas.getAllByRole('link', { name: 'Weapons' })[0]).toHaveAttribute('href', '/collections/weapons');
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Looking for something we no longer stock?' })).toBeNull();
  },
};

/** With its Support band block shown, the band follows the help prompt, with the 404 page's copy. */
export const NoResultsWithSupportBand = {
  render: results(searchPage({ terms: 'trampoline', products: [] }), { 'support-band': { disabled: false } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Looking for something we no longer stock?' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Browse all gear' })).toHaveAttribute('href', '/collections/all');
    await expect(canvas.getAllByRole('link', { name: 'Contact us' })).toHaveLength(2);
  },
};
