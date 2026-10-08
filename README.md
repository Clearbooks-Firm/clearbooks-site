# ClearBooks Firm website

- `site/` is the public website (homepage, images, `/health-check`).
- `netlify/functions/` is the server code for the QuickBooks connection.
- `test/` holds automated checks. Run them with `node --test test/*.mjs`.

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

The server reads the last 12 complete months of bank and credit card transactions once,
disconnects from QuickBooks, and passes the transactions to the visitor's browser.
It stores nothing.

## Publishing

Netlify publishes this site automatically from the `main` branch. Do not drag a folder or zip
into Netlify: that replaces the site without the server code and breaks the QuickBooks connection.
If an update shows "Failed: unrecognized Git contributor", open Deploys in Netlify and click
Trigger deploy, then Deploy project.
