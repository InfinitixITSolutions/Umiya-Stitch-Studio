# Handoff — Umiya Stitch Studio v1 (3 Dec 2026)

**State:** all non-database parts are built and tested on `feature/v1`; nothing saves for real yet,
because the Supabase database (Tasks 3–7) waits for credentials.

## Read first
- Design: `docs/superpowers/specs/2026-12-03-umiya-order-measurement-design.md`
- Plan: `docs/superpowers/plans/2026-12-03-umiya-order-measurement.md`
- Decisions: `docs/session/progress-ledger.md` (every `Ruling:` line)
- `AGENTS.md`: Next.js 16 differs from older docs; read `node_modules/next/dist/docs`

## Built (tests: `npm test` → 144 passing; `tsc --noEmit` and `eslint src tests` clean)
| Part | Where |
|---|---|
| App shell, PWA icon/manifest, bottom nav | `src/app`, `src/components/bottom-nav.tsx` |
| Measurement input (¼ ½ ¾ + chips, 39½+) and money input | `src/components/measure-input.tsx`, `money-input.tsx` |
| Dynamic measurement form (Number / Text / Choice) | `src/components/garment-measure-form.tsx` |
| Live customer search | `src/components/search-box.tsx` |
| 3-step order form, draft autosave | `src/components/order-form/` |
| Settings: garments list + garment page (fields, option chips) | `src/components/settings/` |
| Backup status, share slip, backup pruning + cron handler | `src/lib/`, `src/server/backup/` |

## Next
1. **Database (Tasks 3–7):** needs `.env.test.local` with `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `TEST_DATABASE_URL` (dev project). The developer writes
   these into the file themselves; never paste keys in chat or commit them.
2. Wire the real pages to the database: `/orders/new` must load `OrderForm` with
   `next/dynamic` and `ssr: false`; Settings pages replace the previews.
3. Later: e2e login user, Google OAuth for Drive backup.

## Gotchas
- `src/app/(app)/preview/` = sample-data pages for looking at screens; delete once real pages exist.
- Small open UI points: "Extra charge" looks selected with no adjustment; the "saved" toast
  overlaps the red header.
- On the original PC, C: was full: commands ran with
  `TEMP/TMP=D:\Temp\umiya-tmp` and `./node_modules/.bin/<tool>` directly.
