import { expect, waitFor } from 'storybook/test';
import { loadScript, loadStylesheet, section, settings } from '../../liquid.js';
import { resolveSetting } from '../../store.js';

// The store's logo, as the theme settings choose it.
const globals = { settings: { ...settings, logo: resolveSetting('image_picker', settings.logo) } };

/**
 * `sections/main-password-header.liquid`: the logo over the Enter using password link, which opens the password form
 * in a modal. `layout/password.liquid` renders it with `{% section %}` and loads its styles and modal scripts.
 */
export default {
  title: 'Sections/Password/Header',
  parameters: { layout: 'fullscreen' },
  // The password modal builds on the details modal, so they load in order.
  loaders: [loadStylesheet('section-password.css'), () => loadScript('details-modal.js')().then(loadScript('password-modal.js'))],
  render: section('main-password-header', { globals }),
};

export const Default = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('img', { name: 'Fencing Club' })).toBeVisible();
    const toggle = canvas.getByRole('button', { name: 'Enter using password' });
    await userEvent.click(toggle);
    const dialog = await waitFor(() => canvas.getByRole('dialog', { name: 'Enter store using password:' }));
    await expect(dialog).toBeVisible();
    await expect(canvas.getByLabelText('Your password')).toHaveAttribute('type', 'password');
    await expect(canvas.getByRole('button', { name: 'Enter' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog).not.toBeVisible());
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  },
};
