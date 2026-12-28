# The Issues page

The admin page where staff see what [structured data checks](structured-data-issues.md) found and fix it. It lives in
`admin/src/structured-data/issues` at `/structured-data/issues`, reached from **View issues** on
[the Structured data page](structured-data-page.md). Its design is on the Merchant Kit page of the Fencing Club Pen
file (Structured data / Desktop / Issues, with its phone board and state cards).

## Staff permissions

The store owner manages Search Console and alert delivery. Other staff with Themes access can check pages
and review results. If access is revoked, the next denied read clears the visible report and asks staff to
request Themes access. If Shopify rejects a session with a 401, the page requests a fresh session token
and retries the read once. If the session still can't be verified, the page hides the report and offers
**Try again**. Only a verified lack of Themes access prompts staff to request permission.

## What it shows

Page totals use the latest result for each page. The line below them reports the size and time of the last check.
Open **What was checked** for the oldest successful result, outstanding URLs, observed templates and skipped
entries. A skipped sitemap file can contain many pages. The daily estimate assumes successful checks.
**Remove saved password** forgets the storefront password after confirmation. Staff need access to themes.
The Email reports card identifies the verified sender or Merchant Kit’s default sender independently of crawl status.

Open **Details** on a finding for the source, affected features and any matched Search Console observation.
Duplicate findings name the properties and sources directly. **View code** shows the page and highlights the
relevant keys. **Information** lists agreeing entries separately from warnings and errors.
For a saved Search Console connection, **Disconnect** stays in the card’s actions menu even after access is lost or
when Google can’t find a matching property. Disconnecting requires confirmation.

- **Banners**: the embed is off in the live theme (or was turned off by a theme publish), with a link to the theme
  editor at the embed. A separate notice distinguishes storefront access, a timeout, Shopify throttling and an
  unknown failure. It shows when results last changed and when the next check is scheduled. During a fresh
  check after reinstall, the page shows progress and keeps previous results visible without an interruption warning.
- **Storefront password** accepts the password customers use to visit a closed store. Press Enter or choose
  **Start checks**. The storage reminder stays visible if the password fails and staff need to try again.
- A single-page duplicate finding names the affected page. **View code** explains what to verify before changing
  a generator, then shows the scripts and highlights the lines to compare.
- **Summary**: when the last check ran and how many pages it read, a progress bar while one runs, with the time it
  continues while Shopify has paused it, and pages with errors, with warnings and with no issues. **Show history** opens the chart, which shows pages by result each day over 7, 30 or 90 days, with
  theme publishes marked; **Show as table** gives the same numbers as a table. The chart's days are a slider for the
  keyboard.
- **Issues**: errors then warnings, worst first, each with its title, what it means, how many pages and when it was
  first found, where it comes from (naming the theme files behind it, when the check found them), and the fix: a link
  to the product, or for several the bulk editor with just those products (a variant field such as the barcode opens
  through the products, since the variant editor's own address opens every variant), the code editor, or View code. Opening one lists its pages, ten at a time, each with its value, a Rich Results Test link and its own
  fix. Filter by page type and severity. Counts above the list use each page’s latest result across checks. **Fixed** and **Ignored** follow, closed.
- **Google's own results**: with [Search Console](search-console.md) connected, how often products showed as rich
  results in the last 30 days, and pages Google says are valid, have errors, aren't indexed or have no markup. Under
  each issue, whether Google found the same problem, and each fixed page's **Open URL Inspection** link.
  Before connecting, a button to connect; when the store isn't in the account's Search Console or access was lost, a
  warning and a way to connect again.
- **Email reports** lets the store owner choose Daily, Weekly (default) or Monthly, change the recipient or pause
  reports without losing the frequency. Changes save immediately. Reports include open errors and warnings.
  **Review issues** opens Issues. **Review affected page** expands the matching issue and focuses its heading.
  If the finding is no longer open, the link shows the current report. **Email preferences** opens Issues with
  `?section=email-reports` and moves focus to the controls once. Staff without owner access see a read-only view.
- **What Merchant Kit adds**: what the embed covers that themes leave out.

## Actions

- **Check now** checks up to 250 pages at a time. The bulk editor, recheck and ignore actions below a list
  apply to the visible batch of up to ten pages. **Previous** and **Next** move between batches. While a check
  runs, the page shows when Merchant Kit is preparing the page list and reports progress once the total is known.
  It waits for each response before polling again. A toast says what changed when it ends.
- **Ignore** an issue on its pages or everywhere, and **Stop ignoring** it in the Ignored list.
- **View code** shows the scripts behind an issue on one page, with the problem lines marked, and copies a report to
  send a theme developer or an app's support. A script Google can't read says what's wrong in plain words, such as a
  barcode written as a number that starts with 0. Under a theme's script is the Liquid that wrote it, read from the live
  theme as the dialog opens, with the lines behind the marked ones marked too; one such line is named in the
  explanation. **Open code editor** opens that file. If the file no longer writes the script, or can't be read, the
  dialog shows the page's script alone.
- **Connect Search Console** opens Google's sign-in in a new window, and the page updates once it's done. The card's
  menu opens Search Console or asks for confirmation before disconnecting. If the account has no matching
  property, **Add to Search Console** opens property setup. Returning to the page refreshes the results.

## Where things are

- `IssuesPage.tsx` renders the page, its sections and the Email reports card.
- `IssueList.tsx`: the issue groups, rows and menus.
- `ResultsChart.tsx`: the chart, its table and legend.
- `IssueDialogs.tsx`: the View code, alert email and How checks work dialogs.
- `GoogleSection.tsx`: the Search Console card.
- `IssuesCard.tsx`: the Issues card on the Structured data page.
- `issueWords.ts`: how issues are worded and linked. `issuesApi.ts`: the calls to the Worker.
- Copy is under `structuredData.issues` and `structuredData.issuesCard` in `admin/locales`.
- `admin/tests/issueWords.test.ts`: titles, counts, dates, fixes and Google's line under an issue.
