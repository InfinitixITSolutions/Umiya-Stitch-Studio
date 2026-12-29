# Deploying Umiya Cutpiece

The app runs on Vercel. Its data and the owner's login live in the Neon project `umiya-stitch-studio`, and a weekly
copy of all data goes to a Google Drive folder. All three accounts belong to Infinitix. Do the steps in order;
each one ends with what you should see.

## 1. Neon: the prod database

1. The Neon project `umiya-stitch-studio` (organisation Umiya, region **AWS Asia Pacific 1, Singapore**) already
   exists, with a free plan. The app's server runs in Singapore too (`"regions": ["sin1"]` in `vercel.json`;
   change both together).
2. From the repo root, copy the project's pooled connection string (Neon Console → Connect) into `.env.local` as
   `DATABASE_URL`, add `AUTH_SECRET` (`openssl rand -hex 32`), then apply the migrations:

   ```sh
   npm run db:migrate
   ```

   Expected: `applied 20261203000001_schema.sql` to `20261203000008_login_attempts.sql`. They also add the
   shop's details, the 8 garments with their fields, and slip numbers starting at 1745. Running it again
   applies only what is new.
3. Create the owner's login (the password stays out of the shell history if you type it in the prompt):

   ```sh
   OWNER_EMAIL=owner@example.com OWNER_PASSWORD='a long password' npm run db:owner
   ```

   Add `--reset-password` to set a new password for an existing login. There is no sign-up page: logins are
   only made with this command.
4. Test against a **Neon branch** (a free copy), never the live database: create a branch `dev-test`, put its
   connection string in `.env.test.local` as `DATABASE_URL` and `TEST_DATABASE_URL`, and run
   `node --env-file=.env.test.local scripts/create-owner.mjs` once for the e2e owner.

## 2. Google Drive: the backup folder and its login

The backup logs in to Google as the Infinitix account, using an OAuth refresh token with the scope
`drive.file`. That scope only lets the app see files it created itself, so the folder must be made through
the app's own OAuth client (step 5 below). The app cannot see a folder made by hand in Drive, and every
backup would fail. The spec's service account is not used because a service account has no Drive storage of
its own.

1. In the Google Cloud console, signed in as the Infinitix Google account, create a project (for example
   `umiya-backup`). Then enable the **Google Drive API** under APIs & Services → Library.
2. In Google Auth Platform, set the app name to `Umiya backup` and choose the audience:
   - **Internal** if the account is on Google Workspace.
   - Otherwise **External**, then press **Publish app** so the status is **In production**.

   Google expires an app's refresh tokens after 7 days while it is in *Testing*, so the second weekly backup
   would fail. `drive.file` is not a sensitive scope, so publishing needs no review by Google.
3. Under Clients → Create client, choose **Web application** and add the authorised redirect URI
   `https://developers.google.com/oauthplayground`. The client ID and secret are `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`.
4. Open the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground):
   1. Under settings (the gear), tick **Use your own OAuth credentials** and paste the client ID and secret.
   2. In step 1, enter the scope `https://www.googleapis.com/auth/drive.file`, press **Authorize APIs**,
      and allow it as the Infinitix account.
   3. In step 2, press **Exchange authorization code for tokens**. The refresh token is
      `GOOGLE_REFRESH_TOKEN`.
5. Still in the Playground, in step 3, create the folder:
   1. Set the method to **POST** and the request URI to `https://www.googleapis.com/drive/v3/files`.
   2. Enter this JSON request body:

      ```json
      { "name": "Umiya Cutpiece backups", "mimeType": "application/vnd.google-apps.folder" }
      ```

   3. Press **Send the request**. The `id` in the response is `DRIVE_FOLDER_ID`, and the folder shows in
      the account's My Drive.

   Do not press *Revoke token* in the Playground: it would also cancel the refresh token.

## 3. Vercel: the app

1. In the Infinitix Vercel team, go to Add New → Project and import the GitHub repo
   `InfinitixITSolutions/Umiya-Stitch-Studio`. The defaults are right: Next.js, the repo root and
   `next build`. Node 24 comes from `engines` in `package.json`.
2. Add these environment variables for **Production** before the first deploy, so the first build has them. Do not add them for Preview: a preview of another branch must not touch
   the shop's data.

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon pooled connection string of the live database; mark it Sensitive |
   | `AUTH_SECRET` | output of `openssl rand -hex 32`; mark it Sensitive (changing it logs everyone out) |
   | `CRON_SECRET` | output of `openssl rand -hex 32`; mark it Sensitive, and keep a copy in the password manager |
   | `GOOGLE_CLIENT_ID` | from step 2.3 |
   | `GOOGLE_CLIENT_SECRET` | from step 2.3; mark it Sensitive |
   | `GOOGLE_REFRESH_TOKEN` | from step 2.4; mark it Sensitive |
   | `DRIVE_FOLDER_ID` | from step 2.5 |

   Do not add any `TEST_*` or `E2E_*` variables: they are for the dev database only.
