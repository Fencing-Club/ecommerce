import { expect, within } from 'storybook/test';
import { blogs } from '../../store.js';
import { templateSection } from '../../templates.js';

const journal = blogs.journal;
const firstFoil = journal.articles.find((article) => article.handle === 'how-to-choose-your-first-foil');
// An article whose only tag no other article has.
const armoury = { ...firstFoil, id: 1, handle: 'armoury-notes', title: 'Armoury notes', tags: ['Armoury'] };
const headings = (region) => within(region).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim());

/**
 * `sections/related-articles.liquid` as `templates/article.json` sets it up, under a store Journal article: the blog's
 * three latest articles, leaving out the one being read.
 */
export default {
  title: 'Sections/Journal/Related articles',
  parameters: { layout: 'fullscreen' },
  render: templateSection('article', 'related-articles', { variables: { article: firstFoil, blog: journal } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const related = canvas.getByRole('region', { name: 'Keep reading' });
    await expect(headings(related)).toEqual([
      'How to wash fencing whites without damaging them',
      'How to structure a 90-minute fencing practice',
      'How to set up electrical fencing pistes for club practice',
    ]);
    await expect(within(related).getAllByText('Read more')).toHaveLength(3);
  },
};

/** Articles that share a tag with the one being read, here Technique, newest first. */
export const SharedTag = {
  args: { source: 'tag' },
  play: async ({ canvas }) => {
    await expect(headings(canvas.getByRole('region', { name: 'Keep reading' }))).toEqual([
      'How to read an opponent in the first minute of a bout',
      'How right of way works in foil and saber',
      'Epee, foil, or saber: How the three fencing weapons change the bout',
    ]);
  },
};

/** The count sets how many show, here six. */
export const Six = {
  args: { count: 6 },
  play: async ({ canvas }) => {
    await expect(headings(canvas.getByRole('region', { name: 'Keep reading' }))).toHaveLength(6);
  },
};

/** With nothing to show, the section is left out of the page. */
export const NoneToShow = {
  args: { source: 'tag' },
  render: templateSection('article', 'related-articles', { variables: { article: armoury, blog: journal } }),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('region')).toBeNull();
    await expect(canvas.queryByRole('heading')).toBeNull();
  },
};

/** In the theme editor, a section with nothing to show keeps its heading and says so, so it can still be selected. */
export const NoneToShowInEditor = {
  args: { source: 'tag' },
  render: templateSection('article', 'related-articles', {
    variables: { article: armoury, blog: journal },
    globals: { request: { page_type: 'article', design_mode: true } },
  }),
  play: async ({ canvas }) => {
    const related = canvas.getByRole('region', { name: 'Keep reading' });
    await expect(within(related).getByText('There are no other articles to show here yet.')).toBeVisible();
  },
};
