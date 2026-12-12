import { expect, waitFor, within } from 'storybook/test';
import { articles, products } from '../fixtures.js';
import { loadScript, renderLiquid, settings, snippet } from '../liquid.js';
import header, { OverHeroPhoto } from '../sections/header/header.stories.js';
import { templateSection } from '../templates.js';

const suggestUrl = '/story/search/suggest';
const category = (title, count) => ({ title, url: `#${title.toLowerCase()}`, products_count: count });
// Theme settings > Popular collections.
const searchGlobals = {
  settings: {
    ...settings,
    predictive_search_enabled: true,
    predictive_search_show_price: true,
    popular_collections: [category('Masks', 12), category('Jackets', 18), category('Weapons', 24)],
  },
  routes: { root_url: '/', search_url: '/search' },
};

// What Shopify's predictive search returns for a query, rendered by the theme's predictive-search section.
const results = (terms) => {
  const found = terms.toLowerCase().startsWith('fenc');
  const resources = found
    ? {
        queries: [{ text: 'fencing socks', styled_text: '<mark>fenc</mark>ing socks', url: '#fencing-socks' }],
        collections: [{ title: 'Footwear', products_count: 6, url: '#footwear' }],
        products,
        articles: [articles[0]],
        pages: [],
      }
    : { queries: [], collections: [], products: [], articles: [], pages: [] };
  const section = renderLiquid('predictive-search', { predictive_search: { performed: true, terms, resources } }, searchGlobals);
  return `<div id="shopify-section-predictive-search">${section}</div>`;
};

// Answers the theme's suggest requests in the browser. `searchDelay` holds a response back to show the loading state.
const searchApi = ({ parameters }) => {
  window.routes = { ...window.routes, search_url: '/search', predictive_search_url: suggestUrl };
  window.storySearchDelay = parameters.searchDelay ?? 0;
  try {
    localStorage.removeItem('fc:recent-searches');
  } catch {
    // Recent searches are optional; without storage the idle panel shows only categories.
  }
  if (!window.storySearchFetch) {
    const original = window.fetch.bind(window);
    window.storySearchFetch = true;
    window.fetch = (input, init) => {
      const url = new URL(String(input), window.location.href);
      if (url.pathname !== suggestUrl) return original(input, init);
      return new Promise((resolve) => {
        setTimeout(() => resolve(new Response(results(url.searchParams.get('q') || ''))), window.storySearchDelay);
      });
    };
  }
};

const loadSearch = async () => {
  await loadScript('search-form.js')();
  await loadScript('predictive-search.js')();
};

/**
 * `snippets/ui-search-form.liquid` with predictive search: popular categories before typing, then suggestions,
 * categories, products and guides from `sections/predictive-search.liquid`.
 */
export default {
  title: 'Components/Predictive search',
  loaders: [searchApi, loadSearch],
  render: (args) =>
    `<div style="max-width: 72rem; min-height: 64rem">${snippet('ui-search-form', {
      stylesheets: ['component-predictive-search.css', 'section-main-search.css'],
      globals: searchGlobals,
    })(args)}</div>`,
  args: { input_id: 'StorySearch', label: 'Search products, guides and help', button_label: 'Search' },
};

const field = (canvas) => canvas.getByRole('combobox', { name: 'Search products, guides and help' });

export const Idle = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(field(canvas));
    await waitFor(() => expect(canvas.getByRole('link', { name: /Masks/ })).toBeVisible());
    await expect(canvas.getByRole('link', { name: /Jackets/ })).toBeVisible();
  },
};

export const Results = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(field(canvas), 'fenc');
    await waitFor(() => expect(canvas.getByRole('link', { name: /fencing socks/ })).toBeVisible());
    await expect(canvas.getByRole('link', { name: /Footwear/ })).toBeVisible();
    await expect(canvas.getByText('Novus Mens Jacket 350N')).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Choosing your first fencing kit/ })).toBeVisible();
  },
};

export const NoResults = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(field(canvas), 'zzz');
    await waitFor(() => expect(canvas.getByText('No results for “zzz”')).toBeVisible());
    await expect(canvas.getByRole('link', { name: /Masks/ })).toBeVisible();
  },
};

export const Loading = {
  parameters: { searchDelay: 60000 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.type(field(canvas), 'fenc');
    await waitFor(() => expect(canvasElement.querySelector('predictive-search')).toHaveAttribute('loading'));
    await expect(canvasElement.querySelector('.predictive-search__skeleton')).toBeVisible();
  },
};

