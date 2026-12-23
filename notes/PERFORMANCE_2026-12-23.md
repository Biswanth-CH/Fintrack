# Speed and feedback round, 2026-12-23

Measured on the built app in Chrome with a 4x slower processor and a slow network (1.6 Mbps, 300 ms), against a local stand-in for Supabase with about 1,600 transactions. Median of 5.

| | Before | After |
|---|---|---|
| First visit: sign-in form | 2.28 s | 1.74 s |
| Downloaded until then | 271 KB | 163 KB |
| New phone, signed in: balance | 4.29 s | 3.85 s |
| Main thread blocked meanwhile | 365 ms | 153 ms |
| Return visit: balance | 0.84 s | 0.65 s |
| Open Reports | 350 ms | 131 ms |
| Back to Home | 99 ms | 46 ms |
| Open Transactions | 172 ms | 84 ms |
| Open Profile | 191 ms | 101 ms |

## Done now
Unused package removed, live-update code left out of the build, time limit on every request (20 s reading, 30 s saving, 90 s pictures), sign-in page loaded apart from the app, fewer re-renders and measurements, date and number formatters reused, early connection to the server, chart code fetched after the data.

## Already there
Pages split per screen, small WebP pictures, own font (one file per script), browser caching and offline files, compression and CDN from GitHub Pages, updates on screen before the server answers, delayed search, lists in pages of 20, off-screen rows skipped, only needed columns, parallel requests, no repeated or N+1 queries, database indexes, no third-party scripts.

## Not for this app
- Redis, connection pool, load balancing: Supabase handles the database side, and there are no app servers.
- Background queue: no slow work on a server. Changes made offline already queue on the phone.
- OpenTelemetry: no backend of our own to trace. Supabase, Query Performance, shows slow queries.
- Server rendering: a private app on static hosting. The shell is built ahead and cached.
- Streaming AI answers: there is no AI.
- Brotli: GitHub Pages decides, and sends gzip.
- Server near the database: the app talks to Supabase directly. The region is chosen when the project is created.
- Real-user monitoring needs an outside account, so it was left open.

## Also in this round
Swipe hints name the item, income is always green, bars by default, smooth bar slider, the save button with confetti or petals, a shake on form errors, amount fields with numbers only, designed empty states, the offline notice, Feedback (`FEEDBACK_EMAIL.md`), and the design and animation rules (`DESIGN_RULES.md`).

Two mistakes made and fixed on the way: a loading step that sometimes missed the sign-in answer, and a time limit that broke empty answers (204), which made logging out fail.
