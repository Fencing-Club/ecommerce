import { expect, waitFor } from 'storybook/test';
import { products } from '../fixtures.js';
import { block } from '../liquid.js';

/**
 * `blocks/image.liquid`: an image at its own shape or cropped to a fixed aspect ratio, with an optional phone image and
 * link.
 */
export default {
  title: 'Blocks/Image',
  render: block('image'),
  args: { image: products[0].featured_image, aspect_ratio: 'adapt' },
  argTypes: {
    aspect_ratio: { control: 'inline-radio', options: ['adapt', 'square', 'portrait', 'landscape', 'wide'] },
  },
};

export const FitImage = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Novus Mens Jacket 350N' })).toBeVisible();
  },
};

export const Portrait = {
  args: { aspect_ratio: 'portrait' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Novus Mens Jacket 350N' })).toBeVisible();
  },
};

export const Wide = {
  args: { aspect_ratio: 'wide' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Novus Mens Jacket 350N' })).toBeVisible();
  },
};

// Before the merchant picks an image, Shopify draws a placeholder illustration, which the story's stand-in leaves out.
export const NoImage = {
  args: { image: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('img')).toBeNull();
  },
};

/** With a link, the whole image is the link, named by the image's alt text. */
export const WithLink = {
  args: { aspect_ratio: 'square', link: '#jackets' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Novus Mens Jacket 350N' })).toHaveAttribute('href', '#jackets');
  },
};

/** On a phone the phone image shows in place of the main one. */
export const PhoneImage = {
  globals: { viewport: { value: 'mobile2' } },
  args: { aspect_ratio: 'square', mobile_image: products[1].featured_image },
  play: async ({ canvas }) => {
    const photo = canvas.getByRole('img', { name: 'Novus Mens Jacket 350N' });
    await waitFor(() => expect(photo.currentSrc).toContain(products[1].featured_image.src));
  },
};
