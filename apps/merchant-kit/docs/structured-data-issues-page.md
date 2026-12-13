# The Issues page

The admin page where staff see what [structured data checks](structured-data-issues.md) found and fix it. It lives in
`admin/src/structured-data/issues` at `/structured-data/issues`, reached from the Issues card on
[the Structured data page](structured-data-page.md). Its design is on the Merchant Kit page of the Fencing Club Pen
file (Structured data / Desktop / Issues, with its phone board and state cards).

## What it shows

- **Banners**: the embed is off in the live theme (or was turned off by a theme publish), with a link to the theme
  editor at the embed; or the last check failed, with how old the results are.
- **Store password**: for a store behind a password, a field to enter it and start checks.
- **Summary**: when the last check ran and how many pages it read, a progress bar while one runs, with the time it
  continues while Shopify has paused it, and pages with errors, with warnings and with no issues. The chart shows pages
  by result each day over 7, 30 or 90 days, with theme publishes marked; **Show as table** gives the same numbers as a
  table. The chart's days are a slider for the keyboard.
- **Issues**: errors then warnings, worst first, each with its title, what it means, how many pages and when it was
  first found, where it comes from (naming the theme files behind it, when the check found them), and the fix: a link
  to the product, or for several the bulk editor with just those products (a variant field such as the barcode opens
  through the products, since the variant editor's own address opens every variant), the code editor, or View code. Opening one lists its pages, ten at first, each with its value, a Rich Results Test link and its own
  fix. **Page type** narrows the list to one kind of page. **Fixed** and **Ignored** follow, closed.
- **Google's own results**: with [Search Console](search-console.md) connected, how often products showed as rich
  results in the last 30 days, and pages Google says are valid, have errors, aren't indexed or have no markup. Under
  each issue, on wide screens, whether Google found the same problem, and each fixed page's **Request indexing** link.
  Before connecting, a button to connect; when the store isn't in the account's Search Console or access was lost, a
  warning and a way to connect again.
- **Alerts**: the daily email for new errors, and where it goes.
- **What Merchant Kit adds**: what the embed covers that themes leave out.

## Actions

- **Check now** checks the whole store. **Check these pages**, in an issue's menu and under its pages, checks only
  those. While a check runs the page updates every few seconds, and a toast says what changed when it ends.
- **Ignore** an issue on its pages or everywhere, and **Stop ignoring** it in the Ignored list.
- **View code** shows the scripts behind an issue on one page, with the problem lines marked, and copies a report to
  send a theme developer or an app's support. A script Google can't read says what's wrong in plain words, such as a
  barcode written as a number that starts with 0. Under a theme's script is the Liquid that wrote it, read from the live
  theme as the dialog opens, with the lines behind the marked ones marked too; one such line is named in the
  explanation. **Open code editor** opens that file. If the file no longer writes the script, or can't be read, the
  dialog shows the page's script alone.
- **Connect Search Console** opens Google's sign-in in a new window, and the page updates once it's done. The card's
  menu opens Search Console or disconnects it.

## Where things are

- `IssuesPage.tsx`: the page, its sections and the Alerts card.
- `IssueList.tsx`: the issue groups, rows and menus.
- `ResultsChart.tsx`: the chart, its table and legend.
- `IssueDialogs.tsx`: the View code, alert email and How checks work dialogs.
- `GoogleSection.tsx`: the Search Console card.
- `IssuesCard.tsx`: the Issues card on the Structured data page.
- `issueWords.ts`: how issues are worded and linked. `issuesApi.ts`: the calls to the Worker.
- Copy is under `structuredData.issues` and `structuredData.issuesCard` in `admin/locales`.
- `admin/tests/issueWords.test.ts`: titles, counts, dates, fixes and Google's line under an issue.
