# GymTrack: interface, function and speed round

You are working in the GymTrack folder: React 18, Vite 6, TypeScript, Supabase, a PWA on GitHub Pages built into `docs/`. The same round was just finished in its sister app FinTrack. Bring over what fits. Everything you need is in this prompt, so leave the FinTrack folder alone apart from reading this file.

## Before you change anything

1. Read `PROJECT_CONTEXT.md` and the current code. File names below were true on 2026-12-23. **Check each one first**, skip what is already done, and adapt to what you find.
2. Make a backup copy of `src` outside the project.
3. Measure the built app first: Chrome, 390 px wide, processor 4x slower, 1.6 Mbps with 300 ms delay, median of 5. Note the time to the sign-in form, to the first profile screen on a new phone and on a return visit, KB until then, and each tab switch. Measure the same way at the end.
4. Use a local stand-in or test data. Never test against the live Supabase project.

## Rules

- Keep every existing feature, theme, custom background, the Telugu phrases, and the confetti and rose petals for attendance.
- Do not open, change or reveal `.env.local`. No secrets, email address or phone number in code, notes or the built site.
- Do not deploy, commit or push. No GitHub Actions workflow. I build with `npm run build:pages` and push myself.
- Database changes only as a new file in `supabase/migrations`, additive and safe to run twice. I run it by hand. Never edit old migrations, weaken row-level security, or delete data.
- A PIN-locked profile must never show anything before its lock is known. No speed change may weaken that.
- Text people see: short and plain. No semicolons, no long dashes, no unnecessary explanations. Screen reader labels may be fuller.
- Text on 320 px must fit, in light and dark. Respect reduced motion everywhere.
- Say only what you really tested. If something doesn't work, say so.

## 1. Speed

Do:
- Self-host Inter as one variable `woff2` (Latin, plus Latin Extended if used) with `font-display: swap`, and remove the Google Fonts links. Keep the Telugu text readable with a system font.
- Load pages on demand. Today Auth, Consistency, DayDetails, ExerciseDetails, MuscleGroup, MuscleRegion, Dashboard, PinGate and Profiles sit in the main file (351 KB raw, plus 214 KB CSS). Keep only the first screen, and fetch the others when the app is idle, so taps stay instant. Drop a separate icons chunk if it holds icons the first screen doesn't need.
- If you load the signed-in part of the app separately, read the sign-in state from a store with `useSyncExternalStore`. In FinTrack an effect that subscribed too late missed the answer on one of three visits. Test 100 return visits.
- Shrink `icon-512.png` and `icon-maskable-512.png` (217 and 226 KB). They stay PNG, because phones need that. Photos and backgrounds: WebP, sized for where they are shown, lazy below the first screen, with width and height set.
- Replace `select('*')` with the columns each screen uses. Show the first screen as soon as its own data is there, and don't wait for all 15 tables. Start independent requests together, and share one request when two parts ask for the same thing.
- Page long histories from the server and use `content-visibility: auto` with a size estimate on long lists.
- Give every request a time limit (snippet A).
- Reuse `Intl.DateTimeFormat` and `Intl.NumberFormat` objects. `toLocaleDateString` in lists builds a new one every time.
- Cut re-renders: subscribe to the part of the store a component uses, keep results stable, `memo` for rows.
- Delay search by 150 to 250 ms. Update the screen before the server answers where the change can be undone, and undo it with a message on failure.
- Add indexes only for filters and sorting the app really uses, after checking which exist. Put them in the new migration.
- Preconnect to the Supabase address at build time. Remove dependencies nothing imports. **Realtime is used here, so keep it.**

Does not apply, just list it with the reason: Redis, connection pool and load balancing (Supabase), background queue and OpenTelemetry (no server of our own), server rendering (private app on static hosting), AI streaming (no AI), Brotli and CDN (GitHub Pages decides). Real-user monitoring needs an outside account, so leave it to me.

## 2. Bottom bar

