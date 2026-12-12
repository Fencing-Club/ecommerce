import { expect } from 'storybook/test';
import { block } from '../liquid.js';

/** `blocks/notice.liquid`: a short message in a tinted box, through `snippets/ui-notice.liquid`. */
export default {
  title: 'Blocks/Notice',
  render: block('notice'),
  args: { title: 'Custom lettering adds 3 business days', body: 'Lettered jackets ship once the lettering is done.', tone: 'info' },
  argTypes: { tone: { control: 'inline-radio', options: ['info', 'alert'] } },
};

export const Info = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Custom lettering adds 3 business days')).toBeVisible();
    await expect(canvas.getByText('Lettered jackets ship once the lettering is done.')).toBeVisible();
  },
};

export const Alert = {
  args: { title: 'Masks ship separately', body: '', tone: 'alert' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Masks ship separately')).toBeVisible();
    // A notice the merchant places is part of the page, not an update, so it isn't announced.
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};

/** With no message, the block shows nothing. */
export const NoMessage = {
  args: { title: '' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent.trim()).toBe('');
  },
};
