import { expect, waitFor } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';
import { storeImage } from '../../store.js';

const photo = storeImage('home-why-us-club.jpg');
const phonePhoto = storeImage('about-club-visit.jpg');

// The side-by-side stories check the columns at a fixed wide screen, so they hold in a narrow Storybook pane too.
const wide = {
  parameters: { viewport: { options: { wide: { name: 'Wide', styles: { width: '1280px', height: '800px' } } } } },
  globals: { viewport: { value: 'wide' } },
};

const image = { id: 'image', type: 'image', settings: { image: photo, aspect_ratio: 'landscape' } };

const content = {
  id: 'content',
  type: 'group',
  settings: { direction: 'column', gap: 'lg' },
  blocks: [
    { id: 'eyebrow', type: 'text', settings: { text: '<p>From Fencing Club</p>', style: 'eyebrow' } },
    { id: 'heading', type: 'heading', settings: { heading: 'Tested on the piste', size: 'lg' } },
    {
      id: 'body',
      type: 'text',
      settings: { text: '<p>Competition-grade equipment, tested by fencers and trusted by clubs.</p>', style: 'subtle' },
    },
    { id: 'button', type: 'button', settings: { label: 'Shop all gear', link: '/collections/all' } },
  ],
};

/**
 * `sections/media-with-content.liquid` as its preset adds it, with a photo and a button: a static Image block beside a
 * static content group of any blocks. It shares Why us' root, `media-content-shell`, and its CSS.
 */
export default {
  title: 'Sections/Page/Media with content',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css')],
  render: section('media-with-content', { staticBlocks: [image, content] }),
};

export const ImageLeft = {
  ...wide,
  play: async ({ canvas }) => {
    const img = canvas.getByRole('img', { name: photo.alt });
    const heading = canvas.getByRole('heading', { level: 2, name: 'Tested on the piste' });
    await expect(img).toBeVisible();
    await expect(heading).toBeVisible();
    await expect(canvas.getByText('Competition-grade equipment, tested by fencers and trusted by clubs.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all gear' })).toHaveAttribute('href', '/collections/all');
    await expect(img.getBoundingClientRect().right).toBeLessThanOrEqual(heading.getBoundingClientRect().left);
  },
};

/** Image position Right puts the image after the content on wide screens. */
export const ImageRight = {
  ...wide,
  args: { image_position: 'right' },
  play: async ({ canvas }) => {
    const img = canvas.getByRole('img', { name: photo.alt });
    const heading = canvas.getByRole('heading', { level: 2, name: 'Tested on the piste' });
    await expect(img).toBeVisible();
    await expect(heading.getBoundingClientRect().right).toBeLessThanOrEqual(img.getBoundingClientRect().left);
  },
};

/** On phones and tablets the image stacks over the content, and a phone image shows in place of the main one. */
export const PhoneImage = {
  globals: { viewport: { value: 'mobile2' } },
  render: section('media-with-content', {
    staticBlocks: [{ ...image, settings: { ...image.settings, mobile_image: phonePhoto } }, content],
  }),
  play: async ({ canvas }) => {
    const img = canvas.getByRole('img', { name: photo.alt });
    await waitFor(() => expect(img.currentSrc).toContain(phonePhoto.src));
    const heading = canvas.getByRole('heading', { level: 2, name: 'Tested on the piste' });
    await expect(img.getBoundingClientRect().bottom).toBeLessThanOrEqual(heading.getBoundingClientRect().top);
  },
};

/** Show first on phones and tablets set to Text stacks the content over the image. */
export const TextFirstOnPhones = {
  globals: { viewport: { value: 'mobile2' } },
  args: { stack_first: 'text' },
  play: async ({ canvas }) => {
    const img = canvas.getByRole('img', { name: photo.alt });
    const link = canvas.getByRole('link', { name: 'Shop all gear' });
    await expect(link.getBoundingClientRect().bottom).toBeLessThanOrEqual(img.getBoundingClientRect().top);
  },
};

/** The shell's own settings: a dark background, compact space above and below, and an anchor for links to jump to. */
export const DarkWithAnchor = {
  args: { surface: 'inverted', spacing: 'compact', anchor: 'On the piste' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.ownerDocument.getElementById('on-the-piste')).toContainElement(canvas.getByRole('heading', { level: 2 }));
  },
};
