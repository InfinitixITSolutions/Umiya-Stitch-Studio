# Umiya Stitch Studio

Order and measurement app for Umiya Stitch Studio (tailor shop, Rajkot).

Mobile-first web app, added to the phone's home screen. Data in Neon (Postgres); the owner logs in with an email and password kept in the same database.

Status: built, not yet deployed. Design: [spec](docs/superpowers/specs/2026-12-03-umiya-order-measurement-design.md) and [plan](docs/superpowers/plans/2026-12-03-umiya-order-measurement.md). Going live: [docs/DEPLOY.md](docs/DEPLOY.md).

## Run it locally

```sh
npm install
cp .env.example .env.local        # fill in DATABASE_URL (Neon) and AUTH_SECRET (openssl rand -hex 32)
npm run db:migrate                # creates the tables
OWNER_EMAIL=you@example.com OWNER_PASSWORD='a long password' npm run db:owner
npm run dev                       # http://localhost:3000
```

Tests: `npm test` (unit), `npm run test:db` (needs a Neon branch in `.env.test.local`), `npm run test:e2e`.
