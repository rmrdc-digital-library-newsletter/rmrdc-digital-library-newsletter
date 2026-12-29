# RMRDC Digital Library — Production Scaffold

This package gives you a Netlify-hosted digital library frontend backed by Supabase for:

- publication search and filtering
- cover-card bookshelf with eight shelf rows per page and responsive pagination
- publication detail + flipbook-style reader
- analytics counters for views and downloads
- role-based admin upload page
- institutional styling you can brand further for RMRDC

## Folder structure

- `index.html` — public library homepage
- `viewer.html` — publication reader page
- `admin/` — staff login and upload area
- `css/styles.css` — site styles
- `js/` — application scripts
- `supabase/setup.sql` — database schema and security policies
- `netlify.toml` — Netlify deployment config

## Before you deploy

You need:

1. a GitHub account
2. a Supabase account
3. a Netlify account

---

## Step 1 — Create a GitHub repository

1. Unzip this project.
2. Create a new GitHub repository, for example `rmrdc-digital-library`.
3. Upload all files from the unzipped folder to the repository root.

Important: `index.html` must stay at the top level.

---

## Step 2 — Create your Supabase project

1. In Supabase, create a new project.
2. Wait until the database is ready.
3. Open **SQL Editor**.
4. Copy everything from `supabase/setup.sql` and run it.
5. Run `sql/SUPABASE_PUBLICATION_UPLOAD_UPGRADE.sql` to add the full publication upload schema, bibliographic metadata fields, and Storage permissions. This is required for existing projects too.
6. Run `sql/SUPABASE_PUBLICATION_RAG_UPGRADE.sql` to add page-vector storage, hybrid retrieval, indexing status, and the publication profile fields to existing deployments.

This creates:

- `profiles`
- `publications`
- `view_events`
- `download_events`
- `publications_with_stats`
- role-based security rules

## Super Admin account management

Run `sql/SUPABASE_SUPER_ADMIN_UPGRADE.sql` in the Supabase SQL Editor, then bootstrap the first Super Admin with the email address of an existing Supabase account. Replace the placeholder and run:

```sql
do $$
declare
  bootstrap_user_id uuid;
begin
  select id into bootstrap_user_id
  from auth.users
  where lower(email) = lower('YOUR_SIGN_IN_EMAIL');

  if bootstrap_user_id is null then
    raise exception 'No Supabase account found for that email';
  end if;

  insert into public.super_admins (user_id)
  values (bootstrap_user_id)
  on conflict (user_id) do nothing;

  insert into public.profiles (id, full_name, role)
  select id, coalesce(raw_user_meta_data->>'full_name', email), 'admin'
  from auth.users
  where id = bootstrap_user_id
  on conflict (id) do update set role = 'admin';
end
$$;
```

Deploy the staff-only `manage-admin-users` Edge Function (`supabase functions deploy manage-admin-users`) or let the production deployment workflow deploy it. The Super Admin dashboard section can promote existing accounts, restore their prior role when removing Admin access, and invite new administrators. Super Admin accounts cannot be changed from that screen. Invitations use Supabase Auth email delivery and redirect to `/reset-password.html`; configure Auth SMTP, the site's redirect allow list, and `CORS_ALLOWED_ORIGINS` for the exact site origin before inviting staff. Do not grant anyone the `service_role` key.

## Publication AI Auto Fill

Deploy the staff-only profile generator after setting both the Gemini and Hugging Face keys as Supabase Edge Function secrets. Admins must explicitly confirm that the document is public and free before profile generation is enabled. PDF profiles are temporarily staged through Gemini Files API and expire automatically after 48 hours; locked, subscriber-only, staff-only, and paid files are rejected server-side.

```powershell
supabase secrets set GEMINI_API_KEY="REPLACE_WITH_GEMINI_API_KEY" GEMINI_MODEL="gemini-2.5-flash" HUGGINGFACE_API_KEY="REPLACE_WITH_HUGGINGFACE_TOKEN"
supabase secrets set CORS_ALLOWED_ORIGINS="https://rmrdc-cas.netlify.app,http://localhost:5500,http://127.0.0.1:5500,http://localhost:5501,http://127.0.0.1:5501"
supabase functions deploy generate-publication-profile
```

