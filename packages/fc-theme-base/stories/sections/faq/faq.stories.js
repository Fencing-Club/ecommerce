import { expect, waitFor, within } from 'storybook/test';
import { loadScript } from '../../liquid.js';
import { pages } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/faq.liquid` as `templates/page.faq.json` sets it up, on the store's FAQ page. The page's FAQ topics
 * (`custom.faq_topics`) fill the topic links and head their Question entries, shown through `ui-faq-item` with each
 * topic's first question open.
 */
export default {
  title: 'Sections/FAQ/FAQ',
  loaders: [loadScript('motion.js')],
  parameters: { layout: 'fullscreen' },
};

export const Default = {
  render: templateSection('page.faq', 'faq', { variables: { page: pages.faq } }),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Frequently asked questions' })).toBeVisible();
    await expect(canvas.getByText('Help center')).toBeVisible();

    const topics = canvas.getByRole('navigation', { name: 'FAQ topics' });
    const links = within(topics).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(['Shipping', 'Returns', 'Discounts', 'Programs', 'About us']);
    for (const link of links) {
      const heading = canvas.getByRole('heading', { level: 2, name: link.textContent });
      await expect(link).toHaveAttribute('href', `#${heading.id}`);
    }

    // Each topic opens on its first question.
    await expect(canvas.getByText(/You will receive notifications about your order status/)).toBeVisible();
    await expect(canvas.getByText(/We offer a free 30-day return policy/)).toBeVisible();
    const dispatch = canvas.getByText('How quickly are orders dispatched?');
    const answer = canvas.getByText(/We process orders Monday through Friday/);
    await expect(answer).not.toBeVisible();
    await userEvent.click(dispatch);
    await waitFor(() => expect(answer).toBeVisible());
    // The answer fades in. Let it finish so the accessibility check reads its final colors, not a frame partway.
    await Promise.all(answer.closest('details').getAnimations({ subtree: true }).map((animation) => animation.finished));

    await expect(canvas.getByRole('heading', { name: 'Questions?' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/pages/contact');
  },
};

/** A page with no FAQ topics linked keeps its heading and contact band. */
export const NoTopics = {
  render: templateSection('page.faq', 'faq', { variables: { page: { ...pages.faq, metafields: { custom: {} } } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Frequently asked questions' })).toBeVisible();
    await expect(canvas.queryByRole('navigation', { name: 'FAQ topics' })).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toBeVisible();
  },
};

/**
 * On another page, the section's FAQ topics setting picks the topics to show in place of the page's own: here two of
 * the FAQ page's topics on the About page, which links none.
 */
export const ChosenTopics = {
  render: () => {
    const [, returns, , programs] = pages.faq.metafields.custom.faq_topics.value;
    return templateSection('page.faq', 'faq', { variables: { page: pages.about } })({ faq_topics: [returns, programs] });
  },
  play: async ({ canvas }) => {
    const topics = canvas.getByRole('navigation', { name: 'FAQ topics' });
    await expect(within(topics).getAllByRole('link').map((link) => link.textContent)).toEqual(['Returns', 'Programs']);
    await expect(canvas.getByRole('heading', { level: 2, name: 'Programs' })).toBeVisible();
  },
};
