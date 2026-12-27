import { expect, waitFor, within } from 'storybook/test';
import { pages } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-policy.liquid` as `templates/page.policy.json` sets it up: a policy page's breadcrumbs and title, an
 * On this page list `assets/policy-page.js` builds from the policy's headings, the policy and a Back to top link. Shown
 * with the store's Shipping Policy page. The section's own script tag loads `policy-page.js`.
 */
export default {
  title: 'Sections/Page/Policy',
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.policy', 'main-policy', { variables: { page: pages['shipping-policy'] } }),
};

export const Default = {
  play: async ({ canvas, userEvent }) => {
    const breadcrumb = canvas.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(within(breadcrumb).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    const title = canvas.getByRole('heading', { level: 1, name: 'Shipping Policy' });
    await expect(title).toBeVisible();

    // The list opens on wide screens; on narrow ones it starts closed behind its summary.
    const contents = await waitFor(() => canvas.getByRole('navigation', { name: 'On this page' }));
    const summary = within(contents).getByText('On this page', { selector: 'summary span' });
    if (!summary.closest('details').open) await userEvent.click(summary);
    const headings = canvas.getAllByRole('heading', { level: 2 });
    const links = within(contents).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(headings.map((heading) => heading.textContent.trim()));
    await expect(links[0]).toHaveAttribute('href', `#${headings[0].id}`);

    await expect(canvas.getByRole('link', { name: 'Back to top' })).toHaveAttribute('href', `#${title.id}`);
  },
};