The Auto Fill action extracts text from sampled PDF pages, including opening and closing pages, and retrieves field-specific evidence before asking Gemini for the research profile. The separate Generate Abstract / Summary action fills only blank fields; use Replace all and confirm to overwrite an existing abstract or key findings. Unsupported claims remain blank. Scanned PDFs can still upload and be OCR-indexed when the OCR worker is configured. API keys stay server-side.

The publication metadata lookup accepts ISBN, ISSN, or DOI in one input, normalizes common prefixes and punctuation, and fills only blank form fields. It tries Open Library then Google Books for ISBNs, Crossref then OpenAlex and Semantic Scholar for DOIs, and OpenAlex then Crossref's journal endpoint for ISSNs. Missing bibliographic fields are reported for manual review; these public metadata lookups require no API keys.

## AI Librarian (Publication RAG)

AI Librarian combines the canonical publication/Research Intelligence record, page-level chunks, PostgreSQL full-text matching, and 384-dimensional `sentence-transformers/all-MiniLM-L6-v2` embeddings. Gemini generates evidence-grounded answers, source citations, and relevant next-step recommendations. Citation links open the cited publication at the matching page where available. Embeddings are used by Supabase Edge Functions; Gemini keys remain server-side in Supabase and Netlify Functions.

The deployed chat UI posts `{ "question": "..." }` to `/.netlify/functions/ai-librarian`. This function uses the official `@google/genai` SDK, `gemini-2.5-flash`, and `RMRDC_STORE_ID` with the File Search tool. It returns an answer and the source titles/URIs in `groundingMetadata.groundingChunks` as clickable/listed citations. To enforce answers strictly grounded in the public RMRDC store, the chat no longer accepts arbitrary user-attached PDFs.

Set these Netlify environment variables: `GEMINI_API_KEY`, `RMRDC_STORE_ID` (`fileSearchStores/<id>`), `SUPABASE_URL`, and `SUPABASE_ANON_KEY`. The Netlify chat function applies a best-effort 15-requests/hour per-IP limit and a 10-minute in-memory response cache. Because Netlify can run multiple function instances and recycle them, in-memory quotas/cache are per instance and may reset; they are not a durable/global enforcement layer.

The admin dashboard's public PDF extraction posts a multipart PDF and an `is_public` flag to `/.netlify/functions/admin-extract-pdf`. The endpoint requires admin/editor authorization, blocks filenames containing restricted terms, stages the PDF with the Gemini Files API, optionally indexes public PDFs in the configured store, and returns validated structured summaries. Uploads are limited to 4 MB to stay within Netlify's function request body limits. Only explicitly approved, free public documents are sent by the admin UI; the temporary Files API copy expires automatically. Permanent File Search indexing is restricted to free, public PDFs and verifies the saved publication row in the Netlify function. Paid/private publications are not indexed. Existing File Search documents that are no longer public can be removed from Manage Publications with the `G×` action.

Admin Netlify functions verify bearer tokens against Supabase Auth and `profiles.role` (`admin` or `editor`) before allowing uploads or deletes. If not already applied, run `sql/SUPABASE_PUBLICATION_UPLOAD_UPGRADE.sql` to add `gemini_document_name` and the staff delete policy.

### Create and populate the public File Search Store

The standalone script creates or reuses a Gemini File Search Store, accepts only manifest rows marked `public` or `demo`, rejects suspicious restricted-looking paths, and tags indexed files with `visibility`, `sector`, `doc_type`, `year`, and the legacy `outputType` field. Do not put locked investor-room files in the manifest or its PDF folder.

```powershell
python -m pip install -U google-genai
python scripts/upload_rmrdc_file_search.py --pdf-dir "C:\path\to\public-pdfs" --manifest "C:\path\to\manifest.csv"
```

The CSV columns are `relative_path,visibility,sector,doc_type,year`. Set `GEMINI_API_KEY` in Colab Secrets or the local environment. The script prints the full `fileSearchStores/<id>` value; save it as `GEMINI_FILE_SEARCH_STORE_NAME` in Supabase and Netlify. Re-running with `RMRDC_STORE_ID` or `--store-id` reuses that store, and a local state file avoids uploading unchanged PDFs twice. This uploader does not bypass Google project quotas or billing eligibility: the current project may still return 403 if its Gemini Free Tier is unavailable.

Public/demo technology document processing additionally generates structured researcher, investor, and fabricator summaries. Apply `supabase/migrations/20261229110000_public_ai_document_roles.sql` before deploying the updated functions. Only documents whose database access tier is `demo` are sent to Gemini; subscriber/staff documents remain available to the controlled OCR/database workflow but are not used in Gemini prompts.

