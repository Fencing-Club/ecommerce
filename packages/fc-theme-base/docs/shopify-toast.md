# Toast

A toast is a short confirmation on a light card: a photo with a green check on its corner, a title, a line under it
and a button. Without a photo the check stands alone. `snippets/ui-toast.liquid` is its markup, `assets/ui-toast.js`
its behavior and `UI/Toast` in `assets/component-ui.css` its look. The theme loads the script on every page.

- **Where**: the layout renders one toaster, `snippets/ui-toaster.liquid`, at the end of every page. It holds the toast
  at the bottom right, or along the bottom on phones, over the header and the buy bar and under the cart panel. A bar
  along the bottom of the screen that carries `data-toast-avoid`, such as the product page's buy bar on phones, lifts
  it while the bar shows.
- **Showing one**: `document.querySelector('ui-toaster').show({ title, body, image, link })` fills in a copy of the
  toast and returns it. `image` is a photo's URL and `link` is `{ label, href }`; each part left out is left out of
  the toast. A new toast arrives over the one showing, in the same place, as that one goes.
- **Look**: a darker edge and a deeper shadow than other cards, so it stands off the site's white pages.
- **Motion**: it rises and grows into place, then its check pops in. It drops away as it goes. Reduced motion only
  fades it in and out.
- **Closing**: after 5 seconds, but not while the pointer is over it or focus is in it. Escape closes it at once, and
  focus in it goes back where it was when it showed. On touch screens a swipe down or sideways throws it away; a
  short drag springs back.
- **Screen readers**: the toaster is a polite live region, so they read each toast as it arrives.

## Added to cart

Add to cart, on the product page, product cards and quick view, keeps the cart closed. The drawer takes the new cart
and the header's count goes up, and the toast shows the photo and name of what went in, with View cart. When the add
holds several items, such as a kit, the line names the first and counts the rest. View cart opens the drawer, and
closing the drawer returns focus to the button that added.

Storybook: `Elements/Toast`. The Pen's design system has it as `UI/Toast`; the product page's Overlays row shows it
after an add, on desktop and on a phone.
