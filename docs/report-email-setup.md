# Report email setup: "Send my report" on the Health Check

The Health Check can email visitors their score from `cristina@clearbooksfirm.com`. It takes one sign-in as
Cristina. Until it's finished, the live site doesn't show the form. Previews show it, but send nothing.

This uses its own permission, separate from the booking calendar, so setting it up can't affect bookings. It
allows sending only: the website can't read Cristina's email.

1. In https://console.cloud.google.com, open the `ClearBooks Booking` project. Go to **APIs & Services >
   Library**, find **Gmail API**, and select **Enable**.
2. Open https://developers.google.com/oauthplayground. Select the gear, check **Use your own OAuth
   credentials**, and enter the same Client ID and secret used for booking (see `booking-setup.md`).
3. In **Step 1**, paste this into "Input your own scopes" and select **Authorize APIs**:
   `https://www.googleapis.com/auth/gmail.send`
4. Sign in as **Cristina** and select **Allow**.
5. In **Step 2**, select **Exchange authorization code for tokens** and copy the **Refresh token**.
6. In Netlify, add it under **Project configuration > Environment variables** as `GOOGLE_MAIL_REFRESH_TOKEN`,
   for all deploy contexts, marked as secret. Don't change `GOOGLE_REFRESH_TOKEN`: that one is for booking.
7. Redeploy the preview, finish a Health Check there, and send the report to your own address.

Never paste the client secret or refresh token into chat, email, or this repository.

## Good to know

- Each email also appears in Cristina's Sent folder, and replies go to Cristina.
- Each lead is saved in Netlify under **Forms > health-check**, with the stage `report_emailed`. If sending
  fails, the stage is `report_email_failed`, so you can follow up yourself. Previews can't save this copy.
- To count it in Google Analytics as a key event, mark `health_check_report_emailed` as one after it first appears.
  In Meta, create a custom conversion from the event with the same name.
