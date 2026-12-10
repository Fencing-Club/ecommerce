import { expect, within } from 'storybook/test';
import { assetUrl, snippet } from '../liquid.js';

const picture = (file) => ({ compact: assetUrl(file), huge: assetUrl(file) });

/**
 * `snippets/review-card.liquid`: one review in the product page's Reviews. The reviewer's name, Verified purchase and
 * the options bought sit on the left; the stars and date, title, text, photos, Helpful and the store's reply on the
 * right. Three photos show, then a tile for the rest. The Reviews block's script turns the date into a relative one,
 * shows Read more for long text and opens the photos.
 */
export default {
  title: 'Components/Review card',
  render: snippet('review-card', { stylesheets: ['section-product-details.css'] }),
  args: {
    id: 'review-1',
    name: 'Daniel K.',
    rating: 5,
    title: "Finally a jacket that doesn't fight me",
    body: 'I lunge a lot and my old jacket pulled across the shoulders. The Novus stretches with me and still feels solid. Five washes in, no issues.',
    date: '2026-11-26T10:00:00Z',
    verified: true,
    product: { options_with_values: [{ name: 'Size' }, { name: 'Hand' }] },
    variant: 'M / Right',
    pictures: [
      'collection-fie-800n-jacket.jpg',
      'collection-aero-competition-jacket.jpg',
      'collection-stretch-fencing-pants.jpg',
      'collection-knicker-pants-350n.jpg',
      'collection-mens-chest-protector.jpg',
    ].map(picture),
    helpful: 24,
  },
};

export const Verified = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 3, name: "Finally a jacket that doesn't fight me" })).toBeVisible();
    await expect(canvas.getByText('Verified purchase')).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'Rated 5.0 out of 5' })).toBeVisible();
    // The options bought, each named.
    await expect(canvas.getAllByRole('term').map((name) => name.textContent)).toEqual(['Size', 'Hand']);
    await expect(canvas.getAllByRole('definition').map((value) => value.textContent)).toEqual(['M', 'Right']);
    // Three photos, then a tile for the other two.
    await expect(canvas.getAllByRole('img', { name: 'Photo from Daniel K.' })).toHaveLength(3);
    await expect(canvas.getByRole('button', { name: '+2 more photos from Daniel K.' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Helpful (24)' })).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.getByText('Nov 26, 2026')).toHaveAttribute('datetime', '2026-11-26T10:00:00Z');
  },
};

/** A review from someone the store can't match to an order, with only a rating and text. */
export const Unverified = {
  args: { name: 'Lena M.', rating: 3, title: '', verified: false, variant: '', pictures: [], helpful: 0, body: 'Does the job for training.' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Lena M.')).toBeVisible();
    await expect(canvas.queryByText('Verified purchase')).not.toBeVisible();
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('definition')).toBeNull();
    await expect(canvas.queryByRole('img', { name: /Photo from/ })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Helpful (0)' })).toBeVisible();
  },
};

/** The store's reply sits under the review. */
export const StoreReply = {
  args: {
    pictures: [picture('collection-underarm-plastron-800n.jpg')],
    reply: 'Thanks, Daniel. Glad it moves with you.',
    reply_from: 'Fencing Club',
  },
  play: async ({ canvas }) => {
    const reply = within(canvas.getByText('Reply from Fencing Club').parentElement);
    await expect(reply.getByText('Thanks, Daniel. Glad it moves with you.')).toBeVisible();
    await expect(canvas.getAllByRole('img', { name: 'Photo from Daniel K.' })).toHaveLength(1);
    await expect(canvas.queryByRole('button', { name: /more photos/ })).toBeNull();
  },
};