- Fixed at the bottom at all times, 64 px high, icons 24 px, a soft fade behind it (16 px above the bar) so content doesn't show through.
- As low as possible, so the screen is used for content: `--nav-gap: clamp(4px, env(safe-area-inset-bottom), 8px)` below the bar. Don't add the whole safe area under it. The iPhone home indicator lies on the bar's own lower edge, and the icons and labels move up by `min(4px, env(safe-area-inset-bottom))` to stay clear of it.
- Keep the bar's height and gap in one variable (`--nav-space`). Pages end with `--nav-space` plus 12 px. Pop-up messages and fixed form buttons use the same variable instead of the loose `5.25rem`, `6rem`, `6.25rem` and `92px`.
- Installed on an iPhone, `apple-mobile-web-app-status-bar-style` = `black-translucent` can make iOS lay the app out too short by the status bar (WebKit bug 313800). That leaves an empty strip under the bar that no element can fill. Set it to `default`. iOS reads it only when the icon is added, so I have to remove the app from the home screen and add it again once. For icons added before, and only if the document itself does not scroll, give `html` and `body` `height: min(100vh, calc(100% + env(safe-area-inset-top)))` inside `@supports (-webkit-touch-callout: none)` and `@media (display-mode: standalone)`. This can not be tested on a computer, so say so.
- It shrinks to 82% while scrolling down (after 24 px) and grows back when scrolling up (after 12 px), at the top, at the end of the page, on a new page, and as soon as it is touched (snippet B). No shrinking with reduced motion.
- Keep the draggable pill. Place it by its left and right edges, so it stretches as it glides.
- The most solid way to keep it fixed on phones: the document doesn't scroll, an inner element does. These places read `window.scrollY` or react to window scrolling, so they must move with it: PullToRefresh, useHashRoute, ProfileDashboard, BottomNav, useLiquidInteractions. If that is too risky, keep window scrolling and say so.
- Going back returns to the same scroll position.

## 3. Staying signed in, updates, offline

- People stay signed in until they sign out. Only a clear refusal from the sign-in server (400, 401 or 403 with an error code in a JSON answer) may end a session. A 429, a server error, a Wi-Fi login page or a timeout counts as "no connection". Wrap `fetch` for `grant_type=refresh_token` and throw `new TypeError('Failed to fetch')` in those cases.
- `signOut()` in `authService.ts` ends every device today. Use `scope: 'local'`.
- New version: show a small pop-up "Update available" with Later and Update when the app is opened, and check every 15 minutes. Never reload during a workout entry or a save.
- Offline: a slim notice fixed at the very top. GymTrack does not store changes offline, so it must not promise that they sync. Use "You're offline. Changes can't be saved right now." and "Back online." for a few seconds after. Full offline saving is a bigger project. Leave it out and tell me what it would take.

## 4. Hints, charts, forms

- Swipe rows (`WorkoutSplitSelector.tsx`) get a small hint naming the item: "Swipe left on the split for more actions". No icon, shown only where a swipe exists and there are rows.
- Weight chart (`BodyWeightChart.tsx`): the finger can slide over it to pick a day. The marker follows the finger smoothly and settles when let go. Hint with an icon: "Slide to pick a day". Any chart that compares groups shows bars by default.
- Save button (snippet C): it shrinks to a circle with a spinner while saving, then draws a check once it is **really** saved. Spinner at least 480 ms, check 560 ms. On failure it becomes the button again. Block double taps. The attendance buttons do the same, and then play their existing confetti or petals.
- Any form or dialog that can't be saved shakes once (snippet D) and shows what is wrong next to the field. Forms: ForgotPinPanel, ProfileModal, PersonalRecordPanel, AuthPage (both), ExerciseFormVideosPage, ProfilePinGatePage. Error messages also in BodyWeightSection, SetTracker, SplitEditor, WorkoutSplitSelector, ProfileLockSettings and the background editors.
- Weight, reps, sets, age and height accept numbers only. `inputMode="decimal"` for weight and height, `"numeric"` for the rest. `type="text"`, so letters are filtered while typing, pasting and autofilling (snippet E). Keep the cursor where it was.
- Empty places: instead of plain text, a tinted icon, a few words, and a button where one helps ("No splits yet", Add). One shared component: a one-line version for cards, a centred one for sections.

