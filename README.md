# ClearBooks Firm website

- `site/` is the public website (homepage, images, `/health-check`).
- `netlify/functions/` is the server code for the QuickBooks connection and the consultation scheduler.
- `test/` holds automated checks. Run them with `node --test test/*.mjs`.

## Site pages

| Page | File |
|---|---|
| Home | `site/index.html` |
| Monthly Bookkeeping | `site/services/monthly-bookkeeping/index.html` |
| Cleanup & Catch-Up | `site/services/cleanup-catch-up/index.html` |
| Outsourced Bookkeeping & Fractional CFO | `site/services/advanced-bookkeeping/index.html` |
| Accounts Receivable Management | `site/services/accounts-receivable/index.html` |
| Who We Help | `site/who-we-help/index.html` |
| Industries | `site/industries/<name>/index.html` (manufacturing, engineering, construction, retail-distribution, ecommerce, professional-services) |
| For CPAs & Tax Advisors | `site/for-cpas/index.html` |
| Contact | `site/contact/index.html` |
| Book a consultation | `site/book/index.html` |
| Page not found | `site/404.html` |
| Pricing (fit calculator) | `site/pricing/index.html` |
| Case study | `site/case-studies/cash-flow-ap-turnaround/index.html` |
| About | `site/about/index.html` |

These pages share `site/assets/site.css` and `site/assets/site.js`. Each one carries its own copy of the
header (`<nav>`) and `<footer>`: when you change one, make the same change on every page.
`test/site-shell.test.mjs` fails if the copies differ, a link is broken, or a page loses its title,
canonical link, or cookie consent. The Health Check, Privacy and Terms pages keep their own header and styles.

Old homepage links such as `/#calculator` or `/#about` are forwarded to the new pages by `site/assets/site.js`.
When you add or remove a page, also update `site/sitemap.xml`.

`site/share.png` (1200x630) is the image shown when a page is shared.

### Counting leads (Google Analytics)

`site/consent.js` loads Google Analytics and the Meta Pixel, only after a visitor clicks Allow. Put the measurement
ID (`G-...`) in `GA` at the top of that file; empty means off. Five actions are counted with `cbTrack('name')`, by name
only: `consultation_booked`, `contact_message_sent`, `health_check_finished`, `phone_tap`, `email_tap`. Google Analytics
runs only on clearbooksfirm.com. Previews show a "Test mode" note instead, so testing never adds to the numbers.
Keep the Privacy Policy in step with any change here.

### Adding testimonials and case studies

Only publish real quotes and results that the client has approved.

- **Testimonials:** each `<div class="testimonial-card">` sits inside `<div class="wrap testimonials">`. One quote is
  centered. Add a second and the section turns into a grid, which works for 3 to 5 quotes.
- **Case studies:** use `<div class="team-grid">` with two `<article class="cap">` blocks (heading, then short
  paragraphs for the problem, the work, and the result).

## Forms

Netlify Forms saves three forms: `health-check`, `contact`, and `consultation-booking`. Health Check results are sent only when the
visitor enters an email, checks the consent box, and submits the form on the results screen.

## Consultation scheduler

`/book/` shows open times from Cristina's Google Calendar and books them. Setup steps are in
[docs/booking-setup.md](docs/booking-setup.md).

- `GET /api/availability` reads busy times and returns open 30-minute times.
- `POST /api/book` checks the time again, creates the event with a Google Meet link, and has Google email the
  invitation to the visitor, Cristina, and Alex. It also saves a copy to the `consultation-booking` form.

To try it on this computer, run `node scripts/dev.mjs` and open http://localhost:8766/book/. Without the
`GOOGLE_*` variables it uses a pretend calendar, and nothing is booked or emailed.

## QuickBooks connection

The "Connect QuickBooks" button is a preview. It only appears when the page is opened as
`/health-check/?qbo=1`. Visitors to the normal link see the upload flow only.

Netlify environment variables it needs:

| Name | Value |
|---|---|
| `QBO_CLIENT_ID` | Client ID from the Intuit developer app |
| `QBO_CLIENT_SECRET` | Client Secret from the same page. Never put it in this repository. |
| `QBO_ENV` | `sandbox` for testing, `production` once Intuit approves live keys |
| `QBO_DEBUG` | Optional. `1` prints the report's column names in the browser console. |

Redirect URI to register in the Intuit app: `https://clearbooksfirm.com/api/qbo/callback`

The server reads the last 12 complete months of bank and credit card transactions once
(General Ledger report, with Transaction List as a backup), disconnects from QuickBooks, and passes the transactions to the visitor's browser.
It stores nothing.

If a connection says no transactions were found, open the `qbo-callback` function log in Netlify and look for
`QuickBooks report:`. It lists the report used, its columns, and how many rows were dropped for each reason.
It never includes transactions, names, or tokens.

## Publishing

Netlify publishes this site automatically from the `main` branch. Do not drag a folder or zip
into Netlify: that replaces the site without the server code and breaks the QuickBooks connection.
If an update shows "Failed: unrecognized Git contributor", open Deploys in Netlify and click
Trigger deploy, then Deploy project.
