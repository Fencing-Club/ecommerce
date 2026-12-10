import { themeCss } from '../stories/liquid.js';

// The store's `html` has the `js` class once scripts run, and its layout writes the theme's CSS variables first.
document.documentElement.classList.add('js');
const tokens = document.createElement('style');
tokens.textContent = `${themeCss()}
html { box-sizing: border-box; font-size: calc(var(--font-body-scale) * 62.5%); }
*, *::before, *::after { box-sizing: inherit; }
body {
  margin: 0;
  color: rgba(var(--color-foreground), 0.75);
  background-color: rgb(var(--color-background));
  font-size: 1.6rem;
  line-height: calc(1 + 0.8 / var(--font-body-scale));
  text-underline-position: under;
  text-underline-offset: 0.1rem;
  font-family: var(--font-body-family);
}`;
document.head.prepend(tokens);

/**
 * With `globals=pen:capture` in the URL, a story renders inside the capture marker storybook-to-pen reads, at the Pen's
 * 1440px desktop width, so the compiler can draw it as native Pen layers. Images load at once, since the compiler waits
 * for every image and lazy ones below its viewport never would.
 */
const penCapture = (story, { globals, id, title, name }) => {
  if (globals.pen !== 'capture') return story();
  const meta = { id, title, name, args: {}, pen: { include: true, family: title.split('/').pop() } };
  const attribute = JSON.stringify(meta).replaceAll('&', '&amp;').replaceAll("'", '&#39;');
  return `<div data-pen-capture data-pen-meta='${attribute}' style="display: contents"><div style="width: 1440px">${story().replaceAll('loading="lazy"', 'loading="eager"')}</div></div>`;
};

/** @type {import('@storybook/html-vite').Preview} */
export default {
  globalTypes: { pen: { description: 'Renders the story for storybook-to-pen when set to capture.' } },
  decorators: [penCapture],
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
  },
};