Configure these Supabase Edge Function secrets:

- `HUGGINGFACE_API_KEY` for MiniLM embeddings. The hosted endpoint has provider quotas; it is not unlimited free compute.
- `EMBEDDING_MODEL` optionally overrides the default MiniLM model. Do not change it without re-embedding all records and matching the database vector dimension.
- `PADDLEOCR_SERVICE_URL` and `PADDLEOCR_WORKER_SECRET` for the existing private OCR worker.
- `SUPABASE_STORAGE_HOST` for the worker's allowed Supabase Storage hostname.
- `GEMINI_API_KEY` and `RMRDC_STORE_ID` in `fileSearchStores/<id>` format for Netlify AI Librarian and admin PDF extraction.
- `GEMINI_FILE_SEARCH_STORE_NAME` is still accepted as a compatibility alias by the legacy Netlify publication sync functions.
- `CORS_ALLOWED_ORIGINS` including local development and deployed site origins.

Deploy AI Librarian and indexing functions:

```powershell
supabase functions deploy ai-librarian
supabase functions deploy index-publication
supabase functions deploy recommend-publications
supabase functions deploy generate-publication-profile
supabase functions deploy process-technology-document
supabase functions deploy technology-ai
supabase functions deploy generate-investor-business-model
```

The admin publication list shows indexing status and supports retrying failed records. Uploads validate the PDF signature and size, save the original to Supabase Storage, and open it in the PDF flipbook viewer. The upload flow then waits for indexing and reports whether page-level evidence was indexed; OCR or model outages do not roll back the saved publication, and failed records can be retried from Manage Publications. PDF indexing requires the OCR worker to be reachable from Supabase; HTML eBook indexing reads HTML files from the existing `documents` bucket. External eBook URLs are intentionally not fetched by the indexer.

## Paystack payments for paid publications

Run `supabase/payments-setup.sql` in the Supabase SQL Editor. It creates a private purchase ledger; payment records are accessible only to Supabase Edge Functions using the service-role key. Paid PDFs must be uploaded as private files using the `paid-documents` bucket, with their storage path saved in `publications.pdf_path`.

In Paystack **Test Mode**, copy the Test Secret Key from **Settings → API Keys & Webhooks** and store it as a Supabase Edge Function secret. Do not put the secret key in frontend code, commit it, or send it in chat. Keep any existing `SITE_URL` secret unchanged. `PAYSTACK_CALLBACK_URL` optionally overrides the payment-return page; for local testing set it to `http://localhost:3000/viewer.html` (or port 3001). If it is omitted, the function uses the existing `SITE_URL` and appends `/viewer.html`.

If the library is opened from a LAN hostname or IP address, set `PAYSTACK_ALLOWED_ORIGINS` to the exact origin (scheme, host, and port), such as `http://YOUR-LAN-IP:3000`. This is added only to the Paystack functions and does not replace the shared `CORS_ALLOWED_ORIGINS` setting.

```powershell
supabase secrets set PAYSTACK_SECRET_KEY="sk_test_REPLACE_WITH_YOUR_TEST_SECRET" PAYSTACK_CALLBACK_URL="http://localhost:3000/viewer.html"
supabase secrets set CORS_ALLOWED_ORIGINS="https://YOUR-LIBRARY-DOMAIN,http://localhost:3000,http://localhost:3001"
supabase functions deploy paystack-initialize
supabase functions deploy paystack-verify
```

Keep the production site URL in `SITE_URL`, because other Edge Functions may rely on it. The checkout charges the publication's configured price in NGN. Paystack verifies the transaction server-side against the expected amount, currency and buyer email; only then does the viewer receive a 15-minute signed URL for the private PDF. After verification, the viewer shows a receipt with the publication, amount, payer email, payment date and reference; users can print it or save it as a PDF. Deploy `paystack-verify` after updating it so the return flow includes the receipt details. Test with Paystack test credentials before switching the Edge Function secret to a live secret key.

## Publication email notifications

Run `supabase/email-setup.sql` in the Supabase SQL Editor. It creates and upgrades subscriber preferences, notification logs, and the one-time welcome-email state. It also installs the auth-user trigger used to mark only newly created accounts as eligible for a welcome email. Existing profiles remain ineligible and are not emailed in bulk. Configure these environment variables in the Netlify site settings (do not put them in browser code):

