import { expect } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import header from '../sections/header/header.stories.js';
import chart from '../sections/size-charts/chart.stories.js';
import { metaobjects } from '../store.js';
import { templatePage } from '../templates.js';

const masks = metaobjects.size_chart.masks;

/**
 * A size chart's page as `templates/metaobject/size_chart.json` stacks it, between the header and footer groups: the
 * breadcrumbs back to Size charts, then the chart beside the others to browse. Shown for the Masks chart.
 */
export default {
  title: 'Pages/Size chart page',
  parameters: { layout: 'fullscreen' },
  loaders: [header, chart, footer].flatMap((story) => story.loaders ?? []),
  render: templatePage('metaobject/size_chart', { variables: { metaobject: masks } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Size charts' })).toHaveAttribute('href', '/pages/size-charts');
    await expect(canvas.getByRole('heading', { level: 1, name: masks.title.value })).toBeVisible();
    await expect(canvas.getByRole('table', { name: masks.title.value })).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
