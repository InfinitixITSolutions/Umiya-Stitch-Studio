# Handoff: put the bigger thermal print live

Written 2026-12-29, to continue on the computer that has `.env.local`. This repository is public: never write the
connection string, a password or a customer's details in this file, a commit or a pull request.

## Start here

In the project folder on that computer (PowerShell):

```powershell
git status                      # should be clean; if not, commit or stash that work first
git fetch origin
git switch thermal-print        # the new migration is only on this branch until the merge
git pull
npm install
claude
```

Then paste this to Claude:

> Read docs/HANDOFF.md and continue from "What is left". Do the live database step with me, then ask me before you merge.

## Where things stand

| Thing | State |
| --- | --- |
| Branch | `thermal-print`, pushed |
| Pull request | https://github.com/InfinitixITSolutions/Umiya-Stitch-Studio/pull/12, open as a **draft**, no conflicts, preview build passed |
| Live database | **Not updated yet.** This is the next step. |
| Live app | Still the old version. Nothing has changed for the shop. |
| Real thermal printer | **Not tested.** No thermal printer was available. |

**Rule from the developer: do not merge until they confirm that the live database step is done.**

## What is left

### 1. Update the live database

Run it from the `thermal-print` branch.

1. Check that `.env.local` points at the live database and not at a test branch. This prints only the host:

   ```powershell
   node --env-file=.env.local -e "console.log(new URL(process.env.DATABASE_URL).host)"
   ```

   Compare it with Neon Console → the project's main branch → Connect. If it is another branch, stop and use the live
   string for this one command instead, in this window only:

   ```powershell
   $env:DATABASE_URL = "<live connection string from Neon>"
   node scripts/migrate.mjs
   Remove-Item Env:DATABASE_URL
   ```

2. If the host is the live one:

   ```powershell
   npm run db:migrate
   ```

   Expected:

   ```
   applied 20261229000013_slip_paper.sql
   database is up to date
   ```

   - Only `database is up to date`: it was already applied, or the branch is wrong. Check `git branch --show-current`.
   - Other `applied` lines as well: this database was behind, so it may not be the live one. Check the host again before going on.
   - An error: that file was rolled back and nothing from it was kept. Do not merge.

3. Check it (reads only):

   ```powershell
   node --env-file=.env.local -e "const pg=require('pg');(async()=>{const c=new pg.Client({connectionString:process.env.DATABASE_URL});await c.connect();console.log((await c.query('select slip_paper, slip_text_size, print_enabled from public.shop_settings')).rows);await c.end()})()"
   ```

   Expected: `slip_paper: 'a5'` and `slip_text_size: 'large'`. If the live string was set by hand in step 1, run this
   check in the same way, before removing the variable and without `--env-file`.

It is safe while the shop is working: it adds two settings that the live app ignores. The other order is not safe. If the
code goes live first, the order, slip and Settings pages fail with `column "slip_paper" does not exist`.

### 2. Merge, after the developer says the database step is done

Take this file out first, so it does not stay in `main`:

```powershell
git rm docs/HANDOFF.md
git commit -m "Remove the handoff note"
git push
gh pr ready 12
gh pr checks 12 --watch
gh pr merge 12 --merge
```

A push to `main` deploys to production. Without `gh`, use "Ready for review" and then "Merge pull request" on the pull request page.

### 3. Check the live site

1. Vercel → Deployments: the newest production deployment is Ready.
2. Log in on the live site and open Settings. "Slip print & share" shows **Paper**, with A5 picked.
3. Open an order and its slip. It looks as before.
4. Optional: the read-only smoke test in `docs/DEPLOY.md`, section 5.

If something is wrong, use Vercel → Deployments → the previous one → Instant Rollback. The two new columns can stay; the old
version ignores them.

### 4. With the shop

1. Settings → Slip print & share → Paper **80 mm**, Text size **Large**.
2. Open an order → Print slip → Measurements → Print.
3. In the phone's print screen, pick the printer's **80 mm** paper.
4. Print one slip and look at it.

| What comes out | What to do |
| --- | --- |
| Large and clear | Done |
| Still small | The phone's print screen has A4 or A5 picked. Pick 80 mm there. |
| Good, but should be larger | Text size → Extra large |
| Cut off at the side, or too small everywhere | The roll may be 58 mm. Measure it, and pick 58 mm in Settings. |
| A long blank tail | The printer's app is using a fixed paper length. Look for a "roll" or "continuous" paper in it. |

How large `40.25+` prints on the 80 mm roll at Large, by the paper picked in the print screen (measured from PDFs made on a
computer, not from the printer): 80 mm 22 pt, 72 mm about 20 pt, 58 mm 16 pt, A5 about 11 pt, A4 about 7.5 pt.

## Background

**The request:** the shop said the measurement print on their thermal printer is too small, and asked for it to be larger or
adjustable, on the same printer. They think the roll is 3 inch (80 mm), but were not sure.

**The cause, most likely:** the slip's page was fixed at A5 (148 mm). A roll prints about 72 mm, so everything was shrunk to
about half. This comes from the code and was not measured on their printer.

**What was agreed:** 80 mm and 58 mm papers, three text sizes with Large as the default, the bill included, saved in the shop
settings so it holds for every phone. A5 stays the default paper and prints as before.

**Where it is:**

| File | What it does |
| --- | --- |
| `db/migrations/20261229000013_slip_paper.sql` | The two new settings |
| `src/lib/slip-paper.ts` | Paper widths, text sizes, and the print page's size |
| `src/app/(app)/orders/[orderId]/slip/roll-slip.tsx` | The bill and the measurement sheet on a roll |
| `src/app/(app)/orders/[orderId]/slip/slip-content.ts` | What a slip says, used by the A5 and the roll layouts |
| `src/app/(app)/settings/slip-paper-picker.tsx` | The Paper and Text size choices |

Design: `docs/superpowers/specs/2026-12-29-thermal-print-design.md`. Plan: `docs/superpowers/plans/2026-12-29-thermal-print.md`.

**Tested:** 367 unit and 71 database tests; 37 browser tests passed and 2 were skipped; type check, lint and build clean; the
A5 slip identical to `main` for 9 kinds of order; every paper and text size printed to PDF on one page with no number split; a
12-piece family order with Gujarati names; the migration rehearsed on a database at the previous version. All of it ran on a
temporary local database, not on Neon.

**Known and left as is:**
- A very short slip feeds a little blank paper, because the page is kept longer than it is wide so a printer does not turn it sideways.
- On 58 mm at Normal, a long one-word label such as "Circumference" can break across two lines.
- On a screen narrower than about 336 px, the page can come out slightly too long.
- With a roll picked, Share sends the narrow roll slip, on WhatsApp too.
