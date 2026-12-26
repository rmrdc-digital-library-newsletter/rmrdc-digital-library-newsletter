# Technology workflow notifications

Deploy from the repository root with:

```powershell
supabase functions deploy notify-technology-workflow
```

Set these in Netlify site environment variables:

```powershell
RESEND_API_KEY=re_...
EMAIL_FUNCTION_TOKEN=<long-random-server-only-token>
```

Set the same server-only token in Supabase so this function can call the Netlify sender:

```powershell
supabase secrets set EMAIL_FUNCTION_TOKEN="<same-long-random-token>" NETLIFY_EMAIL_ENDPOINT="https://rmrdc-cas.com.ng/.netlify/functions/send-email"
supabase secrets set RMRDC_STAFF_EMAILS="industry@rmrdc.gov.ng,admin@rmrdc.gov.ng"
supabase secrets set ADMIN_PORTAL_URL="https://your-domain.example/admin/technology-opportunities.html"
supabase secrets set INVESTOR_PORTAL_URL="https://your-domain.example/investor-portal.html#discover"
```

`RMRDC_STAFF_EMAILS` is a comma-separated fallback/notification list. Staff and investor in-app alerts are written to `platform_notifications` using the service role. The function sends staff a review-request email when a researcher submits a technology and sends investor approval alerts when staff publishes it. All outbound email uses the fixed sender `RMRDC CAS <noreply@rmrdc-cas.com.ng>`.

The `rmrdc-cas.com.ng` sender domain must be verified in Resend.

An authenticated, active investor can request a test delivery with `event: "test"` and an approved `opportunity_id`. The test email is sent only to that investor's own account email and is marked as a test; it does not notify other investors. Normal approval events remain staff-only and notify the investor list.