## 5. Feedback

- Profile gets a card "Feedback" with one row "Rate and suggest". It opens a page with five stars (required), an optional text "What should be better?" (2000 characters), the line "Your email is sent with it.", and Send with the same animation. Then "Thanks for your feedback".
- The device creates the id once, so sending again after a lost connection can't store it twice.
- While the function doesn't exist yet, say "Feedback isn't switched on yet".
- Add the SQL (snippet F) as a new migration. It saves the feedback and then emails it. My address and the key are two Vault secrets that I add myself. Never ask for them and never write them anywhere.
- Write `notes/FEEDBACK_EMAIL.md` with my steps:
  1. Run the migration in the SQL Editor.
  2. Sign up at Resend with the address that should receive the feedback. Its test sender delivers only to that address.
  3. Create a key that can only send.
  4. Run `select vault.create_secret('YOUR_RESEND_KEY', 'resend_api_key');` and `select vault.create_secret('YOUR_EMAIL', 'feedback_email_to');`.
  5. Send a test.
- Email only. No phone notification.

## 6. Five design rules, everywhere

1. **Concentric border radius.** When you nest rounded corners, don't reuse the same radius. Outer radius minus the padding: 24 minus 16 gives 8. Pills and circles stay round.
2. **4-point spacing.** Every gap, padding and size is a multiple of 4. 13 becomes 12, 18 becomes 16. When in doubt the smaller one, so screens stay compact.
3. **3-layer depth.** A soft ambient shadow, a key shadow for direction and a tight contact shadow, light enough that scrolling stays smooth.
4. **Surface elevation.** In dark mode, lighter surfaces feel closer. Four steps: page, cards, floating bars, sheets and menus. Not more shadows.
5. **60, 30, 10.** 60% dominant, 30% secondary, 10% accent for the actions that matter. Check it in every theme.

Put the values in variables in one place first (4, 8, 12, 16, 20, 24, radii as `calc(outer - padding)`), then replace the loose numbers in `index.css` and `liquid-glass.css`. Compare screenshots before and after in light, dark and with a custom background.

## 7. Five animation rules, everywhere

1. **Never linear.** Ease out, a fast start and a soft stop. `cubic-bezier(0.25, 0.9, 0.3, 1)`.
2. **Don't drop everything at once.** Stagger lists 30 ms apart, at most 6 steps.
3. **Buttons need a press.** Scale down a little, then spring back. One listener on the document for all buttons and links, on the separate `scale` property, starting 40 ms after a touch so scrolling doesn't trigger it.
4. **Keep it short.** 200 to 300 ms.
5. **Open from where you tapped.** The menu grows out of its button. Dialogs too: remember the last tap, and set `transform-origin` to it before the first frame. Closing goes back the same way.

Exceptions: an evenly turning spinner, skeletons, confetti and petals, the shake while rearranging, and anything dragged, which follows the finger. With reduced motion, only fades.

## Snippets

Adapt names and paths.

**A. Time limit.** 20 s for reading, 30 s for saving, 90 s for files. The 204 line matters: without it signing out fails.

```ts
export function withTimeout(request: typeof fetch, limit: (url: string, method: string) => number): typeof fetch {
  return async (input, init) => {
    const isRequest = input instanceof Request;
    const stop = new AbortController();
    const outer = init?.signal ?? (isRequest ? input.signal : null);
    const forward = () => stop.abort(outer?.reason);
    if (outer?.aborted) forward();
    outer?.addEventListener('abort', forward);
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      stop.abort();
    }, limit(isRequest ? input.url : String(input), init?.method ?? (isRequest ? input.method : 'GET')));
    try {
      const response = await request(input, { ...init, signal: stop.signal });
      const body = await response.arrayBuffer();
      return new Response([204, 205, 304].includes(response.status) ? null : body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch (error) {
      if (!late) throw error;
      const lost = new TypeError('Failed to fetch');
      lost.name = 'AbortError'; // supabase-js doesn't repeat these
      throw lost;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', forward);
    }
  };
}
```