```text
RESEND_API_KEY=re_...
EMAIL_FUNCTION_TOKEN=<long-random-server-only-token>
```

Configure the same token for Supabase Edge Functions:

```powershell
supabase secrets set EMAIL_FUNCTION_TOKEN="<same-long-random-token>" NETLIFY_EMAIL_ENDPOINT="https://rmrdc-cas.com.ng/.netlify/functions/send-email" SITE_URL="https://rmrdc-cas.com.ng"
supabase secrets set CORS_ALLOWED_ORIGINS="https://rmrdc-cas.com.ng,http://localhost:5500,http://127.0.0.1:5500,http://localhost:5501,http://127.0.0.1:5501"
supabase secrets set CAS_CAMPAIGN_CRON_SECRET="USE-A-LONG-RANDOM-VALUE"
```

The Netlify email function keeps `RESEND_API_KEY` server-side and requires `EMAIL_FUNCTION_TOKEN`; set that same token as a Supabase secret so Edge Functions can call the authenticated Netlify endpoint. The sender is fixed to `RMRDC CAS <noreply@rmrdc-cas.com.ng>`. Do not expose either secret in browser code. Supabase supplies `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.

To send Supabase sign-up confirmation and password-reset emails through Resend, configure custom SMTP in **Supabase Dashboard → Authentication → SMTP Settings**:

- Host: `smtp.resend.com`
- Port: `465` (SSL) or `587` (STARTTLS)
- Username: `resend`
- Password: your Resend API key (enter it only in the dashboard)
- Sender email: `noreply@rmrdc-cas.com.ng`
- Sender name: `RMRDC CAS`

New public accounts receive one welcome email after their email is confirmed and they first sign in. Failed sends can retry at a later sign-in; successful sends are recorded and not repeated. The SQL trigger marks only new accounts eligible. New registrations are also added to the subscriber list using their selected interests and email-alert preference. In **Admin → Subscribers**, administrators can enable or disable publication-email delivery for each person. Publication alerts require the user's opt-in, admin delivery enabled, an active subscription, and a matching research area. The Alert Notifications area includes a newsletter composer for eligible subscribers, research-area filters, individual recipients, previews, test messages, immediate delivery, or scheduling. Campaigns are queued, retried on provider failures, and include unsubscribe links. After upload, the admin page reports email and WhatsApp delivery counts and surfaces delivery errors. WhatsApp alerts additionally require `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and an approved `WHATSAPP_TEMPLATE_NAME` template. A successful function response confirms provider acceptance, not inbox placement.

Set `ADMIN_EMAIL` as a Supabase Edge Function secret for enquiry notifications. Set `RMRDC_STAFF_EMAILS` to the comma-separated staff recipients for technology-workflow notifications; if omitted, the workflow uses `ADMIN_EMAIL`.

The Netlify endpoint is server-to-server only. It accepts `POST /.netlify/functions/send-email` with `to`, `subject`, and `html` and/or `text`, and requires `Authorization: Bearer <EMAIL_FUNCTION_TOKEN>`. Do not call it from browser code or expose the shared token.

Deploy the campaign and unsubscribe functions alongside the publication alert function:

```powershell
supabase functions deploy notify-enquiry
supabase functions deploy notify-publication-subscribers
supabase functions deploy notify-technology-workflow
supabase functions deploy send-cas-bulletin
supabase functions deploy send-cas-email-campaigns
supabase functions deploy cas-email-unsubscribe
supabase functions deploy resend-cas-email-webhook
supabase functions deploy send-publication-email
supabase functions deploy send-welcome-email
supabase functions deploy create-research-user
```

For campaign delivery analytics, add a Resend webhook pointing to `https://YOUR-PROJECT.supabase.co/functions/v1/resend-cas-email-webhook`. Subscribe to `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.opened`, `email.clicked`, `email.failed`, and `email.suppressed`. Copy its signing secret from Resend and set it in Supabase with `supabase secrets set RESEND_WEBHOOK_SECRET="whsec_..."`. The endpoint verifies the Svix signature against the raw request and ignores duplicate event IDs.

Open and click events require tracking to be enabled for the verified sending domain in Resend's domain configuration. Open counts are approximate because mail privacy features can block or prefetch tracking pixels; delivered/opened/clicked totals count unique recipients, while each recipient row also shows event counts.

