# The Trust signals page

Choose **Add signal** to see presets and signals already in use. **Insert value** lists supported Merchant Kit
and Shopify values. Search by name or Liquid path. Choose **Insert** beside a value to put it at the cursor.
Purple chips show expressions and blue text shows the current example. **No preview** means there’s no sample for
the selected context. A value can still resolve on the storefront. Switch between Visual and Liquid to inspect the underlying paths. Each translation must keep
the same variables as the original. **Fulfillment settings** opens the shipping editor with its calendar expanded.
The links beside each value lead to Shopify, Store facts or Vacation. Saving updates the signal and its display
rules. It leaves Shopify’s shipping configuration alone.

Under **Where signals show**, choose the product template review link to inspect the published theme. A configured block can render nothing.
Preview products to check for repeated promises, custom code and changing variant availability.
See [dynamic messages and CSS selectors](trust-signals.md#dynamic-messages).

Where staff keep the store's [trust signals](trust-signals.md). The design is the Trust signals area on the Merchant
Kit page of `FencingClubWebsite.pen`. The page is `admin/src/trustSignals`, a page of [the embedded
admin](embedded-admin.md) under **Apps > Merchant Kit**.

The list and each signal's editor share one URL: `?signal=<id>` opens a signal and `?new` adds one, so the browser's
back button and a shared link both work. Leaving with unsaved changes asks first, the browser's back and forward buttons
included, and leaving the list that way drops its unsaved changes.

## The list

Use Preview to jump straight to a guest example. With seven or more signals, search by sentence, detail, placement or conditions. Clear the search before reordering. A warning links to the first enabled English return claim that mentions free postage or a prepaid label when store facts suggest a cost or customer label. Staff still need to review the policy, exceptions and translations.

Rows in the order every place shows them. Each row has the icon, the sentence with its store values filled in, the
detail, the places, and the countries and dates when set. One badge says the first thing that's wrong, with a reason
under it:

- **Off**, **Ended** or **Scheduled**, from the signal's status and dates.
- **Not showing**, when it's on and running but no shopper can see it: a store value it uses isn't set, the Thank you
  page is its only place and checkout lacks a value it uses, none of its places has a block, or the theme can't show
  app blocks.

Clicking a row opens its editor. Each row's menu edits, duplicates, moves, turns it off or on, or deletes it. Rows also
reorder by dragging the handle: the row lifts as a card that follows the pointer, the rows it passes slide out of its
way, and on release it settles into the gap. From the keyboard, Space picks a row up, the arrow keys move it, Space
drops it and Escape puts it back, with each step announced to screen readers. Every reorder slides the rows to their new
places, except with reduced motion. On narrow screens the handle hides and the menu's move items reorder.

Reordering, turning off and deleting from the list are draft changes: the save bar comes up, and Discard undoes them.
Deleting also shows a toast with **Undo**, which puts that signal back where it was. A store can have up to 30 signals.

Alongside a return warning, the page prioritizes save errors, then placement or missing values. It reports the theme shows none of the places signals use yet, with a
button to add the block; or some signals need a store value, naming it, with a button to the page that sets it.

## Editing a signal

The preview shows the shopper’s message above its settings. Change the sample product, country or language to
check a draft. The pickup example uses placeholders for the location and ready time. Check availability for the
selected variant in the theme editor. For shipping estimates, **Preview scenarios** compares orders just before and after the cutoff
and explains when the estimate disappears. **Shipping calendar** groups the dates and links to their sources.

Visual and Liquid modes edit the same message. In Liquid, supported output expressions appear in purple.
Remove unsupported filters before saving. **Browse pages** searches published Shopify pages by title.
The merchant can grant optional `read_online_store_pages` access or paste a store path or HTTPS link.
Selecting a page adds its current path to the draft. Review links after changing a page handle.

- **Signal:** the icon, the sentence, the detail and the link. The sentence and the detail each have **Insert value**,
  which puts a store value at the cursor and puts the cursor back after it. A line under each field shows it filled in.
  When the sentence types out an amount or a day count that matches a store value, such as "$375", a hint offers to use
  the value instead, so the sentence stays right when the value changes.
- **Translations:** a row per published language with its state: not translated, translated or out of date. A dialog
  edits one, showing the default language's text now and when it was translated, so an update shows what changed.
- **Shows on:** a checkbox per place. Beside each checked place, whether the live theme shows it, with **Add block**
  where it's missing. They're separate checkboxes rather than a choice list, so each button sits beside
  its place instead of inside its label. The Thank you page links to the checkout editor and says when checkout
  lacks a value the signal uses.
- **Shoppers:** everyone, or shoppers in some countries, picked in a dialog with search.
- **Schedule:** start and end days in the store's time zone. A day starts at midnight there. The end's calendar offers
  only days from the start on, and the two fields stack where they'd be too narrow side by side.
- **Status** and **Preview** sit beside the sections, or under them on a phone. The preview says when the signal is off,
  hasn't started or has ended, and which pages need a block. Switch between selected pages, countries and published languages. Review pages jumps back to the choices without leaving the draft. Link shortcuts only appear for shipping and refund policies with content.

Problems show on their fields and in one banner when saving, which takes focus and links to each field with a problem: a
missing sentence, text too long, braces that aren't a store value, a link that isn't a store page or an `https://`
address, no places, no countries, or an end before the start. Translations don't block a save: one that no longer
matches the default language is out of date, and shoppers get the default language until it's updated in its dialog,
which checks it. Saving returns to the list. A blank Add signal has nothing to save until something is typed; a
duplicate can be saved as it is.

If a delete fails, its dialog stays open and says so, and **Delete signal** tries again.

## Where signals show

**Signals on** counts enabled assignments before product, date or country rules. **Placement** shows what the
published theme contains. Select the theme name to change layout, icons or spacing. **Check again** refreshes
the results. Review product templates to see missing blocks and templates Shopify couldn’t read first.
Use **Add block** on a missing template only after checking the signals apply. On the cart page, also check
the cart drawer separately. Check Thank you and Order status separately in the checkout editor. Choose Order status
in Shopify’s page picker. Both targets use the same saved selection. In **Preview settings**, choose **Thank you and Order status**.
Use **Order example** to compare an order with a shipping address, an order without one and a past order.

The page reads the live theme's templates, section groups and Liquid to work this out. A block or section hidden in the
theme editor doesn't count. A theme with no JSON templates can't hold app blocks: this card says so in place of the
rows, with a button to the themes page.

## Store values

A card beside the list shows each [store value](trust-signals.md#store-values) and where it comes from, with a link to
change it: Rewards for the free shipping minimum, Structured data for the return window, and Shopify's store details for
the email and phone. A value that differs by country lists each zone.

**Storefront preview** simulates the messages for a guest in store currency and a chosen country and language. It explains why each message is hidden. The
signal is for other countries, hasn't started or has ended, or its store value isn't offered there. The example remains visible when a block is missing. Check placement separately with **Check again**. This refreshes the published theme without discarding a draft. In the theme editor, verify the actual layout, payment icons and template assignments. Check both post-purchase pages manually.

## First visit

With no signals saved, the page suggests a few from what the store already has: free shipping over its minimum, the
return window without a promise of free postage, secure checkout, and its contact email. Each says where its value comes from. The
email starts unchecked. The shipping example names one market. If no guest qualifies right now, the shipping suggestion starts unchecked and links the restriction to Rewards. Suggestions that need a missing value stay disabled and link to its source. **Add N signals** saves the checked
ones to product pages and the cart; **Start from scratch** opens a blank signal. Under it, a short list explains how
signals work.

## Saving

A save sends the list and digest to the Worker's authenticated PUT /api/trust-signals route. It checks the complete list, exchanges the signed ID token for a staff-scoped online token and reads the owner from Shopify. The token stays in memory for this request. The first visit keeps the same IDs for repeated attempts. An identical retry returns the current digest without writing again. Unknown fields or an unsupported version keep the editor read-only. If someone else saved since, the save stops and asks staff
to copy their changes, with a **Reload** button that loads theirs, so nobody's work is overwritten. Reload fetches the current list again.

[Shopify limits JSON metafield writes](https://shopify.dev/changelog/posts/reduced-metafield-value-sizes) to 128 KB for newer apps. Older apps can have a larger allowance. If Shopify reports a list is too long, the draft stays open. Shorten sentences or translations, or remove unused signals before saving again.