A change that timed out may still have arrived. Only repeat it if that is safe (an id from the device, or an upsert). Combine this with the existing `trackedFetch`.

**B. Bar size while scrolling**

```ts
export interface NavScroll { top: number; turn: number; compact: boolean }
const SHRINK_AFTER = 24, GROW_AFTER = 12, EDGE = 24, JUMP = 600;

export function nextNavSize(previous: NavScroll, top: number, end: number, still = false): NavScroll {
  if (still || top <= EDGE || top >= end - EDGE || Math.abs(top - previous.top) > JUMP) return { top, turn: top, compact: false };
  const down = top > previous.top;
  const turned = down ? previous.top < previous.turn : previous.top > previous.turn;
  const turn = turned ? previous.top : previous.turn;
  const compact = down && top - turn > SHRINK_AFTER ? true : !down && turn - top > GROW_AFTER ? false : previous.compact;
  return { top, turn, compact };
}
```

**C. Save button**

```tsx
export type SaveState = 'idle' | 'saving' | 'saved';
const SAYS = { idle: 'Save', saving: 'Saving…', saved: 'Saved' };

export function SaveButton({ state, form }: { state: SaveState; form: string }) {
  return (
    <span className="save-slot">
      <button type="submit" form={form} className="save-button" data-state={state} aria-label={SAYS[state]} aria-disabled={state !== 'idle'} aria-busy={state === 'saving'}>
        <span className="save-button__label" aria-hidden="true">Save</span>
        {state === 'saving' && <span className="save-button__ring" aria-hidden="true" />}
        {state === 'saved' && <Check className="save-button__check" size={24} strokeWidth={3} aria-hidden="true" />}
      </button>
    </span>
  );
}
```

```css
.save-slot { display: flex; justify-content: center; }
.save-button { position: relative; width: 100%; height: 44px; padding: 0; border-radius: 999px; transition: width 300ms cubic-bezier(0.22, 1, 0.36, 1); }
.save-button:not([data-state='idle']) { width: 44px; }
.save-button__label { transition: opacity 120ms ease-out; }
.save-button:not([data-state='idle']) .save-button__label { opacity: 0; }
.save-button__ring, .save-button__check { position: absolute; inset: 0; margin: auto; }
.save-button__ring { width: 24px; height: 24px; border: 3px solid color-mix(in srgb, currentcolor 30%, transparent); border-top-color: currentcolor; border-radius: 50%; animation: save-turn 700ms linear infinite; }
.save-button__check { animation: save-check 300ms cubic-bezier(0.32, 1.25, 0.5, 1) backwards; }
.save-button__check path { stroke-dasharray: 26; animation: save-draw 300ms ease-out 60ms backwards; }
@keyframes save-turn { to { transform: rotate(360deg); } }
@keyframes save-check { from { scale: 0.4; } }
@keyframes save-draw { from { stroke-dashoffset: 26; } }
@media (prefers-reduced-motion: reduce) {
  .save-button, .save-button__label { transition: none; }
  .save-button__check, .save-button__check path { animation: none; }
}
```

Submit handler: return if a save is running, set `saving`, `await Promise.all([save(), pause(480)])`, set `saved`, `await pause(560)`, close. On an error set `idle` and show the message through snippet D.

**D. Shake.** Wrap the message being shown: `setError(refuse('Enter a weight'))`.

```ts
export function refuse<T>(problem: T): T {
  const wrong = typeof problem === 'object' && problem !== null ? Object.values(problem).some(Boolean) : Boolean(problem);
  if (!wrong || prefersReducedMotion()) return problem;
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  // The open dialog, or the page itself. Never an element around the bottom bar: that would unfix it.
  const target = dialogs[dialogs.length - 1] ?? document.querySelector<HTMLElement>('main');
  target?.animate?.([0, -9, 8, -6, 4, -2, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 300, easing: 'ease-out' });
  return problem;
}
```