To process scheduled campaigns and drain large immediate sends, enable the Supabase `pg_cron`, `pg_net`, and Vault extensions. Set `CAS_CAMPAIGN_CRON_SECRET` in Edge Function secrets to a long random value. Store the same value, your project URL, and your Supabase anon/publishable key in Vault, then run `supabase/cas-email-scheduler.sql`:

```sql
select vault.create_secret('https://YOUR-PROJECT.supabase.co', 'cas_project_url');
select vault.create_secret('YOUR_SUPABASE_ANON_KEY', 'cas_publishable_key');
select vault.create_secret('YOUR_CAS_CAMPAIGN_CRON_SECRET', 'cas_campaign_cron_secret');
```

The scheduler processes due campaigns every minute. Run the updated `supabase/email-setup.sql` before deploying these functions, then publish the updated frontend to Netlify.

---

## Step 3 — Create storage buckets

The publication upload upgrade creates these buckets and staff upload policies:

- `covers` → Public bucket
- `documents` → Public bucket
- `paid-documents` → Private bucket

These names must match the values in `js/config.js`.

---

## Step 4 — Enable email authentication

1. Go to **Authentication** in Supabase.
2. Enable **Email** sign-in.
3. Create at least one user in **Authentication > Users**.
4. After the user is created, go to the `profiles` table and change that user's role:

- `admin` for full control
- `editor` for upload access
- `viewer` for read-only

You can update a role using SQL like this:

```sql
update public.profiles
set role = 'admin'
where id = 'YOUR_USER_UUID';
```

---

## Step 5 — Add your Supabase keys to the site

