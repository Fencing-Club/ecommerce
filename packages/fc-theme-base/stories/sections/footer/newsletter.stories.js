import { expect } from 'storybook/test';
import { templateSection } from '../../templates.js';

/**
 * `sections/newsletter.liquid`: the dark signup band above the footer, also the password page. Heading and text blocks
 * sit beside a static `email-signup` block.
 */
export default {
  title: 'Sections/Footer/Newsletter',
  parameters: { layout: 'fullscreen' },
};

/** As `sections/footer-group.json` sets it up above the footer. */
export const SideBySide = {
  render: templateSection('footer-group', 'newsletter'),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Get first access to new gear & restocks' })).toBeVisible();
    await expect(canvas.getByText(/Join the list for early drops/)).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: 'Enter your email' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Subscribe' })).toBeVisible();
    await expect(canvas.getByText('We respect your privacy. Unsubscribe anytime.')).toBeVisible();
  },
};

/** As `templates/password.json` sets it up, stacked on the password page. */
export const Stacked = {
  render: templateSection('password', 'newsletter'),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Opening soon' })).toBeVisible();
    await expect(canvas.getByText('Be the first to know when we launch.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Notify me' })).toBeVisible();
  },
};
