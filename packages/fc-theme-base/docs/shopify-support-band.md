# Support band

`snippets/ui-support-band.liquid` is the dark band that closes a page by asking shoppers to get in touch: a level 2
heading, a line of text and up to two buttons, a solid primary and an outlined secondary. It loads its own stylesheet
(`assets/component-support-band.css`). A button shows only when it has a label and a link. On tablets and phones the
buttons stack under the copy, full width on phones.

The **Support band** block (`blocks/support-band.liquid`) puts it in the theme editor. Its primary button links to the
Contact page unless the merchant gives it a link. Each page that has one renders it as a static block, so merchants
edit or hide it but can't remove it:

- The 404 page offers it for gear the store no longer stocks, linking to the Contact page and all products.
- The FAQ page closes with it under the questions.
- Search with no results has one under the help prompt, with the 404 page's copy. It starts hidden; showing it in
  the editor adds it to every empty search.

The **Support band** section holds one static Support band block on the page gutter, for any other page. It can't go
in the header or footer.

Storybook: `Components/Support band`, `Blocks/Support band` and `Sections/Page/Support band`.
