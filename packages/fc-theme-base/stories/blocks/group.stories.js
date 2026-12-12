import { expect } from 'storybook/test';
import { block } from '../liquid.js';

const heading = { id: 'heading', type: 'heading', settings: { heading: 'Best sellers', tag: 'h2' } };
const eyebrow = { id: 'eyebrow', type: 'text', settings: { text: '<p>Featured products</p>', style: 'eyebrow' } };
const shop = { id: 'shop', type: 'button', settings: { label: 'Shop all', link: '#all' } };
const advice = { id: 'advice', type: 'button', settings: { label: 'Get advice', link: '#advice', style: 'outline' } };

/**
 * `blocks/group.liquid`: lays out the blocks inside it in a column or a row. A background, padding and corner radius
 * make it a panel; by default it has none.
 */
export default {
  title: 'Blocks/Group',
  args: { direction: 'column', gap: 'md', align: 'stretch', justify: 'start', width: 'fill', surface: 'none', padding: 'none', radius: 'none' },
  argTypes: {
    direction: { control: 'inline-radio', options: ['column', 'row'] },
    gap: { control: 'inline-radio', options: ['sm', 'md', 'lg', 'xl'] },
    align: { control: 'inline-radio', options: ['start', 'center', 'end', 'stretch'] },
    justify: { control: 'inline-radio', options: ['start', 'center', 'end', 'between'] },
    width: { control: 'inline-radio', options: ['fill', 'fit', 'narrow'] },
    surface: { control: 'inline-radio', options: ['none', 'muted', 'card', 'inverted'] },
    padding: { control: 'inline-radio', options: ['none', 'sm', 'md', 'lg', 'xl'] },
    radius: { control: 'inline-radio', options: ['none', 'sm', 'md', 'lg'] },
  },
};

const panel = [
  { id: 'title', type: 'heading', settings: { heading: 'Club and team orders', tag: 'h3', size: 'sm' } },
  { id: 'copy', type: 'text', settings: { text: '<p>Kit out a whole squad with one order and one invoice.</p>', style: 'subtle' } },
  { id: 'cta', type: 'button', settings: { label: 'Get a quote', link: '#quote' } },
];

export const Column = {
  render: block('group', {
    blocks: [eyebrow, heading, { id: 'body', type: 'text', settings: { text: '<p>Gear our customers order most.</p>' } }, shop],
  }),
  args: { align: 'start' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Featured products')).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Best sellers', level: 2 })).toBeVisible();
    await expect(canvas.getByText('Gear our customers order most.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '#all');
  },
};

export const Row = {
  render: block('group', { blocks: [shop, advice] }),
  args: { direction: 'row', gap: 'sm', align: 'center' },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('link').map((link) => link.textContent.trim())).toEqual(['Shop all', 'Get advice']);
  },
};

export const Nested = {
  render: block('group', {
    blocks: [heading, { id: 'actions', type: 'group', settings: { direction: 'row', gap: 'sm' }, blocks: [shop, advice] }],
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Best sellers' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Get advice' })).toBeVisible();
  },
};

/** A card: the border and card fill, padded, with rounded corners. */
export const Card = {
  render: block('group', { blocks: panel }),
  args: { surface: 'card', padding: 'lg', radius: 'md', align: 'start' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Club and team orders', level: 3 })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Get a quote' })).toHaveAttribute('href', '#quote');
  },
};

export const Muted = {
  render: block('group', { blocks: panel }),
  args: { surface: 'muted', padding: 'md', radius: 'sm', align: 'start' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Kit out a whole squad with one order and one invoice.')).toBeVisible();
  },
};

/** Dark, as the About page's panels are: text, buttons and borders inside it turn light. */
export const Dark = {
  render: block('group', { blocks: panel }),
  args: { surface: 'inverted', padding: 'xl', radius: 'lg', align: 'start' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Club and team orders' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Get a quote' })).toBeVisible();
  },
};

/** Fit shrinks the group to its blocks, so a panel wraps a single line. */
export const Fit = {
  render: block('group', { blocks: [panel[1]] }),
  args: { width: 'fit', surface: 'muted', padding: 'sm', radius: 'sm' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Kit out a whole squad with one order and one invoice.')).toBeVisible();
  },
};

export const Narrow = {
  render: block('group', { blocks: panel }),
  args: { width: 'narrow', align: 'start' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Club and team orders' })).toBeVisible();
  },
};