3. Deploy. Expected:
   - The build succeeds.
   - Settings → Cron Jobs lists `/api/cron/backup` with the schedule `30 20 * * 0` (Sunday 20:30 UTC, which
     is Monday 02:00 in Rajkot). On the Hobby plan, Vercel runs it at some point within that hour.

After this, every push to `main` deploys to production. When a change adds a migration, run
`npm run db:migrate` (with the live `DATABASE_URL`) before pushing the code that needs it. A changed environment variable takes effect
only after the next deploy.

The spec notes that Vercel's Hobby plan terms exclude commercial use; which plan to use is Infinitix's choice.

## 4. First backup

Until the first backup, Settings shows "No backup yet" in red. Run it once:

- **Vercel dashboard:** Settings → Cron Jobs → **Run** next to `/api/cron/backup`. Vercel sends the secret by
  itself.
- **Terminal:**

  ```sh
  read -rs 'CRON_SECRET?CRON_SECRET: '   # zsh; in bash: read -rsp 'CRON_SECRET: ' CRON_SECRET
  curl -sS -H "Authorization: Bearer $CRON_SECRET" https://<prod-url>/api/cron/backup
  ```

Expected:
- The response is `{"ok":true,"counts":{…}}`.
- The Drive folder has `umiya-backup-<date>.json` (every table, for restoring) and `umiya-backup-<date>.xlsx`
  (one sheet with a row per order, for reading; it cannot be restored from). Only the newest 12 dates are kept.
- Settings → Backup shows "Last backup: <today>" in green.

The JSON goes up first and decides whether the backup was made. If only the Excel failed, the run still answers
`ok`. Settings stays green and says the Excel was not saved; the reason is in the `error` column of its `backup_runs` row:
`The Excel was not saved: …`.

A failed run answers `{"ok":false,"error":"…"}`, is recorded, and turns the Settings line red:

| Error | Fix |
| --- | --- |
| `unauthorized` (401) | The header does not match `CRON_SECRET` in Vercel. |
| `Google Drive is not set up: …` | A `GOOGLE_*` variable is missing. Add it and redeploy. |
| `DRIVE_FOLDER_ID is not set to a Drive folder id` | Set `DRIVE_FOLDER_ID` and redeploy. |
| `File not found: <id>` | The folder was made by hand. Make it again as in step 2.5. |
| `invalid_grant` | The refresh token was revoked, or expired because the app is still in Testing. Publish the app and repeat step 2.4. |

## 5. Smoke test

This test only reads. It logs in, checks the home search, then checks that Settings shows the next slip
number and a backup that worked within the last week.

With an `https://` URL, Playwright runs only this test, skips the dev login setup, and saves no session or
trace. Log in with the owner's account; values set in the shell override `.env.test.local`:

```sh
read -rs 'E2E_PASSWORD?Owner password: '; export E2E_PASSWORD   # bash: read -rsp 'Owner password: ' E2E_PASSWORD; export E2E_PASSWORD
E2E_BASE_URL=https://<prod-url> E2E_EMAIL=<owner email> npm run test:e2e -- smoke-prod
```

Expected: `1 passed`. You can run it again after any deploy.

## 6. Phone check

Do this by hand on the prod URL, with one Android phone (Chrome) and one iPhone (Safari):

1. Add the app to the home screen:
   - Chrome: ⋮ → Add to home screen → Install.
   - Safari: Share → Add to Home Screen.

   The icon should be the red "U", named "Umiya".
2. Open it from the home screen. It should open full screen, with no browser bar.
3. Log in and search for a customer by the last 4 digits of their mobile.
4. Add a customer, book an order for them, and add a payment.

The test order uses up a real slip number. Cancel it afterwards (gaps in slip numbers are fine), and give the
test customer a name that is clearly a test.

Before the shop starts using the app, check in Settings that:
- the shop's details are right;
- the next slip number matches the paper slip book;
- Print and Share are on if the shop wants them (both start off).

**Results:** not done yet. Fill in ✓ or what went wrong.

| Check | Android, Chrome | iPhone, Safari |
| --- | --- | --- |
| Red "U" icon, named "Umiya" | | |
| Opens with no browser bar | | |
| Search by 4 digits | | |
| Add a customer | | |
| Book an order | | |
| Add a payment | | |

Checked on (date, phone models, OS versions):

## Checked locally before the first deploy (5 Dec 2026)

- `npm run build` passes. `/api/cron/backup` builds as a dynamic route; the data pages are partly prerendered.
- All 18 e2e tests pass against the production build (`next start`).
- `/manifest.webmanifest` serves:
  - the short name "Umiya";
  - `display: standalone`;
  - the theme colour `#C62828`;
  - the 192 px, 512 px and maskable 512 px icons.

  The pages also carry the 180 px Apple icon and the Apple web-app title "Umiya".
- The cron route answers 401 without the secret. With the secret and no Google settings, it exports every
  table, stops at the upload with "Google Drive is not set up", and records the failed run.
- The smoke test, run through a local HTTPS proxy, fails when the last backup failed and passes after a good
  one.

## Later

- On the Free plan, Neon suspends the database after 5 minutes without use and wakes it on the next request,
  which adds about a second to that first page. No data is lost.
