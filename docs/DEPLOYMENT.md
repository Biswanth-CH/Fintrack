# Deploying FinTrack to GitHub Pages

FinTrack is a static app (HTML, JS, CSS and a service worker). GitHub Pages hosts it; your own
FinTrack Supabase project holds the data. A GitHub Actions workflow
(`.github/workflows/deploy.yml`) builds and publishes the site on every push to `main`.

The app already works under a sub-path such as `https://<user>.github.io/<repo>/`:
relative asset paths (`base: './'`), hash routes (`#/transactions`, so no 404 page is needed),
the web manifest and the service worker are scoped to `./`, and sign-in / reset links are built
from the address the app is opened at.

## 1. Move the project to your laptop

1. Copy `FinTrack.zip` to your laptop and unzip it. It contains the source only: no
   `node_modules`, no `dist`, no `.env.local`, no git history.
2. In the unzipped `FinTrack` folder:
   ```
   npm ci
   npm test
   ```
3. Optional, to run it locally: copy `.env.example` to `.env.local`, fill in your FinTrack
   Supabase URL and publishable key, then `npm run dev`.

## 2. Create the GitHub repository and push

1. github.com → New repository, e.g. `fintrack`. Public or private both work with Pages on paid
   plans; on a free personal account Pages needs a **public** repository.
2. In the FinTrack folder:
   ```
   git init
   git add .
   git commit -m "FinTrack"
   git branch -M main
   git remote add origin https://github.com/<your-user>/<repo>.git
   git push -u origin main
   ```
   `.gitignore` already keeps out `node_modules`, `dist`, `.env` and `.env.local`.
   Check `git status` before the first commit: no `.env.local` should be listed.

## 3. Add the Supabase values as repository secrets

The build bakes the Supabase URL and publishable key into the JavaScript (they are meant to be
public; Row Level Security protects the data). They still go in secrets so they are not committed.

Repository → Settings → Secrets and variables → Actions → New repository secret:

| Name | Value (Supabase → Project Settings → API) |
|---|---|
| `VITE_SUPABASE_URL` | Project URL, `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The **publishable** key `sb_publishable_…` (or the legacy `anon` key) |

Never use the `service_role` or `sb_secret_…` key: the app refuses to start with one.

## 4. Turn on GitHub Pages

1. Repository → Settings → Pages → Build and deployment → Source: **GitHub Actions**.
2. Actions tab → "Deploy to GitHub Pages" → Run workflow (or push any commit to `main`).
3. When it finishes, the run shows the site address: `https://<your-user>.github.io/<repo>/`.

The workflow runs the unit tests, type-checks, builds, and publishes `dist/`. If the secrets are
missing it stops with a clear message instead of publishing a broken site.

## 5. Point Supabase Auth at the Pages address

Supabase → Authentication → URL Configuration:

- **Site URL**: `https://<your-user>.github.io/<repo>/`
- **Redirect URLs**: add `https://<your-user>.github.io/<repo>/**`
  (keep `http://localhost:5173/**` if you also run it locally).

Without this, the confirmation and password-reset emails would send people to the wrong address.

## 6. Check the live site

1. Open the Pages address, sign up, confirm the email, sign in.
2. Add an account and a transaction.
3. Install it (browser menu → Install app / Add to Home Screen).
4. Turn on airplane mode, add an expense: it appears at once and the banner says it will sync.
   Turn the network back on: the banner shows Syncing, then the change is saved once.

## Updating later

Push to `main`. Open copies of the app show "A new version of FinTrack is available"; tapping
Update switches after any saves in progress have finished. Changes waiting in the offline queue are
kept across updates.

## Custom domain (optional)

Settings → Pages → Custom domain. Then use that domain in step 5 instead of the github.io address.
