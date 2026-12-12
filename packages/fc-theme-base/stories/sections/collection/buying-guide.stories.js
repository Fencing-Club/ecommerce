import { expect, within } from 'storybook/test';
import { collectionPage, question } from '../../fixtures.js';
import { loadScript, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

const level = (label, meaning, where, link = '') => ({ id: `level-${label}`, type: '_guide-level', settings: { label, meaning, where, link } });

const questions = [
  question('What size fencing jacket should I buy?', 'Measure your chest, waist and arm length, then match them to the size chart.'),
  question('Do clubs get special pricing?', 'Yes. Clubs, schools and nonprofits get member pricing and bulk discounts.'),
];

const collection = { ...collectionPage(), metafields: { custom: { questions: { value: questions } } } };

/**
 * `sections/collection-buying-guide.liquid` as `templates/collection.json` sets it up, on the Clothing collection: below
 * the grid, so products load first. What each of the five protection levels means with a link to it, the Question
 * entries the collection links in `custom.questions` marked up as an FAQPage, popular filtered pages and the brands in
 * the collection. Each level is a `_guide-level` block, a row of the levels table, and its link defaults to the
 * collection filtered by it.
 */
export default {
  title: 'Sections/Collection/Buying guide',
  parameters: { layout: 'fullscreen' },
  loaders: [loadScript('motion.js')],
  render: templateSection('collection', 'collection-buying-guide', { variables: { collection } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'How to choose clothing' })).toBeVisible();
    await expect(canvas.getByText('Rules vary by event. Check yours before you buy.')).toBeVisible();
    const table = canvas.getByRole('table');
    await expect(within(table).getByRole('columnheader', { name: "Where you'll wear it" })).toBeVisible();
    await expect(within(table).getAllByRole('row')).toHaveLength(7);
    // Mask bibs come in 1600N for club bouts as well as 1600N FIE.
    await expect(within(table).getByText('Mask bibs that resist 1,600 newtons. Not FIE approved.')).toBeVisible();
    await expect(within(table).getByRole('link', { name: 'Shop 1600N' })).toHaveAttribute('href', '/collections/clothing?filter.p.m.custom.protection_rating=1600N');
    await expect(within(table).getByRole('link', { name: 'Shop 350N' })).toHaveAttribute('href', '/collections/clothing?filter.p.m.custom.protection_rating=350N');
    await expect(within(table).getByRole('link', { name: 'Shop 800N FIE' })).toHaveAttribute(
      'href',
      '/collections/clothing?filter.p.m.custom.protection_rating=800N&filter.p.m.custom.fie_status=FIE',
    );
    await expect(within(table).getByRole('link', { name: 'Shop FIE' })).toHaveAttribute('href', '/collections/clothing?filter.p.m.custom.fie_status=FIE');
    await expect(canvas.getByRole('heading', { level: 2, name: 'Questions about clothing' })).toBeVisible();
    await expect(canvas.getByText(/Measure your chest/)).toBeVisible();
    // The template names no popular links menu.
    await expect(canvas.queryByRole('navigation', { name: /Popular in/ })).toBeNull();
    await expect(canvas.getByRole('img', { name: 'Fence With Fun (FWF)' })).toBeVisible();
    await expect(canvas.queryByRole('img', { name: 'Fencing Club' })).toBeNull();
  },
};

/** With a menu of popular filtered pages chosen, and a level linking somewhere of its own. */
export const PopularLinks = {
  render: section('collection-buying-guide', {
    blocks: [
      level('350N', 'Fabric resists 350 newtons.', 'Club training and most domestic events.'),
      level('1600N FIE', 'Mask bibs that resist 1,600 newtons, approved by the FIE.', 'Masks for FIE events.', '/collections/masks'),
    ],
    variables: { collection: { ...collectionPage({ title: 'Fencing clothing' }), metafields: { custom: { questions: { value: questions } } } } },
    globals: {
      linklists: { popular: { links: [{ title: "Women's fencing jackets", url: '#womens' }, { title: '800N FIE jackets', url: '#800n-fie' }] } },
    },
  }),
  args: { popular_menu: 'popular' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop 1600N FIE' })).toHaveAttribute('href', '/collections/masks');
    await expect(canvas.getByRole('navigation', { name: 'Popular in fencing clothing' })).toBeVisible();
  },
};

export const LevelsOnly = {
  render: section('collection-buying-guide', {
    blocks: [level('FIE', 'Approved by the FIE, with no newton rating.', 'Gloves and chest protectors for FIE events.')],
    variables: { collection: { ...collectionPage(), all_vendors: [] } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop FIE' })).toHaveAttribute('href', '/collections/clothing?filter.p.m.custom.fie_status=FIE');
    await expect(canvas.queryByRole('heading', { name: /Questions about/ })).toBeNull();
  },
};
