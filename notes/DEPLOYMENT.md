# Deploying FinTrack to GitHub Pages

Same as GymTrack: build on your laptop into the `docs` folder, commit it, and GitHub Pages serves
`main` / `docs`. No GitHub secrets and no Actions workflow.

The app works under a sub-path such as `https://<user>.github.io/Fintrack/`: relative asset paths
(`base: './'`), hash routes (`#/transactions`, so no 404 page is needed), and the manifest and
service worker are scoped to `./`. `public/.nojekyll` is copied into `docs` so Pages serves the
files as they are.

## One-time setup

1. `.env.local` in the project folder holds `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (copy `.env.example`). The publishable key is meant to be public
   (Row Level Security protects the data); never use the `service_role` / `sb_secret_…` key.
   `.env.local` is git-ignored and is never committed.
2. GitHub → repository → Settings → Pages → Build and deployment → Source: **Deploy from a
   branch**, Branch: **main**, Folder: **/docs**.
3. Supabase → Authentication → URL Configuration: Site URL `https://<user>.github.io/Fintrack/`,
   and add `https://<user>.github.io/Fintrack/**` to Redirect URLs.

## Every deploy

```
npm test
npm run build:pages
git add -A
git commit -m "Build"
git push
```

`build:pages` type-checks and writes the site into `docs` (replacing what was there). Pages
updates a minute or two after the push. Open copies of the app then show "A new version of
FinTrack is available".

Project notes live in `notes/`, not `docs/`, because every build empties `docs`.