**E. Numbers only**

```ts
export function typedNumber(text: string, decimals = false): string {
  const plain = (decimals && !text.includes('.') ? text.replace(',', '.') : text).replace(decimals ? /[^\d.]/g : /\D/g, '');
  const point = plain.indexOf('.');
  return point < 0 ? plain : plain.slice(0, point + 1) + plain.slice(point + 1).replace(/\./g, '');
}
```

**F. Feedback table and email**

```sql
create table if not exists public.feedback (
  id               uuid primary key,
  user_id          uuid not null references auth.users (id) on delete cascade,
  app              text not null default 'gymtrack' check (app in ('fintrack', 'gymtrack')),
  rating           smallint not null check (rating between 1 and 5),
  message          text not null default '' check (char_length(message) <= 2000),
  created_at       timestamptz not null default now(),
  email_request_id bigint
);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net is not available: feedback is saved, but no email is sent (%).', sqlerrm;
end $$;

-- Emails one saved feedback. A problem here never stops it from being saved.
create or replace function public._email_feedback(p_id uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  f public.feedback;
  v_key text;
  v_to text;
  v_from text;
  v_request bigint;
begin
  select * into f from public.feedback where id = p_id;
  if f.id is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_key using 'resend_api_key';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_to using 'feedback_email_to';
  if coalesce(v_key, '') = '' or coalesce(v_to, '') = '' then return null; end if;
  execute 'select email from auth.users where id = $1' into v_from using f.user_id;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 10000)' into v_request
  using
    'https://api.resend.com/emails',
    jsonb_strip_nulls(jsonb_build_object(
      'from', 'GymTrack feedback <onboarding@resend.dev>',
      'to', jsonb_build_array(v_to),
      'reply_to', v_from,
      'subject', 'GymTrack feedback: ' || f.rating || ' of 5',
      'text', 'Rating: ' || f.rating || ' of 5' || e'\n\n' || coalesce(nullif(f.message, ''), '(no suggestion written)') || coalesce(e'\n\nFrom: ' || v_from, ''))),
    jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key, 'Idempotency-Key', 'feedback-' || f.id);
  update public.feedback set email_request_id = v_request where id = f.id;
  return v_request;
exception when others then
  raise warning 'Feedback % was saved, but not emailed: %', p_id, sqlerrm;
  return null;
end;
$$;

create or replace function public.submit_feedback(p_id uuid, p_rating int, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_message text := btrim(coalesce(p_message, ''));
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_id is null then raise exception 'Feedback needs an id.' using errcode = '22023'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars.' using errcode = '22023'; end if;
  if char_length(v_message) > 2000 then raise exception 'Keep it under 2000 characters.' using errcode = '22023'; end if;
  if exists (select 1 from public.feedback where id = p_id) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || v_uid, 0));
  if (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That is a lot of feedback for one day. Send more tomorrow.' using errcode = '22023';
  end if;
  insert into public.feedback (id, user_id, rating, message) values (p_id, v_uid, p_rating, v_message) on conflict (id) do nothing;
  if found then perform public._email_feedback(p_id); end if;
end;
$$;

revoke execute on function public._email_feedback(uuid), public.submit_feedback(uuid, int, text) from public, anon, authenticated;
grant execute on function public.submit_feedback(uuid, int, text) to authenticated;
```

## Order and checks

Work in this order and test after each part: speed, bottom bar, sign-in and updates, forms and charts, feedback, design rules, animation rules.

Check in a browser at 390 and 320 px, light and dark: sign in, sign out on one device only, a PIN profile that shows nothing before the PIN, an attendance day, sets, weight, a split, every form with an error, no connection and back, the update pop-up, feedback, reduced motion. Run the type check, the tests and the normal build.

Finish with a short report: done, already there, not applicable with the reason, the times before and after, and the steps only I can do.
