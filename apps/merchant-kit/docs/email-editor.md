# The email editor

Every email the app sends has the same editor, at `/emails/<kind>`, opened from the email's card on the page it
belongs to. Its design is the **Email template editor** area of the Merchant Kit page in the Fencing Club Pen. The code
is in `admin/src/emails`: `EmailEditor.tsx` is the page, `EmailCard.tsx` the card, and `TemplateCodeEditor.tsx` the
code editor, which is CodeMirror and loads apart from the rest of the app.

## The page

- The title bar has the email's name, a back arrow to its page, a **Default** or **Edited** badge for what's saved,
  **Send test**, and **Reset to default** while the shop has its own version and the editor differs from the default.
  On phones the admin moves the actions into its own menu.
- **Template** holds the subject, one line of Liquid, and the body, HTML and Liquid with line numbers. Both highlight
  Liquid and complete the email's variables. Tab indents in the body; Esc, then Tab, leaves it.
- **Variables** lists what the email can print: as Insert adds it, what it's for, what it prints in the preview's data,
  and a Required badge where one is. Insert puts it at the last cursor in the subject or body, or at the end of the
  body, and leaves the cursor just after it. Phones show the first few until staff ask for all.
- **Preview** renders the draft on the Worker as it would go out, with From, To and Subject above it. Staff preview
  with a sample, the shop's recent data, or a product they pick, at desktop or phone width, in light or dark mode. It
  stays in view beside the editor. On phones, Edit and Preview are tabs.

## Saving, testing and resetting

- The admin's save bar shows while the draft differs from what's saved, and asks before staff discard or leave.
- Problems show under their part about a second after typing stops, and screen readers hear them. The body's is marked
  on its line. The preview keeps the last version without problems and says so.
- Save and Send test go to the first problem instead of going ahead.
- When someone else saved since the page loaded, the first save stops with a warning, and saving again replaces their
  version.
- Reset to default fills the editor with the default as an unsaved change and tells screen readers so. Saving keeps
  it; Discard brings back the shop's version.
- Send test sends what's in the editor to the store owner, with the subject marked as a test. It needs a verified
  sending domain; the page links to Settings until there is one.

See [emails](emails.md) for what a template must pass and for adding an email.
