import { expect, waitFor, within } from 'storybook/test';
import { loadScript, loadStylesheet } from '../../liquid.js';
import { metaobjects } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-size-chart.liquid` as `templates/metaobject/size_chart.json` sets it up: one size chart's page, with
 * the other charts to browse beside it. Shown for the content pack's Jackets (Mens) chart.
 */
export default {
  title: 'Sections/Size charts/Chart',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('size-chart.css'), loadScript('size-chart.js')],
  render: templateSection('metaobject/size_chart', 'main-size-chart', { variables: { metaobject: metaobjects.size_chart['mens-jackets'] } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const chart = metaobjects.size_chart['mens-jackets'];
    await expect(canvas.getByRole('heading', { level: 1, name: chart.title.value })).toBeVisible();
    await expect(canvas.getByRole('navigation', { name: 'Size chart navigation' })).toBeVisible();
    // With its script running, the chart offers every size to compare and shows the first two side by side.
    await waitFor(() => expect(canvas.getByRole('group', { name: 'Sizes to compare' })).toBeVisible());
    const sizes = within(canvas.getByRole('group', { name: 'Sizes to compare' }));
    await expect(sizes.getAllByRole('button').map((size) => size.textContent.trim())).toEqual(chart.entries.value.map((entry) => entry.size_label.value));
    const table = within(canvas.getByRole('table', { name: chart.title.value }));
    await expect(table.getAllByRole('columnheader').slice(1).map((header) => header.textContent)).toEqual(chart.entries.value.slice(0, 2).map((entry) => entry.size_label.value));
  },
};
