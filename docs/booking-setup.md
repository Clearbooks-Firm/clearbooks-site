# Booking setup: Google Calendar and Netlify

It takes one sign-in as Cristina. Until it's finished, `/book/` shows
"Online booking isn't available right now" with the phone number and the contact page.

## 1. Google Cloud (signed in as a clearbooksfirm.com account)

This was done once already. To change whose calendar is used, start at section 2 with the same Client ID and secret.

`cristina@clearbooksfirm.com` must be its own Google Workspace account with a calendar, not an alias of another address.

1. Open https://console.cloud.google.com and create a project named `ClearBooks Booking`. Check that the
   organization is clearbooksfirm.com.
2. Go to **APIs & Services > Library**, find **Google Calendar API**, and select **Enable**.
3. Go to **Google Auth Platform** and select **Get started**. App name: `ClearBooks Booking`. For
   **Audience**, choose **Internal**. If Internal isn't offered, choose External and then publish the app:
   in "Testing" status Google ends the connection after 7 days.
4. Go to **Clients > Create client**. Type: **Web application**. Under **Authorized redirect URIs**, add
   `https://developers.google.com/oauthplayground`
5. Copy the **Client ID** and **Client secret** somewhere safe. Google may show the secret only once.

## 2. Connect Cristina's calendar

1. Open https://developers.google.com/oauthplayground
2. Select the gear (top right), check **Use your own OAuth credentials**, and enter the Client ID and secret.
3. In **Step 1**, paste both of these into "Input your own scopes", separated by a space, then select
   **Authorize APIs**:
   `https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy`
4. Sign in as **Cristina** (`cristina@clearbooksfirm.com`) and select **Allow**. The account that signs in becomes the event organizer.
5. In **Step 2**, select **Exchange authorization code for tokens** and copy the **Refresh token**.

## 3. Netlify variables

In Netlify, open the ClearBooks project, then **Project configuration > Environment variables**. Add these for
all deploy contexts, so the preview can be tested:

| Name | Value | Mark as secret? |
|---|---|---|
| `GOOGLE_CLIENT_ID` | From step 1 | No |
| `GOOGLE_CLIENT_SECRET` | From step 1 | Yes |
| `GOOGLE_REFRESH_TOKEN` | From step 2 | Yes |
| `GOOGLE_CALENDAR_ID` | `cristina@clearbooksfirm.com` | No |

Leave `GOOGLE_CALENDAR_ID` unmarked. The same address is in the code as an invitee, and Netlify can stop a
deploy when it finds a value marked secret in the files.

Never paste the client secret or refresh token into chat, email, or this repository.

Optional, only to change the defaults:

| Name | Default |
|---|---|
| `BOOKING_DAYS` | `1,2,3,4,5` (0 is Sunday, 6 is Saturday) |
| `BOOKING_START` / `BOOKING_END` | `09:00` / `17:00` |
| `BOOKING_TIMEZONE` | `America/New_York` |

## 4. Test on the preview

1. In Netlify, open **Deploys**, choose the pull request's preview, and redeploy it so it picks up the variables.
2. Open `/book/` on the preview. Compare the open times with Cristina's calendar.
3. Book a time with a personal email address. **This is a real booking.** Check that:
   - the visitor, Cristina, and Alex each get the invitation, and the Meet link opens
   - the invitation shows the time in the time zone you picked
   - the time is no longer offered when you reload `/book/`
4. Delete the test event from Cristina's calendar.

## 5. After merging

Book one more test on clearbooksfirm.com, then open **Forms** in Netlify and check that `consultation-booking`
has the entry. This can't be tested on the preview: the preview needs a Netlify login, which blocks the saved
copy. The booking itself works either way. Delete the test event afterwards.

## Good to know

- In Google Calendar, check **Settings > Time zone** for Cristina. It should be Eastern Time, not UTC.
- Cristina's calendar decides what's open. Cristina should add holidays and time off as events marked **Busy**.
- Alex is invited to every call, but Alex's calendar isn't checked for conflicts.
- If a guest declines, the event stays on the calendar. Delete it to open the time again.
- If booking stops working, check the function log in Netlify. `invalid_grant` means the Google connection
  ended: repeat section 2 and replace `GOOGLE_REFRESH_TOKEN`.
- An email address can hold two upcoming consultations at a time, and each visitor can try five bookings a minute.
