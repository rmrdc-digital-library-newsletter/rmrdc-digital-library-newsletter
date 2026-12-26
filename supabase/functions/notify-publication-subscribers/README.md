# notify-publication-subscribers Edge Function

This function sends publication email alerts only to registered research users whose `research_areas` overlap the uploaded publication's `research_areas`.

Set these in Netlify site environment variables:

```bash
RESEND_API_KEY=re_...
EMAIL_FUNCTION_TOKEN=<long-random-server-only-token>
```

Set the same server-only token in Supabase so this function can call the Netlify sender:

```bash
supabase secrets set EMAIL_FUNCTION_TOKEN="<same-long-random-token>" NETLIFY_EMAIL_ENDPOINT="https://rmrdc-cas.com.ng/.netlify/functions/send-email"
supabase secrets set SITE_URL="https://rmrdc-cas.com.ng"
```

Deploy:

```bash
supabase functions deploy notify-publication-subscribers
```

The sender address is fixed by the Netlify function to `RMRDC CAS <noreply@rmrdc-cas.com.ng>`. Do not put either secret in browser code.
