# SDD ledger — plan: docs/superpowers/plans/2026-12-03-umiya-order-measurement.md
Spec: docs/superpowers/specs/2026-12-03-umiya-order-measurement-design.md
Setup: Ruling: work on branch feature/v1 in the repo (no separate worktree) — new repo, nothing else in flight; user chose native execution — cost if wrong: none, branch can be moved.

## Pre-flight
| Producer → Consumer | Interface | Finding |
|---|---|---|
| T1 → T8 | parseMeasure/formatMeasure/applyChip → MeasureInput | consistent |
| T2 → T8,T9 | rupeesToPaise/formatRupees/balanceLabel, classifyQuery, normalizeMobile | consistent |
| T3 → T4,T5,T13,T15 | tables, client_ref, payment_audit, backup_runs | consistent |
| T4 → T10,T11 | values JSON {v,loose}/{t}/{c} → GarmentMeasureForm, create_order values | consistent |
| T5 → T11,T12,T13 | create_order p_items snake_case vs OrderItemInput camelCase | mapping lives in src/server/orders.ts; no conflict |
| T6 → T9 | search_customers(p_kind,p_value) ← classifyQuery output | consistent |
| T7 → T9 | temp home placeholder "Search mobile, name or slip no." vs SearchBox | Ruling: SearchBox uses the exact same placeholder so the T7 e2e keeps passing — cost if wrong: one e2e edit |
| T7 → T15 | exportAll(db: SupabaseClient) vs export db test "runs as postgres via TEST_DATABASE_URL" | Ruling: export test builds an admin supabase-js client from .env.test.local (URL + service role key), not pg — exportAll's signature wins — cost if wrong: test-only |
Task 1: Ruling: scaffold folder named tmp-app, not .tmp-app — npm rejects names starting with "." — cost if wrong: none.
Task 1: Ruling: @types/node ^24 (was ^20) — vitest 5 peer needs >=22 and the project targets Node 24 — cost if wrong: none.
Task 1: Ruling: Vitest split into projects unit (node, tests/unit), components (jsdom, tests/components), db; `npm test` = `--project unit --project components`; pool threads; config renamed vitest.config.mts — jsdom startup takes ~43s here and the forks pool timed out — cost if wrong: plan commands that say `--project unit` for component tests must use `--project components`.
Task 1: Ruling: tsconfig "types": ["node","vitest/globals"] — next build type-checks test files using globals — cost if wrong: none.
Task 1: Ruling: shadcn initialised with `-t next -b radix` (new CLI asks for a base) — plan says Radix primitives — cost if wrong: none.
Task 1: complete (commits 1e91755..19d9f31, tests: npm test →    Duration  376ms (worker 45%, transform 28%, import 15%, tests 11%))
Task 2: complete (commits 19d9f31..75694e4, tests: npm test →    Duration  1.79s (import 95%, transform 2%, worker 2%, tests 1%))
Task 8: Ruling: done before Tasks 3-7 — it needs no database and Task 3 is blocked on dev Supabase credentials that only the user can create — cost if wrong: none, no interface overlap.
Task 8: Ruling: icons drawn in code with next/og ImageResponse (src/app/icon.tsx, apple-icon.tsx, icons/[size]/route.tsx → /icons/192, /icons/512) instead of committed icon.png/apple-icon.png — no image tool in the repo; same red "U" design — cost if wrong: swap in PNGs later.
Task 8: Ruling: (app)/page.tsx placeholder search input created now (plan had it in Task 7) — the scaffold's root page had to move under the (app) layout — cost if wrong: none; Task 9 replaces it.
Task 8: Ruling: no dynamicParams on icons route — next.config has cacheComponents: true, which rejects it; unknown sizes return 404 instead — cost if wrong: none.
Task 8: complete (commits 75694e4..ce912eb, tests: npm test →    Duration  2.72s (import 49%, environment 25%, tests 17%, setup 6%, transform 1%, worker 1%))
Task 8 follow-up: fix focus ring slate-700 (red only for errors), commit 57cf5aa, npm test 62/62
## Non-database pass (user: "skip database one", do 5 items, commit each)
Item 1 (Task 11 part): Ruling: draft helpers take an optional Storage argument (default window.localStorage) — unit project runs in Node with no localStorage — cost if wrong: none.
Item 1: complete (commit fd36b29, npm test 70/70)
Item 2 (Task 10 part): complete (commit 506395b, npm test 75/75). Ruling: GarmentMeasureForm has two modes — onSubmit (own Save button) and onChange(values, valid) for the order form — plan only named onSubmit; the order form's measurements step needs live values — cost if wrong: none.
Item 3 (Task 9 part): complete (commit 506395b, npm test 80/80). Ruling: SearchRow type hand-written in src/lib/search.ts until db:types exists — replace with generated type in Task 6 — cost if wrong: a type mismatch caught by tsc. Ruling: home page now renders SearchBox (shows 'Couldn't search' until /api/search exists) — cost if wrong: none.
Item 3 (Task 9 part): complete (commit 7c893a7, npm test 80/80, tsc clean). Ruling: SearchRow type hand-written in src/lib/search.ts until db:types exists — replace with generated type in Task 6 — cost if wrong: a type mismatch caught by tsc. Ruling: home page now renders SearchBox (shows 'Couldn't search' until /api/search exists) — cost if wrong: none.
Lint fixes: commit 9b7aed7 (money-input ref-in-render, search-box setState-in-effect). Ruling: lint (eslint) added as a gate alongside tests — the build doesn't run it; 4 errors existed in already-committed items 3/Task 8 — cost if wrong: none.
Item 4 (Task 11 part): complete (commit 69239be, 93/93, tsc + eslint clean).
Item 4: Ruling: draft restored by lazy useState init, not an effect; the order page must render OrderForm client-only (next/dynamic ssr:false) — lint forbids setState in effect and SSR can't read localStorage — cost if wrong: hydration warning if a page SSRs the form.
Item 4: Ruling: default delivery = booking + 7 days (chip preselected) — fewer taps; plan didn't fix a default — cost if wrong: one line.
Item 4: Ruling: adding the same garment for the same person bumps qty instead of a second row — matches "Pair = quantity" — cost if wrong: small.
Item 4: Ruling: edit mode keeps no draft (draft key is per account, would collide with a new order) — cost if wrong: an edit lost on a failed save must be retyped; the form still keeps data on screen.
Item 4: Ruling: BottomNav hidden on /orders/new and /orders/<id>/edit — its raised + button would overlap the form's own bottom bar — cost if wrong: none.
Item 5 (Tasks 13/14/15 parts): complete (commit e8f7e45, 107/107, tsc + eslint clean).
Item 5: Ruling: shareSlip returns 'cancelled' when the owner closes the share sheet (AbortError) and injects download() — plan had only shared/downloaded; a closed sheet must not fall back to a download — cost if wrong: none.
Item 5: Ruling: backup flow lives in src/server/backup/handler.ts (handleBackupRequest with injected deps); route.ts wiring to Supabase admin + googleapis waits for Task 15 proper — those need credentials — cost if wrong: none.
Item 5: Ruling: cron secret compared with timingSafeEqual and refused when CRON_SECRET is unset/empty — "Bearer undefined" must never pass — cost if wrong: none.
Screenshots: Ruling confirmed in the browser — prerendering OrderForm errors on crypto.randomUUID() (cacheComponents); the real /orders/new page MUST load it via next/dynamic ssr:false (Task 11).
Screenshots: fixed item-card horizontal overflow (min-w-0), commit d5d0fb7. Ruling: no jsdom test possible for layout — Task 11 e2e must assert document scrollWidth <= clientWidth at 412px — cost if wrong: a layout regression slips until e2e exists.
## Settings screens (Task 13 UI, fake data)
Settings 1: rules complete (commit 16e5ea4, 19 tests). Ruling: field type is fixed once a field is saved; to change it, archive and add a new field — saved values are shaped by type ({v}/{t}/{c}); changing type would orphan them — cost if wrong: owner takes one extra step. Ruling: name/label uniqueness counts archived items — restoring must not create duplicates — cost if wrong: none.
Settings 2: garment list complete (commit b8ab726, suite 134/134). Ruling: reorder with up/down arrow buttons, not drag — drag on a phone list fights page scroll; 44px arrows are reliable — cost if wrong: more taps for long moves.
Settings 3: garment editor complete (commit d8083d2), removed-option fix 466725c, suite 144/144. Ruling: editing a field never changes its type (UI shows the lock and the archive-and-add route) — cost if wrong: one extra step. Ruling: a saved choice value no longer in the options shows as '<value> (old)', selected — removing an option must not hide or silently keep data — cost if wrong: none.
Settings: screenshots taken headless (user asked not to open a browser) — 5 shots, no sideways scroll, no console errors. Preview pages src/app/(app)/preview/{settings,garment} left untracked for the user to check. 4 settings commits not pushed (push not requested this round).
