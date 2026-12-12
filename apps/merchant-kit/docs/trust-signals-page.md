# The Trust signals page

Where staff keep the store's [trust signals](trust-signals.md). The design is the Trust signals area on the Merchant
Kit page of `FencingClubWebsite.pen`. The page is `admin/src/trustSignals`, a page of [the embedded
admin](embedded-admin.md) under **Apps > Merchant Kit**.

The list and each signal's editor share one URL: `?signal=<id>` opens a signal and `?new` adds one, so the browser's
back button and a shared link both work. Leaving with unsaved changes asks first, the browser's back and forward buttons
included, and leaving the list that way drops its unsaved changes.

## The list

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

The page shows one banner at most, the first that applies: the theme shows none of the places signals use yet, with a
button to add the block; or some signals need a store value, naming it, with a button to the page that sets it.

## Editing a signal

- **Signal:** the icon, the sentence, the detail and the link. The sentence and the detail each have **Insert value**,
  which puts a store value at the cursor and puts the cursor back after it. A line under each field shows it filled in.
  When the sentence types out an amount or a day count that matches a store value, such as "$375", a hint offers to use
  the value instead, so the sentence stays right when the value changes.
- **Translations:** a row per published language with its state: not translated, translated or out of date. A dialog
  edits one, showing the default language's text now and when it was translated, so an update shows what changed.
- **Shows on:** a checkbox per place. Beside each checked place, whether the live theme shows it, with **Add block**
  or **Add bar** where it's missing. They're separate checkboxes rather than a choice list, so each button sits beside
  its place instead of inside its label. The Thank you page always has **Open checkout editor**, and says when checkout
  lacks a value the signal uses.
- **Shoppers:** everyone, or shoppers in some countries, picked in a dialog with search.
- **Schedule:** start and end days in the store's time zone. A day starts at midnight there. The end's calendar offers
  only days from the start on, and the two fields stack where they'd be too narrow side by side.
- **Status** and **Preview** sit beside the sections, or under them on a phone. The preview says when the signal is off,
  hasn't started or has ended, and when its first place has no block or the theme can't show app blocks.

Problems show on their fields and in one banner when saving, which takes focus and links to each field with a problem: a
missing sentence, text too long, braces that aren't a store value, a link that isn't a store page or an `https://`
address, no places, no countries, or an end before the start. Translations don't block a save: one that no longer
matches the default language is out of date, and shoppers get the default language until it's updated in its dialog,
which checks it. Saving returns to the list. A blank Add signal has nothing to save until something is typed; a
duplicate can be saved as it is.

If a delete fails, its dialog stays open and says so, and **Delete signal** tries again.

## Where signals show

A row per place with how many signals that are on use it, and whether the live theme shows it: shown by the theme's own
code, block added, not added, or missing on some templates of that page type. **Add block** or **Add bar** opens the
theme editor at the right template, once the place has a signal to show. The Thank you page row opens the checkout
editor instead.

The page reads the live theme's templates, section groups and Liquid to work this out. A block or section hidden in the
theme editor doesn't count. A theme with no JSON templates can't hold app blocks: this card says so in place of the
rows, with a button to the themes page.

## Store values

A card beside the list shows each [store value](trust-signals.md#store-values) and where it comes from, with a link to
change it: Rewards for the free shipping minimum, Structured data for the return window, and Shopify's store details for
the email and phone. A value that differs by country lists each zone.

**Preview** shows a place as a shopper in a chosen country sees it, and names each signal it leaves out with why: the
signal is for other countries, hasn't started or has ended, or its store value isn't offered there. A place with no
block, or a theme that can't show app blocks, says so instead, with **Add block** where it helps. Both read the same
rules as the storefront.

## First visit

With no signals saved, the page suggests a few from what the store already has: free shipping over its minimum, free
returns within its return window, secure checkout, and its contact email. Each says where its value comes from. The
email starts unchecked, as does one whose value isn't set, which says what to set. **Add N signals** saves the checked
ones to product pages and the cart; **Start from scratch** opens a blank signal. Under it, a short list explains how
signals work.

## Saving

A save writes the whole list with the digest the page loaded. If someone else saved since, the save stops and asks staff
to copy their changes, with a **Reload** button that loads theirs, so nobody's work is overwritten. A list saved by a
newer version of the app isn't opened at all: the page asks staff to reload it, which loads that version.
