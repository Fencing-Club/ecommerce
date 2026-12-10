import { expect } from 'storybook/test';
import { assetUrl, snippet } from '../liquid.js';

/**
 * `snippets/review-card.liquid`: one review in the product page's Reviews. Initials, name, Verified purchase and the
 * date sit on the top row, then the stars, title, text, the options bought, photos and Helpful. The Reviews block's
 * script turns the date into a relative one.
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
    meta: 'Size: 46, Hand: Right',
    photos: [assetUrl('collection-fie-800n-jacket.jpg'), assetUrl('collection-aero-competition-jacket.jpg')],
    helpful: 24,
  },
};

export const Verified = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 3, name: "Finally a jacket that doesn't fight me" })).toBeVisible();
    await expect(canvas.getByText('DK')).toBeVisible();
    await expect(canvas.getByText('Verified purchase')).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'Rated 5.0 out of 5' })).toBeVisible();
    await expect(canvas.getByText('Size: 46, Hand: Right')).toBeVisible();
    await expect(canvas.getAllByRole('img', { name: 'Photo from Daniel K.' })).toHaveLength(2);
    await expect(canvas.getByRole('button', { name: 'Helpful (24)' })).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.getByText('Nov 26, 2026')).toHaveAttribute('datetime', '2026-11-26T10:00:00Z');
  },
};

/** A review with only a rating and text: no badge, title, options or photos. */
export const Plain = {
  args: { name: 'Lena M.', rating: 3, title: '', verified: false, meta: '', photos: [], helpful: 0, body: 'Does the job for training.' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Verified purchase')).not.toBeVisible();
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('img', { name: /Photo from/ })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Helpful (0)' })).toBeVisible();
  },
};
