import { expect, waitFor } from 'storybook/test';
import { loadScript, snippet } from '../liquid.js';

const option = (name, value) => ({ name, value });
const collection = {
  sort_by: '',
  default_sort_by: 'best-selling',
  sort_options: [
    option('Featured', 'manual'),
    option('Best selling', 'best-selling'),
    option('Alphabetically, A-Z', 'title-ascending'),
    option('Price, low to high', 'price-ascending'),
    option('Price, high to low', 'price-descending'),
    option('Date, new to old', 'created-descending'),
  ],
};

/** `snippets/ui-sort-dropdown.liquid`: the compact sort control on collection, search and review lists, built on the Select. */
export default {
  title: 'Inputs/Sort dropdown',
  loaders: [loadScript('ui-select.js')],
  render: (args) => `<div style="max-width: 24rem">${snippet('ui-sort-dropdown')(args)}</div>`,
  args: { results: collection, sort_label: 'Sort:' },
};

/** A collection's default sort shows by its own name, the same name as in the list. */
export const Collection = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.ui-select__trigger')).toHaveTextContent('Best selling'));
  },
};

export const Search = {
  args: {
    results: { sort_by: '', default_sort_by: 'relevance', sort_options: [option('Relevance', 'relevance'), option('Price, low to high', 'price-ascending'), option('Price, high to low', 'price-descending')] },
    sort_label: 'Sort by',
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.ui-select__trigger')).toHaveTextContent('Relevance'));
  },
};

/** A list with its own options, such as reviews, which a script applies instead of the filters form. */
export const OwnOptions = {
  args: {
    results: undefined,
    id: 'ReviewSort',
    sort_label: 'Sort:',
    label: 'Sort reviews',
    options: '<option value="most_helpful">Most helpful</option><option value="created_at" selected>Most recent</option>',
  },
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(canvas.getByRole('combobox', { name: /Sort reviews/ })).toHaveTextContent('Most recent'));
    await expect(canvasElement.querySelector('facet-filters-form')).toBeNull();
  },
};
