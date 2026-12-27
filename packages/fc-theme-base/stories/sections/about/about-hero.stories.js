import { expect, within } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { pages } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/about-hero.liquid` as `templates/page.about.json` sets it up: the About page's opening chapter, on a
 * full-bleed photo. A static `breadcrumbs` block sits at the top; the eyebrow call, the copy blocks and the row of
 * chapter links (a static `_bout-nav` of `_bout-link` blocks) sit at the bottom.
 */
export default {
  title: 'Sections/About/Hero',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-about.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('page.about', 'about-hero', { variables: { page: pages['about-us'] } }),
};

export const Hero = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'From first lesson to the final touch.' })).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeInTheDocument();
    await expect(within(canvas.getByRole('navigation', { name: 'Breadcrumb' })).getByText('About us')).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByText(/We're a team of fencers in Woodinville/)).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all gear' })).toHaveAttribute('href', '/collections/all');
    await expect(canvas.getByRole('link', { name: 'Read our story' })).toHaveAttribute('href', '#our-story');
  },
};

export const ChapterLinks = {
  play: async ({ canvas }) => {
    const chapters = within(canvas.getByRole('navigation', { name: 'Chapters' })).getAllByRole('link');
    await expect(chapters.map((link) => link.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'En garde Who we are',
      'Prêts What we stand for',
      "Allez How far we've come",
      'Touché The numbers',
      'La belle Work with us',
    ]);
    await expect(chapters.map((link) => link.getAttribute('href'))).toEqual(['#our-story', '#what-we-stand-for', '#how-far-weve-come', '#the-numbers', '#work-with-us']);
  },
};

/** Without a photo the hero stays on its dark fill. */
export const NoPhoto = {
  args: { image: null },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'From first lesson to the final touch.' })).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeNull();
  },
};
