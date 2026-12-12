import { expect, fn, waitFor } from 'storybook/test';
import { products } from '../fixtures.js';
import { loadScript, snippet } from '../liquid.js';

const [jacket] = products;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `snippets/ui-toast.liquid`: a short confirmation on a light card, with a photo, a line under the title and a button.
 * It moves in from the screen's edge as it arrives and back toward it as it goes. It closes after 5 seconds, or the time
 * the theme settings pick, but not while the pointer is over it or focus is in it; Escape closes it, and on touch
 * screens a swipe throws it away. These stories set a short duration where they wait for it to close.
 */
export default {
  title: 'Elements/Toast',
  loaders: [loadScript('ui-toast.js')],
  render: snippet('ui-toast'),
  args: { title: 'Added to cart', body: jacket.title, image: jacket.featured_image.src, link_label: 'View cart', link_url: '/cart' },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Added to cart')).toBeVisible();
    await expect(canvas.getByText(jacket.title)).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'View cart' })).toHaveAttribute('href', '/cart');
  },
};

/** Without a photo, line or button, the check stands beside the title alone. */
export const TitleOnly = {
  args: { title: 'Link copied', body: '', image: '', link_label: '' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Link copied')).toBeVisible();
    await waitFor(() => expect(canvas.queryByRole('link')).toBeNull());
  },
};

export const ClosesItself = {
  args: { duration: 300 },
  play: async ({ canvas, canvasElement }) => {
    const onClose = fn();
    canvasElement.addEventListener('toast:close', onClose);
    await expect(canvas.getByText('Added to cart')).toBeVisible();
    await waitFor(() => expect(canvas.queryByText('Added to cart')).toBeNull());
    await expect(onClose).toHaveBeenCalledOnce();
  },
};

/** The pointer over the toast holds it open; it closes once the pointer leaves. */
export const WaitsWhileHovered = {
  args: { duration: 300 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByText('Added to cart'));
    await pause(600);
    await expect(canvas.getByText('Added to cart')).toBeVisible();
    await userEvent.unhover(canvas.getByText('Added to cart'));
    await waitFor(() => expect(canvas.queryByText('Added to cart')).toBeNull());
  },
};

/** Focus on its button holds it open, and Escape closes it. */
export const EscapeCloses = {
  args: { duration: 300 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'View cart' })).toHaveFocus();
    await pause(600);
    await expect(canvas.getByText('Added to cart')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByText('Added to cart')).toBeNull());
  },
};

/** On a touch screen a short, slow drag springs back, and a swipe down throws it away. */
export const SwipeAway = {
  play: async ({ canvas, userEvent }) => {
    const at = (y) => ({ target: canvas.getByText('Added to cart'), coords: { clientX: 40, clientY: y } });
    await userEvent.pointer({ keys: '[TouchA>]', ...at(100) });
    await userEvent.pointer({ pointerName: 'TouchA', ...at(120) });
    await pause(300);
    await userEvent.pointer({ keys: '[/TouchA]', ...at(120) });
    await pause(300);
    await expect(canvas.getByText('Added to cart')).toBeVisible();
    await userEvent.pointer({ keys: '[TouchA>]', ...at(100) });
    await userEvent.pointer({ pointerName: 'TouchA', ...at(200) });
    await userEvent.pointer({ keys: '[/TouchA]', ...at(200) });
    await waitFor(() => expect(canvas.queryByText('Added to cart')).toBeNull());
  },
};

/**
 * `snippets/ui-toaster.liquid`, which the layout renders on every page: scripts call its `show()`, which fills in a
 * toast that arrives over the one showing as that one goes. Parts left out are left out of the toast.
 */
export const FromTheToaster = {
  render: snippet('ui-toaster'),
  play: async ({ canvas, canvasElement }) => {
    const toaster = canvasElement.querySelector('ui-toaster');
    toaster.show({ title: 'Added to cart', body: 'Standard socks (2 pack)', link: { label: 'View cart', href: '/cart' } });
    await expect(canvas.getByText('Standard socks (2 pack)')).toBeVisible();
    toaster.show({ title: 'Added to cart', body: jacket.title, image: jacket.featured_image.src, link: { label: 'View cart', href: '/cart' } });
    await expect(canvas.getByText(jacket.title)).toBeVisible();
    await waitFor(() => expect(canvas.queryByText('Standard socks (2 pack)')).toBeNull());
    await expect(canvas.getByRole('link', { name: 'View cart' })).toHaveAttribute('href', '/cart');
    toaster.show({ title: 'Link copied' });
    await expect(canvas.getByText('Link copied')).toBeVisible();
    await waitFor(() => expect(canvas.queryByRole('link')).toBeNull());
  },
};

/** The theme settings' time reaches every toast the toaster shows. */
export const ToasterTime = {
  render: snippet('ui-toaster'),
  args: { duration: 300 },
  play: async ({ canvas, canvasElement }) => {
    canvasElement.querySelector('ui-toaster').show({ title: 'Added to cart', body: jacket.title });
    await expect(canvas.getByText(jacket.title)).toBeVisible();
    await waitFor(() => expect(canvas.queryByText(jacket.title)).toBeNull());
  },
};

/** Set to show at the top, a swipe down only gives a little and springs back, and a swipe up throws the toast away. */
export const AtTheTop = {
  render: snippet('ui-toaster'),
  args: { position: 'top_left' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    canvasElement.querySelector('ui-toaster').show({ title: 'Added to cart', body: jacket.title });
    const at = (y) => ({ target: canvas.getByText('Added to cart'), coords: { clientX: 40, clientY: y } });
    await userEvent.pointer({ keys: '[TouchA>]', ...at(100) });
    await userEvent.pointer({ pointerName: 'TouchA', ...at(200) });
    await userEvent.pointer({ keys: '[/TouchA]', ...at(200) });
    await pause(300);
    await expect(canvas.getByText('Added to cart')).toBeVisible();
    await userEvent.pointer({ keys: '[TouchA>]', ...at(200) });
    await userEvent.pointer({ pointerName: 'TouchA', ...at(100) });
    await userEvent.pointer({ keys: '[/TouchA]', ...at(100) });
    await waitFor(() => expect(canvas.queryByText('Added to cart')).toBeNull());
  },
};
