# FinTrack

Offline-first personal finance tracker: accounts and currencies, income/expense ledger, budgets, savings goals, credit cards, recurring transactions and analytics. Built on the patterns of GymTrack (React + TypeScript + Vite + Supabase), as a separate app with its own Supabase project.

## Status
All phases (0–9) are built. **Phases 8–9 (offline sync, custom accent colour, polish)**: see [docs/PHASES_8_9.md](docs/PHASES_8_9.md). **Deploying to GitHub Pages**: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

**Phases 4–7 (budgets and goals, credit cards, analytics and the Home dashboard, recurring transactions and notifications)**: see [docs/PHASES_4_7.md](docs/PHASES_4_7.md).

**Phases 1–3 (profile, accounts, transactions)**: see [docs/PHASES_1_3.md](docs/PHASES_1_3.md).

**Phase 0 (foundation)** — app shell, auth, routing, theme, PWA, money utilities, first SQL migration. See [docs/PHASE0_AUDIT.md](docs/PHASE0_AUDIT.md) for the GymTrack audit, reuse decisions, database design and phase plan.

## Run
```
npm ci
npm run dev        # http://localhost:5173
npm test           # unit + architecture tests
npm run build      # typecheck + production build (dist/, with service worker)
```
Supabase setup: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md). Without `.env.local` the app shows a setup screen.

## Rules
- All Supabase access lives in `src/services/cloud` (a test enforces it).
- Money is integer minor units (`src/utils/money.ts`); never floats.
- No `any`; strict TypeScript.
- Never commit `.env.local` or any secret/service-role key.