// The header's search, whose suggestions panel is its static Search block in `sections/header-group.json`, at a width
// where the search sits by the account and cart icons. `settings` replaces the block's settings.
const headerSearch = (settings) => ({
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  loaders: [...header.loaders, loadScript('details-modal.js')],
  render: templateSection('header-group', 'header', {
    globals: { request: { page_type: 'collection' } },
    blocks: settings ? { search: { settings } } : {},
  }),
});

const remember = (...terms) => localStorage.setItem('fc:recent-searches', JSON.stringify(terms));
const openSearch = (canvas, userEvent) => userEvent.click(canvas.getByRole('button', { name: 'Search' }));

/**
 * The header's search as the Search block ships: the shopper's recent searches beside the first five of Theme settings >
 * Popular collections, under Popular categories.
 */
export const HeaderSuggestions = {
  ...headerSearch(),
  play: async ({ canvas, userEvent }) => {
    remember('foil blades');
    await openSearch(canvas, userEvent);
    const panel = await canvas.findByRole('region', { name: 'Popular categories' });
    await waitFor(() => expect(panel).toBeVisible());
    await expect(within(panel).getByText('Recent searches')).toBeVisible();
    await expect(within(panel).getByRole('link', { name: 'foil blades' })).toBeVisible();
    await expect(within(panel).getByText('Popular categories')).toBeVisible();
    await expect(within(panel).getByRole('link', { name: /Footwear/ })).toBeVisible();
    await expect(within(panel).queryByRole('link', { name: /Bags/ })).toBeNull();
  },
};

/** The Search block with recent searches off and its popular collections under a new heading, three of them. */
export const HeaderSuggestionsSettings = {
  ...headerSearch({ show_recent: false, show_popular: true, popular_heading: 'Shop by gear', popular_limit: 3 }),
  play: async ({ canvas, userEvent }) => {
    remember('foil blades');
    await openSearch(canvas, userEvent);
    const panel = await canvas.findByRole('region', { name: 'Shop by gear' });
    await waitFor(() => expect(panel).toBeVisible());
    await expect(within(panel).queryByText('Recent searches')).toBeNull();
    await expect(within(panel).getByRole('link', { name: /Weapons/ })).toBeVisible();
    await expect(within(panel).queryByRole('link', { name: /Masks/ })).toBeNull();
  },
};

/**
 * The Search block with only recent searches: before the shopper has searched there's nothing to suggest, so the search
 * opens on its field alone. Once they have, their searches show.
 */
export const HeaderRecentSearchesOnly = {
  ...headerSearch({ show_recent: true, show_popular: false, popular_heading: 'Popular categories', popular_limit: 5 }),
  play: async ({ canvas, userEvent }) => {
    await openSearch(canvas, userEvent);
    const dialog = await canvas.findByRole('dialog', { name: 'Search' });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(canvas.queryByRole('region', { name: 'Recent searches' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeVisible());

    remember('foil blades');
    await openSearch(canvas, userEvent);
    const panel = await canvas.findByRole('region', { name: 'Recent searches' });
    await waitFor(() => expect(panel).toBeVisible());
    await expect(within(panel).getByRole('link', { name: 'foil blades' })).toBeVisible();
    await expect(canvas.queryByText('Popular categories')).toBeNull();
  },
};

/** The Search block with both groups off: the search opens on its field, with no suggestions panel. */
export const HeaderWithoutSuggestions = {
  ...headerSearch({ show_recent: false, show_popular: false, popular_heading: 'Popular categories', popular_limit: 5 }),
  play: async ({ canvas, userEvent }) => {
    remember('foil blades');
    await openSearch(canvas, userEvent);
    const dialog = await canvas.findByRole('dialog', { name: 'Search' });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByRole('searchbox', { name: 'Search' })).toBeVisible();
    await expect(within(dialog).queryByText('Recent searches')).toBeNull();
    await expect(within(dialog).queryByText('Popular categories')).toBeNull();
  },
};

/** Opening the header's search puts the shopper in its field, and Escape takes them back to Search. */
export const HeaderFocus = {
  ...headerSearch(),
  play: async ({ canvas, userEvent }) => {
    await openSearch(canvas, userEvent);
    const dialog = await canvas.findByRole('dialog', { name: 'Search' });
    await waitFor(() => expect(within(dialog).getByRole('searchbox', { name: 'Search' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeVisible());
    await expect(canvas.getByRole('button', { name: 'Search' })).toHaveFocus();
  },
};
