# PRESSZILA

The GoDaddy Node.js app serves the agency website at `/` and the staff finance portal at `/accounts`. Both share one HTTP listener and hosting slot. The public site serves generated pages from `dist/`; Accounts uses Next.js and the hosting app’s managed MySQL database.

## Build and run

Use Node.js 22.13 or newer.

```sh
npm ci --omit=dev
npm run build
npm start
```

The host supplies `PORT`, which defaults to 3000 locally. After building, run `npm run check` to check the public pages. With the server running, run `npm run check:accounts` to check the public home, sign-in, static assets and access restrictions. Set `PRESSZILA_TEST_URL` for a different local port.

The marketing site still supports `npm run build:site` followed by `npm run dev` for a static-only local workflow. Its forms submit to the configured form service. `npm run build:github` exports the public pages for GitHub Pages. The Accounts routes require the Node.js server. The hosting entry point is `scripts/serve.mjs`.

## GoDaddy deployment

1. Preview this branch using the existing Accounts preview app or its ZIP upload. Use `/` as the hosting health-check path for the combined website. Open both `/` and `/accounts`, and test a normal sign-in and sign-out.
2. For production, update the existing GitHub-connected **company website** app. Confirm its connected branch and test its preview before selecting **Publish to Live**. The main domain and DNS already point at this hosting app.
3. GoDaddy supplies `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` when a hosted database is attached. Preview and Published for the **same app** share one database. A standalone Accounts preview and the company website are **different apps**. Check the destination database before setting up the owner or entering business records.
4. If the standalone Accounts app already contains records or staff logins you want to keep, pause new entries during cutover and take private backups of both databases. Have the database operator copy only the Accounts tables to an empty destination or a verified conflict-free schema. They are `company_book_operations`, `test_book_operations`, `team_members`, `team_visits`, `team_password_rules`, `login_limits` and `private_files`. Revoke open sessions during cutover. Verify client and invoice counts, balances, private documents and staff access against the source. Keep exports outside GitHub and web-accessible folders. If the new installation should have empty books, use its own database and owner setup.
5. Set `PRESSZILA_BOOKS_OWNER_EMAIL` in the target app’s Secrets. To create or recover its owner login, add `PRESSZILA_OWNER_SETUP_KEY`, a random secret of at least 32 characters kept by the owner. GoDaddy manages Preview and Published secrets separately. Restart the applicable variant after saving. Use **First owner login or recovery** at `/accounts/admin`. The setup key can be removed after setup and a fresh one configured later for recovery.
6. Normally the app verifies form origins using the request host. If GoDaddy rewrites the host and the app reports a form-origin error, set `PRESSZILA_PUBLIC_ORIGIN` to that variant’s exact HTTPS origin, e.g. `https://presszila.com` for the live site, without a path or trailing slash.
7. After publishing, check the main website and open `/accounts` in a signed-out browser. It should show the company sign-in screen. A signed-out request to `/accounts/api/books` should return HTTP 401. Give each staff member a separate login under Accounts settings.

The source contains the app and its bundled brand assets. Hosting secrets, financial records, password hashes and private uploads belong in the hosting environment.
