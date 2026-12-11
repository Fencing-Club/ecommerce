import { expect, within } from 'storybook/test';
import newsletter from '../sections/footer/newsletter.stories.js';
import passwordFooter from '../sections/password/password-footer.stories.js';
import passwordHeader from '../sections/password/password-header.stories.js';
import { templatePage } from '../templates.js';

const sections = [passwordHeader, newsletter, passwordFooter];

/**
 * The password page as `templates/password.json` and `layout/password.liquid` lay it out: the password header, the
 * stacked signup and the password footer.
 */
export default {
  title: 'Pages/Password page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('password'),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Fencing Club' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Enter using password' })).toBeVisible();
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Opening soon' })).toBeVisible();
    await expect(within(main).getByRole('button', { name: 'Notify me' })).toBeVisible();
    await expect(within(canvas.getByRole('contentinfo')).getByRole('link', { name: 'Log in here' })).toHaveAttribute('href', '/admin');
  },
};
