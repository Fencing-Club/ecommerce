import { expect, within } from 'storybook/test';
import { pages } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/contact-form.liquid` as `templates/page.contact.json` sets it up, on the store's Contact page. The static
 * `_contact-topics` block holds the `_contact-topic` cards, the form and direct contact details follow, and the static
 * `_contact-answers` block shows the Question entries the page links in `custom.questions` as quick answers, then the
 * FAQ link.
 */
export default {
  title: 'Sections/Contact/Contact form',
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.contact', 'contact-form', { variables: { page: pages.contact } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'How can we help?' })).toBeVisible();

    const topics = canvas.getByRole('navigation', { name: 'Contact topics' });
    await expect(within(topics).getAllByRole('link')).toHaveLength(6);
    await expect(within(topics).getByRole('link', { name: /Sizing & fit/ })).toHaveAttribute('data-contact-topic', 'Sizing & fit');
    await expect(within(topics).getByRole('link', { name: /Everything else/ })).toHaveAttribute('data-contact-topic', 'General question');

    await expect(canvas.getByRole('heading', { level: 2, name: 'Your details' })).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveAttribute('placeholder', 'Your full name');
    await expect(canvas.getByRole('textbox', { name: /Email/ })).toBeRequired();
    await expect(canvas.getByRole('textbox', { name: 'Phone' })).toHaveAttribute('type', 'tel');
    await expect(canvas.getByRole('textbox', { name: 'Anything we should know?' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Send message' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Prefer to just message us?' })).toBeVisible();

    const answers = canvas.getByRole('region', { name: 'A few quick answers' });
    await expect(within(answers).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual([
      'How do I track my order?',
      'Can I exchange an item?',
      'Can you supply our club store with gear?',
    ]);
    await expect(within(answers).getByText('Still have a question?')).toBeVisible();
    await expect(within(answers).getByRole('link', { name: 'Read our full FAQ' })).toHaveAttribute('href', '/pages/faq');
  },
};

/** Turning off Show phone field leaves the form with name, email and message. */
export const NoPhone = {
  args: { show_phone: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('textbox', { name: 'Phone' })).toBeNull();
    await expect(canvas.getByRole('textbox', { name: /Email/ })).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: 'Anything we should know?' })).toBeVisible();
  },
};