Open `js/config.js` and replace the placeholders:

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_SUPABASE_ANON_KEY",
  STORAGE_BUCKET_COVERS: "covers",
  STORAGE_BUCKET_DOCUMENTS: "documents"
};
```

Use the **Project URL** and **anon public key** from **Supabase > Settings > API**.

---

## Step 6 — Configure GitHub Actions deployment

The workflow in `.github/workflows/deploy.yml` runs tests and a production build on pull requests to `main`. A push to `main`, or a manual run from **Actions → Production deployment**, deploys the site to Netlify and then deploys the listed Supabase Edge Functions.

Add these GitHub repository secrets under **Settings → Secrets and variables → Actions**:

- `NETLIFY_AUTH_TOKEN` — a Netlify personal access token.
- `NETLIFY_SITE_ID` — the production site's API ID from Netlify site settings.
- `SUPABASE_ACCESS_TOKEN` — a Supabase access token with permission to deploy Edge Functions.

Before deploying, configure the runtime secrets in their hosting services. Netlify needs `RESEND_API_KEY` and `EMAIL_FUNCTION_TOKEN`; Supabase Edge Functions need the matching `EMAIL_FUNCTION_TOKEN` and `NETLIFY_EMAIL_ENDPOINT`. Keep the shared token identical in both services, and never put provider secrets in frontend code or repository files.

The workflow deploys application code and the selected Edge Functions; it does not execute SQL scripts. Apply any required database SQL changes in the Supabase SQL Editor before the first production deployment. GitHub Actions will deploy only after verification succeeds.

## Smoke tests

Run `npm run test:smoke` to start a local Next.js server and check key portal routes, login portal selection, researcher login handoff, PDF upload validation and chat attachment behavior, and 404 handling.

---

## Step 7 — Sign in to the admin page

1. Open `/admin/`.
2. Sign in with your Supabase staff account.
3. Upload:
   - cover image
   - PDF document
   - title, authors, type, year, abstract

After upload:

- the cover appears on the homepage
- the viewer page loads the PDF in the flipbook area
- views and downloads begin counting automatically

---

## How analytics works

- opening a publication viewer inserts a row in `view_events`
- clicking download inserts a row in `download_events`
- counts are aggregated in `publications_with_stats`

These counters are visible on the homepage sort option and in the viewer sidebar.

## Search indexing and privacy-friendly analytics

- Public page metadata, canonicals, social cards and homepage structured data are injected by `app/site-chrome.ts`.
- `app/sitemap.ts` generates the public sitemap from the site routes and the pilot/patent catalogue; `public/robots.txt` points crawlers to it.
- The Search Console HTML-file verification is served from `/googlef249c90fbd836302.html`; deploy the site and choose the HTML file verification method in Search Console. Alternatively, replace `YOUR_VERIFICATION_CODE` in `app/site-chrome.ts` if using the HTML-tag method.
- Google Analytics is inactive by default. To enable it, replace `G-XXXXXXXXXX` in `public/js/privacy-analytics.js` with the GA4 Measurement ID and redeploy. The event allowlist excludes private routes and does not send search terms, account identifiers or other event parameters.
- The social preview image is `public/assets/og-image.png` (1200 × 630). Replace it with approved RMRDC artwork if desired, keeping the same dimensions and URL.

---

## How roles work

- `admin` — can upload and manage content, and can read profile rows
- `editor` — can upload and update publications
- `viewer` — cannot upload

The admin page checks the signed-in user's role before enabling upload inputs.

---

## Flipbook note

This package uses PDF.js to render pages and PageFlip to create a flipbook-style reading experience.

That means:

- it behaves like a book viewer
- it works with standard PDFs
- very large scanned PDFs may load more slowly

For very large files, encourage users to also use the direct PDF open button.

---

## Recommended next enhancements

1. edit and delete publications from the admin panel
2. cover image fallback generation
3. subject tags and keyword taxonomy
4. dashboard charts for analytics
5. custom domain like `library.rmrdc.gov.ng`

---

## Troubleshooting

### Nothing loads on the homepage
Check `js/config.js` and confirm your Supabase URL and anon key are correct.

### Admin login works but upload is disabled
Your user probably has `viewer` role. Update `profiles.role` to `admin` or `editor`.

### Covers or PDFs do not open
Check that your storage buckets are public and named exactly `covers` and `documents`.

### Netlify deploy works locally but not online
Confirm the repository root contains `index.html` and that Netlify publish directory is `.`


## RMRDC Research-to-Industry Intelligence Platform concept

This version reframes the original Digital Library/CAS site as a proposed **Research-to-Industry Intelligence Platform**. The digital library remains the evidence base, while the new interface introduces:

- Investor and industry information pathways
- Technology and research opportunity profiles
- Raw-material intelligence
- Sector intelligence briefs
- Example investor decision filters
- Research-to-industry matching concepts
- An AI-assisted research discovery layer

The platform is structured around validated institutional information requirements and is designed to connect RMRDC research evidence with industry, investment, raw-material and commercialization workflows. Investor preferences are captured as structured profile data so that matching and CAS/SDI delivery can be personalized.

### Portal dashboards
- `researcher-portal.html` — rich researcher workspace for technology submission, TRL, investor interest, engagement, analytics and deal-room workflows.
- `investor-portal.html` — rich investor/industry workspace for technology discovery, matching, market intelligence, saved opportunities, information requests and engagement.


## v3.0 Research-to-Industry Intelligence Upgrade

The v3 migration adds an additive research-to-industry workflow without replacing the v2.9 CAS/SDI foundation.

### New modules

- `technology-opportunity.html` — controlled public opportunity profile with premium-field locking.
- `investor-portal.html` — existing investor workspace retained and linked to the new workflow.
- `fabricator-portal.html` — engineering/fabrication capability profile and deployment pathway.
- `dealroom.html` — participant workspace for engagement through commercialisation.
- `admin/technology-opportunities.html` — RMRDC review, approval and investor-request workspace.
- `sql/SUPABASE_RESEARCH_TO_INDUSTRY_V3_UPGRADE.sql` — additive database migration.

### New database entities

`platform_subscriptions`, `technology_opportunities`, `investor_profiles_v2`, `investor_requests`, `technology_investor_submissions`, `fabricator_profiles_v2`, `fabrication_requests`, `dealrooms`, `dealroom_activities`, and `platform_notifications`.

### Access model

Basic discovery is public. Detailed technical, production, market, investment, regulatory and engagement fields are treated as controlled information. An active record in `platform_subscriptions` unlocks premium fields in the opportunity detail page.

The investor portal loads published records from `public_technology_opportunities` and links each approved record to its Lean Canvas. From **Admin → Technology Opportunities**, an authenticated RMRDC admin or editor can import the 80 static patent/TIC assets, six investor examples, and the 46 homepage pilot/patent records as approved opportunities. The signed-in staff member is recorded as creator and approver for new records; matching drafts retain their creator and record the signed-in staff member as approver. Re-running the import skips duplicate patent references, promotes matching drafts, refreshes recommendations for approved records, and preserves archived records while adding a new approved entry for that static card. Patent references are retained in the imported summary for compatibility with deployments that do not have the optional `patent_reference` column. Demo match percentages and market signals are not imported. Model generation requires an active investor subscription and uses approved database data plus any processed document evidence; when documents are unavailable, the Lean Canvas identifies that it relies on the approved record only.

Investor subscriptions use a one-time Paystack payment of ₦25,000 for one year of access; they do not auto-renew. Free accounts retain basic discovery, search, profiles and public RMRDC information. An active subscription unlocks the existing premium technical, production, market, raw-material, IP, commercialisation and investor-engagement features. Payment is verified server-side before an entitlement is activated. Apply `supabase/migrations/20261227181000_investor_paystack_subscription.sql`, then deploy `investor-subscription` and publish the updated portal assets. The function uses the existing `PAYSTACK_SECRET_KEY` secret; do not expose it in frontend code.

### Recommended deployment order

1. Keep the existing v2.9 schema and working portals.
2. Run `sql/SUPABASE_RESEARCH_TO_INDUSTRY_V3_UPGRADE.sql`.
3. Run `sql/SUPABASE_PUBLIC_RESEARCHER_PORTFOLIO.sql` to enable public researcher profiles containing approved opportunities only.
4. Verify RLS policies with test accounts for Admin, Editor, Researcher, Investor and Fabricator.
5. Create/approve technology opportunity records.
6. Activate subscriptions through the chosen billing workflow.
7. Test the complete pathway: Researcher → Technology → RMRDC Validation → Investor Match → Interest → Fabricator/Engineer → Dealroom → Commercialisation.

### Governance note

The migration makes RMRDC staff the approval boundary for investor-facing opportunities. Researchers can create/update their own opportunity records, but public discovery is restricted to `visibility='approved'`. Detailed commercial information should still be reviewed for confidentiality, IP and disclosure suitability before approval.

## Hybrid technology recommendations

The hybrid recommender extends the existing `technologies` and `technology_opportunities` records. Apply `supabase/migrations/20261227100000_hybrid_recommender.sql` before deploying the `on-technology-approved` Edge Function. The function requires the existing `GEMINI_API_KEY` secret; `GEMINI_EMBEDDING_MODEL` is optional and defaults to `gemini-embedding-001`.

RMRDC admins and editors trigger embedding and recommendation distribution when they approve an opportunity. If processing fails after approval, use **Refresh recommendations** in the approval list to retry. The four portals read role-specific recommendations and in-app notifications from Supabase. Email recommendations are sent only for `notifications_feed` rows with email status `pending`, which the database creates from each user's email-alert preference. The approval Edge Function invokes the service-role-only `send-email-alert` Edge Function; messages include the patent number, title, sector, CapEx, relevance, and a direct technology link. WhatsApp preferences continue through the existing server-side provider.

The recommender uses `user_preferences`, behavior events and private `technology_embeddings`; vector records are not exposed to browser clients. Email and WhatsApp delivery are enabled through the existing server-side providers:

```powershell
supabase secrets set NETLIFY_EMAIL_ENDPOINT="https://rmrdc-cas.com.ng/.netlify/functions/send-email"
supabase secrets set EMAIL_FUNCTION_TOKEN="<same-long-random-token>"
supabase secrets set WHATSAPP_TOKEN="<approved-Meta-access-token>"
supabase secrets set WHATSAPP_PHONE_NUMBER_ID="<WhatsApp-phone-number-id>"
supabase secrets set WHATSAPP_TEMPLATE_NAME="technology_recommendation_alert"
supabase secrets set SITE_URL="https://rmrdc-cas.com.ng"
supabase secrets set RESEND_API_KEY="re_your_key_here"
supabase secrets set RESEND_FROM_EMAIL="RMRDC Intelligence Platform <noreply@rmrdc-cas.com.ng>"
```

Verify `rmrdc-cas.com.ng` as a sending domain in Resend before using that sender address. Create and approve the Meta template `technology_recommendation_alert` with four body parameters: recipient name, technology title, match reason, and details URL. The approval Edge Function also requires `GEMINI_API_KEY`. Apply the recommender migration first, then deploy `on-technology-approved` and `send-email-alert` (both are included in the production deployment workflow). Neither secrets nor database migrations are applied to the hosted project by this code change.
