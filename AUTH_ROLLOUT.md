# Authentication rollout status

Live Supabase project inspected on 25 September 2026.

- Email/password signup enabled; confirmation email required.
- Existing `auth.users` trigger trusted arbitrary signup metadata for admin/editor. Replaced with a public-role allow list and a profile update role guard in `supabase/secure_portal_registration.sql`. SQL editor returned success.
- `user_interests` and `custom_interests` had RLS enabled but no policies. Added per-user select, insert, delete policies. SQL editor returned success.
- Auth Site URL is `https://rmrdc-cas.netlify.app`; login and reset-password HTML URLs are now allowed. Localhost redirects remain for development.
- Site code now sends sign-up confirmation to its own login page, completes profile and role-specific fields after confirmation, and syncs interests. The client cannot confer staff roles.
- Run `sql/SUPABASE_MULTI_PORTAL_ROLES_AND_PUBLIC_READ.sql` after the existing auth/profile migrations to create `user_roles`, backfill current portal roles, seed future sign-ups, and restore anonymous read access to public research outputs.
- Portal registration reuses an existing account only after the user supplies its current password; it then adds the selected portal role without replacing earlier role assignments. Portal guards wait for Supabase session initialization and check role membership before showing protected content.

Researcher acceptance check: publish the updated frontend to a staging URL allowed in Auth redirects; register a fresh researcher with a mailbox you control, confirm email, sign in, verify the `user_roles` row and matching `researcher_profiles` row, then check sign-out, password reset and access denial for `/admin/index.html`. Sign in with that same account and add Investor or Fabricator from the matching role registration link; verify both role rows remain and both portal routes work. Repeat for the other roles.

End-to-end verification still requires deploying the updated source and a controlled test mailbox. The live site currently serves older sign-in code. Do not call sign-up complete until the confirmation link and portal redirect have been exercised.
