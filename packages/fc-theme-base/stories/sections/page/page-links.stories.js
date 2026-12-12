import { expect, within } from 'storybook/test';
import { section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

const header = {
  id: 'header',
  type: 'group',
  settings: { direction: 'column', gap: 'md', align: 'start' },
  blocks: [{ id: 'heading', type: 'heading', settings: { heading: 'More from the club', size: 'md' } }],
};

/**
 * `sections/page-links.liquid` as `templates/article.json` sets it up under an article: a header group over a row of
 * `_page-link` blocks, each a title, a line of description and a link through `ui-page-link-card`.
 */
export default {
  title: 'Sections/Page/Page links',
  parameters: { layout: 'fullscreen' },
  render: templateSection('article', 'page-links'),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('From Fencing Club')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Everything for fencing, in one place.' })).toBeVisible();
    await expect(canvas.getByText(/A fencing-only shop with dependable gear/)).toBeVisible();
    const links = within(canvas.getByRole('navigation', { name: 'Explore Fencing Club' })).getAllByRole('link');
    await expect(links.map((link) => link.getAttribute('href'))).toEqual(['/pages/contact', '/pages/shipping-policy', '/collections/all', '/collections/starter-kits']);
    await expect(links[0]).toHaveTextContent('Contact us');
    await expect(links[0]).toHaveTextContent('Get help choosing the right gear.');
    await expect(links[3]).toHaveTextContent('Starter kits');
  },
};

/** A card without a link is left out of the page. */
export const WithoutALink = {
  render: section('page-links', {
    staticBlocks: [header],
    blocks: [
      { id: 'faq', type: '_page-link', settings: { title: 'FAQ', description: 'Answers to common questions.', link: '/pages/faq' } },
      { id: 'empty', type: '_page-link', settings: { title: 'Size charts', description: 'Find your size.' } },
    ],
  }),
  play: async ({ canvas }) => {
    const links = within(canvas.getByRole('navigation', { name: 'Explore Fencing Club' })).getAllByRole('link');
    await expect(links).toHaveLength(1);
    await expect(links[0]).toHaveAttribute('href', '/pages/faq');
  },
};

/** In the theme editor, a card without a link shows and asks for one, so it can be selected. */
export const ChooseALink = {
  render: section('page-links', {
    staticBlocks: [header],
    blocks: [{ id: 'empty', type: '_page-link', settings: { title: 'Size charts', description: 'Find your size.' } }],
    globals: { request: { design_mode: true } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /Size charts/ })).toHaveTextContent('Choose a link');
  },
};
