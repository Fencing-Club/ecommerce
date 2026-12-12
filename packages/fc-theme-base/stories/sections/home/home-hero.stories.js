import { expect, waitFor } from 'storybook/test';
import { image } from '../../fixtures.js';
import { loadScript, loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/home-hero.liquid` as `templates/index.json` sets it up: full-bleed slides that fade one to the next. Each
 * slide is a `_hero-slide` block. Autoplay stays off so the play tests see each slide when they choose it.
 */
export default {
  title: 'Sections/Home/Hero',
  args: { autoplay: false },
  loaders: [loadStylesheet('section-home.css'), loadScript('fc-carousel.js')],
  parameters: { layout: 'fullscreen' },
};

export const Slides = {
  render: templateSection('index', 'home-hero'),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop Now' })).toHaveAttribute('href', '/collections/all');
    await userEvent.click(canvas.getByRole('button', { name: 'Next slide' }));
    await waitFor(() => expect(canvas.getByRole('tab', { name: 'Slide 2' })).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(canvas.getByRole('group', { name: '2 of 3' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: 'Blades' })).toHaveAttribute('href', '/collections/blades');
    await expect(canvas.getByRole('link', { name: 'Weapons' })).toHaveAttribute('href', '/collections/weapons');
  },
};

/** With one slide there's nothing to move to, so the arrows and dots are left out. */
export const OneSlide = {
  render: section('home-hero', {
    blocks: [
      {
        id: 'slide-1',
        type: '_hero-slide',
        settings: { image: image('collection-fie-800n-jacket.jpg', '') },
        blocks: [{ id: 'slide-1-heading', type: 'heading', settings: { heading: 'Shop', tag: 'h1', size: 'xl' } }],
      },
    ],
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Next slide' })).toBeNull();
  },
};

/**
 * A slide can center its copy over an even, stronger overlay and link the whole photo. The slide link stays out of
 * the accessibility tree, so the slide's button is the one link a screen reader hears.
 */
export const CenteredWithSlideLink = {
  render: section('home-hero', {
    blocks: [
      {
        id: 'slide-1',
        type: '_hero-slide',
        settings: { image: image('collection-fie-800n-jacket.jpg', ''), alignment: 'center', overlay: 'strong', link: '/collections/masks' },
        blocks: [
          { id: 'slide-1-heading', type: 'heading', settings: { heading: 'New masks', tag: 'h1', size: 'xl' } },
          { id: 'slide-1-button', type: 'button', settings: { label: 'Shop masks', link: '/collections/masks', style: 'secondary', size: 'lg' } },
        ],
      },
    ],
  }),
  play: async ({ canvas, canvasElement }) => {
    const heading = canvas.getByRole('heading', { level: 1, name: 'New masks' });
    await expect(heading).toBeVisible();
    await expect(canvas.getAllByRole('link').map((link) => link.textContent.trim())).toEqual(['Shop masks']);
    // A click on the photo, even on the heading, lands on the slide link.
    const box = heading.getBoundingClientRect();
    const target = canvasElement.ownerDocument.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    await expect(target.closest('a')).toHaveAttribute('href', '/collections/masks');
  },
};

/** With a phone image, phones show it instead of the slide's image. */
export const PhoneImage = {
  globals: { viewport: { value: 'mobile2' } },
  render: section('home-hero', {
    blocks: [
      {
        id: 'slide-1',
        type: '_hero-slide',
        settings: {
          image: image('collection-fie-800n-jacket.jpg', 'A fencer in a white jacket'),
          mobile_image: image('collection-grip-fencing-glove.jpg', 'A fencing glove'),
        },
        blocks: [{ id: 'slide-1-heading', type: 'heading', settings: { heading: 'Shop', tag: 'h1', size: 'xl' } }],
      },
    ],
  }),
  play: async ({ canvas }) => {
    const photo = canvas.getByRole('img', { name: 'A fencer in a white jacket' });
    await waitFor(() => expect(photo.currentSrc).toContain('collection-grip-fencing-glove'));
  },
};
