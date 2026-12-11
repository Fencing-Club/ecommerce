import { expect } from 'storybook/test';
import { section } from '../../liquid.js';

/**
 * `sections/apps.liquid`: a section a merchant adds to any template to hold app blocks, which render from the app's
 * own code on the store. No template uses it yet, and stories can't render app blocks, so it shows empty.
 */
export default {
  title: 'Sections/Page/Apps',
  render: section('apps'),
};

export const Empty = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent.trim()).toBe('');
  },
};
