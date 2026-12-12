# Toast

A toast is a short confirmation on a light card: a photo with a green check on its corner, a title, a line under it
and a button. Without a photo the check stands alone. `snippets/ui-toast.liquid` is its markup, `assets/ui-toast.js`
its behavior and `UI/Toast` in `assets/component-ui.css` its look. The theme loads the script on every page.

- **Where**: the layout renders one toaster, `snippets/ui-toaster.liquid`, at the end of every page. It holds the toast
  at the edge and side the theme settings pick, bottom right by default, and phones show it across that edge. It sits
  over the header and the buy bar and under the cart panel. Bars that carry `data-toast-avoid` keep it clear while
  they show: the header pushes a toast at the top down, and the product page's buy bar on phones lifts one at the
  bottom.
- **Showing one**: `document.querySelector('ui-toaster').show({ title, body, image, link })` fills in a copy of the
  toast and returns it. `image` is a photo's URL and `link` is `{ label, href }`; each part left out is left out of
  the toast. A new toast arrives over the one showing, in the same place, as that one goes.
- **Look**: a darker edge and a deeper shadow than other cards, so it stands off the site's white pages.
- **Motion**: it moves in from its edge and grows into place, then its check pops in. It goes back toward its edge as
  it closes. Reduced motion only fades it in and out.
- **Closing**: after 5 seconds, or the time the theme settings pick, but not while the pointer is over it or focus is
  in it. Escape closes it at once, and focus in it goes back where it was when it showed. On touch screens a swipe
  toward its edge, or sideways, throws it away; a short drag springs back.
- **Screen readers**: the toaster is a polite live region, so they read each toast as it arrives.

## Theme settings

The Cart settings, with the drawer as the cart type, decide what Add to cart does and how its toast shows:

- **After adding to cart**: Show a confirmation, the toast below, or Open the cart, which opens the drawer instead.
- **Confirmation position**: bottom or top, at the right, center or left.
- **Confirmation shows for**: 3 to 10 seconds, 5 by default.

With the page as the cart type, Add to cart goes to the cart page and no toast shows.

## Added to cart

Add to cart, on the product page, product cards and quick view, keeps the cart closed. The drawer takes the new cart
and the header's count goes up, and the toast shows the photo and name of what went in, with View cart. When the add
holds several items, such as a kit, the line names the first and counts the rest. When more than one unit goes in,
the title counts them, such as 3 added to cart. View cart opens the drawer, and closing the drawer returns focus to the
button that added.

Storybook: `Elements/Toast`. The Pen's design system has it as `UI/Toast`; the product page's Overlays row shows it
after an add, on desktop and on a phone.
