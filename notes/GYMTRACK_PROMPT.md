# GymTrack: touch fixes, Videos and a theme for every card

You are working in the GymTrack folder: React 18, Vite 6, TypeScript, Supabase, a PWA on GitHub Pages built into `docs/`. Its sister app FinTrack just had two days of interface work. Bring that here, and add the Videos feature. Everything you need is in this prompt, so leave the FinTrack folder alone apart from reading this file.

**Part A** is new. **Part B** is the earlier round. This prompt replaces the older ones and is safe to run whatever was already done.

## Before you change anything

1. Read `PROJECT_CONTEXT.md` and the current code. File names below come from a copy of 23 December 2026, so your code may be newer. Look things up by what they do when a name doesn't match.
2. **Compare first.** Mark every point: already there and works (leave it alone), there but half done (fix it), missing (add it), doesn't apply (say why). Open the app and look, don't judge from the code alone. Never build a second version of something that exists. Then do the work without asking me about each point.
3. Make a backup copy of `src` outside the project.
4. Use a local stand-in or test data. Never test against the live Supabase project.

## Rules

- Keep every existing feature, theme, custom background, the Telugu phrases, and the confetti and rose petals.
- Do not open, change or reveal `.env.local`. No secrets, email address or phone number in code, notes or the built site.
- Do not deploy, commit or push. No GitHub Actions workflow. I build with `npm run build:pages` and push myself.
- Database changes only as a new file in `supabase/migrations`, additive and safe to run twice. I run it by hand. Never edit old migrations, weaken row-level security, or delete data.
- A PIN-locked profile must never show anything before its lock is known.
- Text people see: short and plain. No semicolons, no long dashes, no unnecessary explanations. Screen reader labels may be fuller.
- Everything fits from 320 to 430 px wide, in light and dark, and with a custom background. Respect reduced motion everywhere.
- **Keep testing short.** Test only what you changed, on one phone size (390 px) in dark, with a quick look at 320 px and at light. Plus the type check, the existing tests and the build. Say in one line what you did not test.

# Part A: new

## A1. Touch and motion fixes

**Rows that stay lit.** GymTrack has 27 `:hover` rules in `index.css` and `liquid-glass.css`. On a phone a hover stays after a swipe or a resting finger, so a row looks chosen when it isn't. The app is only used on phones, so:

- Remove every `:hover` rule: cards, rows, buttons, menus, filter options, back button, all of them. If one hides something useful, such as a different colour for danger, move that to the normal state.
- Rows of lists and tables light up only while they are really pressed: a rounded area (12 px) in the theme colour at 24%, in within 90 ms and out in 280 ms. It goes away as soon as the finger moves 8 px, the list scrolls or the touch is cancelled. Use snippet K1. Rows that light up don't also shrink.

**Swipe back on iPhone.** This is already fixed here (`PageLayer`, `still`, `arrival`). Leave it as it is, and check it still works after the changes below.

**Skipped update.** "Later", or a tap beside the pop-up, hides "Update available" until the next start. Keep a second value `updateWaiting` in `lib/pwa.ts` that stays true until the update is applied. `dismissUpdate` doesn't touch it. While it is true, Profile shows a row "App update" with "Update" at the right, in the card "This device". It uses `applyUpdate`, says "Updating…", and says "Still saving. Try again." when a save is running. The row is gone when there is no update.

**Swipe actions** (`ui/SwipeRow.tsx`), wherever rows can be swiped:

- Icons only, 18 px, with the name for screen readers. A word below the icon only where the icon isn't clear by itself.
- Softer colours that are the same in every theme: edit `#4a74ad`, neutral `#5a6577`, delete `#b5505a`, done `#3f7d5d`, white icons.
- The buttons fill the full height of the row, without their own boxes. Only the outer right corners are round, like the card. Pulled too far, there is never a gap or a square edge between the row and the buttons.
- Calmer movement: it settles in about 480 ms, `cubic-bezier(0.22, 1, 0.36, 1)`. Under the finger it follows directly.
- Lines between rows fade out at both ends: `linear-gradient(90deg, transparent, <border> 30% 70%, transparent)`.

## A2. Calm surfaces, everywhere

- **One colour, not two.** The page is nearly black (or a very light grey) with one soft glow of the theme colour from the top right corner. Cards are a plain surface with only a touch of the theme colour. Page and cards must differ clearly, and the screen must never look like one block of colour. Custom backgrounds stay as they are.
- **Softer card borders.** At most 9% white in dark and 9% dark blue in light, brighter only along the top edge. A card that is drawn as a thing (A3) has no border.
- **Spacing first.** 16 px inside cards, 12 px between cards, 4-point steps. A card may be taller if that keeps it calm. Labels and values of two cards side by side sit at the same height. Measure that.
- **Charts and tables** look like tinted glass: bars and pie slices see-through with a slightly brighter edge at 15%, thin quiet lines. Table rows take turns between two faint shades, with round ends and no lines. The pressed row uses the same light as in A1.
- **Hide what isn't needed at first.** Options of a chart sit behind one filter button at the top right of its card. A longer explanation sits behind a small info button beside the label, with room at both ends of its text, and closes by itself after 2 seconds or when you tap elsewhere.
- **Forms:** a small `*` in the label's own colour for required fields, "optional" in small grey text for the others. An error is plain red text right below its field, without a coloured box.
- **Dropdowns in settings rows** are plain text with a small arrow, not a pill.
- **Profile picture:** a tap opens it large, with Update and Remove.
- **Bottom bar:** the pill behind the chosen tab covers its icon and its whole label, also for long names.

## A3. A theme for every card and its page

In FinTrack the balance card is a wallet, budgets are a clipboard with red pins, savings are a piggy bank, recurring payments are a wall calendar and a transaction is a paper bill. Do the same here with things from a gym.

How to draw them, so they look real and not fake:

- Only light and shadow make it a thing: one light edge on top, one soft shadow below, one or two small details. No photos, no loud textures, nothing that looks like clip art. When in doubt, less.
- Draw with CSS and small inline SVG in one element behind the content: `<span class="card-art" aria-hidden="true">`, `position: absolute; inset: 0; z-index: -1; pointer-events: none`, with `isolation: isolate` on the card. See snippet K3.
- Colours come from the theme colour, mixed into the surface. Metal is grey in every theme. Text stays easy to read, at least 4.5 to 1.
- The same card looks the same when it is empty. An empty card only shows a short line of text, no extra icon.
- **The page a card opens keeps its theme**, with the same drawing at the top, but calmer.
- With a custom background or photo on a card, the picture wins and the drawing is left out.
- No blur in long lists, no endless animation.

| Card or page | Theme |
|---|---|
| **Attendance** (Track) | A gym attendance sheet: a wall planner held by two metal rings, the days as punched or stamped boxes. Done is a green stamp, missed a red one, as today. |
| **This week, weekly report** | A trainer's clipboard: metal clip at the top, a paper sheet, the line graph drawn on it, two sheets showing below. |
| **Consistency** (score, streak, best) | A weight plate seen from the front: the ring is the plate, the percentage in its hub. The filled part of the ring is the progress. The streak has a small flame. |
| **Weight data, weight chart** | A bathroom scale: a flat body with round corners, a small round dial window at the top with tick marks and a needle, the latest weight as the number in the window. The needle turns to the new weight after saving, once, in 300 ms. The history page has the same window at the top. |
| **Profiles** | Membership cards: photo at the left, the name in capitals, a small punched hole for the strap, a fine stripe in the profile's own theme colour. |
| **Plan and its days** | A training notebook: a spiral or a stitched spine at the left edge, the day as a tab at the side. A rest day is a page with a small moon. |
| **Leaderboard** | A podium: three steps for the first three with gold, silver and bronze medals, the others as rows of a scoreboard below. Colours of the medals stay the same in every theme. |
| **Exercises, exercise details** | A barbell or a cable stack at the edge of the card. Machines get the weight stack with its pin, alternatives get a dumbbell. |
| **Sets and reps** | The pin of a weight stack: each finished set is a plate pushed in. |
| **Personal record** | A medal on a short ribbon. |
| **Rest timer, stopwatch** | A stopwatch: round face, crown at the top, tick marks, one hand. |
| **Warm-up button and list** | Warm: a soft glow from orange to red rising from the lower edge, a small flame. |
| **Cool-down button and list** | Cool: a soft blue wash with a few fine frost lines in one corner, a snowflake. |
| **Security** | A padlock plate. |
| **Feedback** | An envelope with a stamp. |
| **Videos** | A film strip: a row of small holes along the top and bottom edge of the card. |

**Muscle groups.** Each one has its own look, in Plan, in Exercises and on the pages below it (regions, variations). It has two parts: the muscle itself, taken from the drawings that already exist in `MuscleAnatomyDiagram`, large and faint at the right side of the card, and one quiet motif:

| Group | Motif |
|---|---|
| Chest | A bench seen from the side with a barbell above it, broad shield-like curve |
| Shoulders | Two round caps, like pads on a jersey |
| Back | A wide V shape from the pull-up bar down |
| Biceps | A curved arm line with a dumbbell |
| Triceps | A horseshoe curve with a rope handle |
| Forearms | A closed grip around a bar |
| Legs | A squat rack with the bar on it |
| Core | A two by three grid of soft blocks |

Use the groups that `muscleGroups.ts` really has. A target region uses the look of its group, with only its own part of the muscle bright. The colour stays the theme colour, so the page stays calm. The shape makes the difference.

## A4. Videos

Today videos exist only per variation (`ExerciseFormVideosPage`, table `exercise_form_videos`), and everyone sees them. Extend that. Don't build a second system.

**Where a video can belong**

1. A whole muscle group, for example overall Chest.
2. A target region, for example Upper Chest.
3. A variation, as today.

Adding stays what it is: paste a YouTube or Instagram link with a name. No files are uploaded.

**Who can do what**

- Everyone signed in sees all videos, in every profile and account.
- Each account can hide a video for itself and bring it back. Others still see it. Hiding for one profile, which exists already, stays. A video is shown when it is hidden in neither.
- Only the account that added a video can edit or delete it. The rules in the database already make sure of that for all three kinds. Deleting asks first and says it is removed for everyone.

**New tab "Videos"** in the bar of the shared section, right after Leaderboard: Profiles, Leaderboard, Videos, Exercises, Timer. Route `#/videos`, `#/videos/<muscle>` and `#/videos/<muscle>/<region>`, added in `types/gym.ts`, `useHashRoute.ts`, `navTabs.ts`, `routeParent.ts`, `routeMotion.ts`, `routeTables.ts` and `HubScreens.tsx`. Five tabs must fit at 320 px.

- At the top the title and "Add video".
- Below it one section for each muscle group that **has at least one visible video**, in the usual order. Inside it: Overall, then the regions, then the variations, each only if it has a video. If only Upper Chest variations have videos, only Chest, Upper Chest and those variations are shown.
- No videos at all: "No videos yet" and the button.
- A small "Hidden" button at the top right, shown only if something is hidden, opens the list to bring them back.
- "Add video" opens steps that grow out of the button: muscle group, then "Overall" or a target region, then "Overall" or a variation, then link and name. The path chosen so far stays visible and can be tapped to go back. Opened from a muscle group, region or variation, the known steps are skipped.

**The carousel.** Each group of videos is one row that slides sideways and stops at a card: `scroll-snap-type: x mandatory`, `scroll-snap-stop: always` on the cards, so one swipe moves exactly one card, however hard it is, the next card showing 24 px at the edge, `data-no-press` where needed so nothing else reacts to the swipe. Small dots below when there is more than one.

- A card: preview picture 16 to 9, name on at most two lines, a small YouTube or Instagram icon, and a menu with Open, Copy link, Hide, and for your own Edit and Delete.
- YouTube previews: `https://i.ytimg.com/vi/<id>/hqdefault.jpg`, `loading="lazy"`, with a drawn placeholder when it fails. Instagram offers no free preview picture, so draw one with its icon and the look of the muscle group. Take the id only with the existing `parseVideoUrl` and `videoPreviewFor`.
- The player loads only after a tap, one at a time, in the same protected `iframe` as today (`sandbox`, no autoplay). Sliding on stops it and removes it. This keeps the page fast.
- If the site sets a content security policy, allow `i.ytimg.com` for pictures and nothing more.

**In Plan and in Exercises** the same carousel and the same "Add video" button:

- On the muscle group page (`MuscleGroupPage`): videos of the whole group.
- On the region page (`MuscleRegionPage`): videos of that region.
- On the variation: as now, with the carousel instead of the long list.
- A section "Videos" with the count, below the regions or variations. Without videos only the button "Add video", no large empty box. "See all" opens that place in the Videos tab.

All of them use one component, for example `VideoSection({ place })`, and one hook. A place is `{ kind: 'muscle' | 'region' | 'exercise', id }`.

**Database.** Add the SQL of snippet K2 as `supabase/migrations/<date>_videos_for_groups_and_regions.sql`. It was tested on a local Postgres, twice in a row, together with the existing rules. Then:

- Extend `FormVideoRow`, `columnsOf`, `tables.ts`, `cloudStore`, `routeTables` and realtime with `region_id`, `muscle_id` and the table `account_hidden_form_videos`. `exercise_id` can now be empty.
- An app that is published before I run the SQL must keep working: variations as today, and for groups and regions "This needs the latest database update." Ask for the new columns only when they exist, and don't show an error on start.
- An id that isn't in `muscleGroups.ts` or in the exercise library any more: leave the video out, don't crash.
- Load the videos when the Videos tab or one of these pages opens, not at the start of the app.

**Check:** add one of each kind, the same link twice in one place (refused with a clear message), hide and bring back, a second account that sees the video but has no Edit or Delete, and a delete that disappears everywhere.

## A5. Snippets

**K1. The pressed row.** Call it once at the start, next to the press feedback. Add these rows to the elements that press feedback leaves alone.

```ts
const ROWS = '.rank-row, .settings-row, .overview-link, .library-row button, .swipe-row__content, .select-menu__option, .filter-option';
const WAIT_MS = 80, SLIP_PX = 8, LIT_MS = 160;

export function startRowLight(): void {
  let row: HTMLElement | null = null;
  let timer = 0;
  let from = { x: 0, y: 0 };
  const options = { capture: true, passive: true };
  const light = (node: HTMLElement) => node.setAttribute('data-touched', '');
  const drop = () => {
    window.clearTimeout(timer);
    row?.removeAttribute('data-touched');
    row = null;
  };
  document.addEventListener('pointerdown', (event) => {
    drop();
    const node = event.button === 0 && event.isPrimary && event.target instanceof Element ? event.target.closest<HTMLElement>(ROWS) : null;
    if (!node || node.matches(':disabled')) return;
    row = node;
    from = { x: event.clientX, y: event.clientY };
    timer = window.setTimeout(() => light(node), event.pointerType === 'touch' ? WAIT_MS : 0);
  }, options);
  document.addEventListener('pointermove', (event) => {
    if (row && Math.hypot(event.clientX - from.x, event.clientY - from.y) > SLIP_PX) drop();
  }, options);
  document.addEventListener('pointerup', () => {
    const node = row;
    drop();
    if (!node) return;
    light(node); // a quick tap still shows which row it was
    window.setTimeout(() => node !== row && node.removeAttribute('data-touched'), LIT_MS);
  }, options);
  document.addEventListener('pointercancel', drop, options);
  document.addEventListener('scroll', drop, options);
}
```

```css
/* Give every element of ROWS the class row-light. Pull the light out by 8 px (inset: 3px -8px) where a row has no padding of its own. */
.row-light { position: relative; isolation: isolate; }
.row-light::before { position: absolute; z-index: -1; inset: 3px 0; border-radius: 12px; background: rgba(var(--color-brand-rgb), 0.24); content: ''; opacity: 0; pointer-events: none; transition: opacity 280ms ease-out; }
.row-light[data-touched]::before { opacity: 1; transition-duration: 90ms; }
```

**K2. Videos: SQL**

```sql
-- GymTrack: videos for a whole muscle group or a target region, and hiding a video for the account.
-- Additive and safe to run twice. Nothing is deleted. Run it in the SQL Editor before publishing.

alter table public.exercise_form_videos add column if not exists muscle_id text;
alter table public.exercise_form_videos add column if not exists region_id text;
alter table public.exercise_form_videos alter column exercise_id drop not null;

-- A video belongs to exactly one place.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'exercise_form_videos_one_place' and conrelid = 'public.exercise_form_videos'::regclass) then
    alter table public.exercise_form_videos add constraint exercise_form_videos_one_place
      check (num_nonnulls(exercise_id, region_id, muscle_id) = 1);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'exercise_form_videos_place_length' and conrelid = 'public.exercise_form_videos'::regclass) then
    alter table public.exercise_form_videos add constraint exercise_form_videos_place_length
      check (char_length(coalesce(region_id, muscle_id, 'x')) between 1 and 100);
  end if;
end $$;

-- The same link once per place, as for the variations.
create unique index if not exists exercise_form_videos_region_url_key on public.exercise_form_videos (region_id, video_url) where region_id is not null;
create unique index if not exists exercise_form_videos_muscle_url_key on public.exercise_form_videos (muscle_id, video_url) where muscle_id is not null;

-- Who may do what stays as it is (row-level security): every signed-in account reads and adds,
-- only the account that added a video edits or deletes it.

-- Hidden for the whole account. Hiding for one profile (profile_hidden_form_videos) stays as it is.
create table if not exists public.account_hidden_form_videos (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  video_id   uuid not null references public.exercise_form_videos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);
create index if not exists account_hidden_form_videos_video_idx on public.account_hidden_form_videos (video_id);
revoke all on public.account_hidden_form_videos from anon, authenticated;
grant select, insert, delete on public.account_hidden_form_videos to authenticated;
alter table public.account_hidden_form_videos enable row level security;
drop policy if exists account_hidden_form_videos_select_own on public.account_hidden_form_videos;
drop policy if exists account_hidden_form_videos_insert_own on public.account_hidden_form_videos;
drop policy if exists account_hidden_form_videos_delete_own on public.account_hidden_form_videos;
create policy account_hidden_form_videos_select_own on public.account_hidden_form_videos for select to authenticated using (user_id = (select auth.uid()));
create policy account_hidden_form_videos_insert_own on public.account_hidden_form_videos for insert to authenticated with check (user_id = (select auth.uid()));
create policy account_hidden_form_videos_delete_own on public.account_hidden_form_videos for delete to authenticated using (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'account_hidden_form_videos'
  ) then
    alter publication supabase_realtime add table public.account_hidden_form_videos;
  end if;
end $$;
```

**K3. Drawing a card as a thing.** The clipboard of FinTrack, as an example of how little is needed. `--tone` is the theme colour as r, g, b.

```css
.card--clipboard { --paper: color-mix(in srgb, rgb(var(--tone)) 30%, #1b1f25); --lit: rgba(255, 255, 255, 0.1); position: relative; isolation: isolate; padding: 40px 12px 28px; border-color: transparent; background: none; box-shadow: none; }
[data-theme-light] .card--clipboard { --paper: color-mix(in srgb, rgb(var(--tone)) 17%, #ffffff); --lit: rgba(255, 255, 255, 0.7); }
.card-art { position: absolute; z-index: -1; inset: 0; pointer-events: none; }
.card-art__sheet { position: absolute; inset: 10px 0 14px; border-radius: 10px; background: linear-gradient(165deg, var(--lit), transparent 42%, rgba(0, 0, 0, 0.06)), var(--paper); box-shadow: inset 0 1px 0 var(--lit), 0 2px 3px rgba(0, 0, 0, 0.26), 0 4px 8px rgba(0, 0, 0, 0.12); }
.card-art__sheet--under { inset: 24px 6px 8px; background: color-mix(in srgb, #000 16%, var(--paper)); }
.card-art__clip { position: absolute; top: 8px; left: 50%; width: 84px; height: 15px; border-radius: 5px 5px 7px 7px; background: linear-gradient(180deg, #aab2bc, #8d96a1 38%, #6b747f 88%, #8d96a1); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6), 0 2px 2px rgba(0, 0, 0, 0.28), 0 5px 8px rgba(0, 0, 0, 0.2); transform: translateX(-50%); }
/* Two metal rings, for the attendance planner. */
.card-art__rings { position: absolute; top: 1px; right: 30px; left: 30px; height: 14px; background: linear-gradient(90deg, #7e8792, #eef1f4 45%, #8d96a1) 0 0 / 6px 100% no-repeat, linear-gradient(90deg, #7e8792, #eef1f4 45%, #8d96a1) 100% 0 / 6px 100% no-repeat; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.4)); }
/* The glow of the page. */
.page-glow { background: radial-gradient(130% 75% at 100% 0%, rgba(var(--tone), 0.12), rgba(var(--tone), 0.055) 40%, rgba(var(--tone), 0)), var(--color-bg); }
```

Put the under sheet first in the markup, then the sheet, then the clip. Use the app's own names for the theme variables and for its light theme.

## Order and checks for part A

Work in this order: comparison list, A1, A4 with its SQL, A2, A3 card by card, then what is missing from part B. After A3, look at every themed card next to its page, filled and empty, and take away one detail wherever it looks busy.

Finish with a short report: done, already there, not done with the reason, what you did not test, and my steps: run the new SQL file, `npm run build:pages`, commit, push.

# Part B: the earlier round

Most of this is probably done. Go through it with the same four marks and only do what is missing or broken. Where part A says something different, part A wins.

## B1. Track: tooltip and graphs

**Attendance tooltip (bug).** In `ConsistencyTrackerPage.tsx` the title "Attendance", the Week, Month, Year switch and the info button (`AttendanceColourInfo.tsx`) are three separate items in `.heatmap-card__header`, which may wrap. From about 330 to 370 px wide, so on many phones, the button falls onto the next line on the left. Its panel is tied to the button's right edge, so it then opens off the screen.

- Put the title and the info button together in one `div.heatmap-card__heading`, title first, the switch after it. They never separate. When it gets narrow, only the switch moves to the next line.
- Tie the panel to the header of the card, not to the button (snippet G). It then always fits.
- Keep closing with the X, Escape and a tap outside.
- Then check **every** screen for the same kind of problem: anything that opens, and any row with a title plus buttons. Look for wrapped buttons, cut text and sideways scrolling, with long names. Fix what you find.

**"This week" and "This month"** (`ProgressSummary.tsx`): the bars become one line with a smooth curve (snippet H). Keep the numbers, the Week and Month switch, the texts, the screen reader labels and the test id. The line draws itself from left to right in 300 ms. The scale starts at 0.

**Every line graph in the app** uses the same curve, also the weight chart (`BodyWeightChart.tsx`), where `polyline` becomes a `path` with `smoothLine`. The curve must go through every real value and never rise above a peak or drop below a dip, so it can't show a number that isn't there. `smoothLine` does this. Don't replace it with a simple Bezier or Catmull-Rom curve, those overshoot. Never fill in missing days.

The weight chart also gets this: the finger can slide over it to pick a day. The marker follows the finger smoothly and settles when let go. Keep room for the line with the date and weight, so nothing jumps when it appears. Hint with an icon: "Slide to pick a day".

Charts that compare things side by side, such as muscle groups, stay bars, with one colour for all bars. Only the slices of a pie get a colour each.

## B2. Profile

Profile (`ProfileOverviewPage.tsx`) becomes one card per subject, each with a short title, in this order. Keep every function that is there today.

1. **You:** photo, name, facts and streak, as now.
2. **General:** Edit profile, Weight history, Monthly statistics.
3. **Appearance:** Theme. It opens the "Look" step of Edit profile directly.
4. **This device:** Install, Haptic feedback, and the sync state if the app shows one.
5. **Security:** PIN and tabs, with On or Off at the right.
6. **Feedback:** Rate and suggest.
7. Last, without a title: Switch profile, and Log out in red.

Rows: a tinted icon of 20 px **without a coloured box behind it** (`.settings-row__icon` has one today), the label, a short value at the right, an arrow. At least 48 px high, the whole row can be tapped. On and off is a switch (snippet J), not a checkbox. Shorten the long hints.

New pages for Security and Feedback need a place in `types/gym.ts`, `useHashRoute.ts`, `navTabs.ts` (they belong to the Profile tab), `routeParent.ts` and `routeMotion.ts`, so Back, the bar and the animation are right.

### Security

- Move Profile Lock (`ProfileLockSettings.tsx`) out of Edit profile onto its own page: set, change, remove and forgot PIN. Use the existing PIN on the server (`profilePinService.ts`). Don't add a second PIN and never store a PIN on the device.
- With a PIN set, the page asks for it before it shows anything, because whoever can change the lock could open it.
- With a PIN set, two choices: lock the whole profile (as today, and the default), or only some tabs: Plan, Track, Exercises, Profile. Each has a switch. Switching one on without a PIN first asks for a new PIN, twice.
- A locked tab shows the PIN screen instead of its content, also for pages under it, after a reload and through a direct link. The PIN is asked once per visit for each tab, and again after a minute in the background. Say on the page that the choice of tabs is kept on this device.
- If the choice is missing or damaged, lock the whole profile. Read it before the first screen is drawn, so nothing shows for a moment.
- This is a privacy lock inside a signed-in account. The server still protects the data, so change nothing about row-level security.

### Feedback

- The row "Rate and suggest" opens a page with five stars (required), an optional text "What should be better?" (2000 characters), the line "Your email is sent with it.", and Send with the same animation. Then "Thanks for your feedback".
- The device creates the id once, so sending again after a lost connection can't store it twice.
- While the function doesn't exist yet, say "Feedback isn't switched on yet".
- Add the SQL (snippet F) as a new migration, unless an earlier run already added it. It saves the feedback and then emails it. My address and the key are two Vault secrets that I add myself. Never ask for them and never write them anywhere.
- Write `notes/FEEDBACK_EMAIL.md` with my steps:
  1. Run the migration in the SQL Editor.
  2. Sign up at Resend with the address that should receive the feedback. Its test sender delivers only to that address.
  3. Create a key that can only send.
  4. Run `select vault.create_secret('YOUR_RESEND_KEY', 'resend_api_key');` and `select vault.create_secret('YOUR_EMAIL', 'feedback_email_to');`.
  5. Send a test.
- Email only. No phone notification.

## B3. Speed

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
- Add indexes only for filters and sorting the app really uses, after checking which exist. Put them in a new migration.
- Preconnect to the Supabase address at build time. Remove dependencies nothing imports. **Realtime is used here, so keep it.**

Does not apply, just list it with the reason: Redis, connection pool and load balancing (Supabase), background queue and OpenTelemetry (no server of our own), server rendering (private app on static hosting), AI streaming (no AI), Brotli and CDN (GitHub Pages decides). Real-user monitoring needs an outside account, so leave it to me.

## B4. Bottom bar

- Fixed at the bottom at all times, 64 px high, icons 24 px, a soft fade behind it (16 px above the bar) so content doesn't show through.
- As low as possible, so the screen is used for content: `--nav-gap: clamp(4px, env(safe-area-inset-bottom), 8px)` below the bar. Don't add the whole safe area under it. The iPhone home indicator lies on the bar's own lower edge, and the icons and labels move up by `min(4px, env(safe-area-inset-bottom))` to stay clear of it.
- Keep the bar's height and gap in one variable (`--nav-space`). Pages end with `--nav-space` plus 12 px. Pop-up messages and fixed form buttons use the same variable instead of the loose `5.25rem`, `6rem`, `6.25rem` and `92px`.
- Installed on an iPhone, `apple-mobile-web-app-status-bar-style` = `black-translucent` can make iOS lay the app out too short by the status bar (WebKit bug 313800). That leaves an empty strip under the bar that no element can fill. Set it to `default`. iOS reads it only when the icon is added, so I have to remove the app from the home screen and add it again once. For icons added before, and only if the document itself does not scroll, give `html` and `body` `height: min(100vh, calc(100% + env(safe-area-inset-top)))` inside `@supports (-webkit-touch-callout: none)` and `@media (display-mode: standalone)`. This can not be tested on a computer, so say so.
- It shrinks to 82% while scrolling down (after 24 px) and grows back when scrolling up (after 12 px), at the top, at the end of the page, on a new page, and as soon as it is touched (snippet B). No shrinking with reduced motion.
- Keep the draggable pill. Place it by its left and right edges, so it stretches as it glides.
- The most solid way to keep it fixed on phones: the document doesn't scroll, an inner element does. These places read `window.scrollY` or react to window scrolling, so they must move with it: PullToRefresh, useHashRoute, ProfileDashboard, BottomNav, useLiquidInteractions. If that is too risky, keep window scrolling and say so.
- Going back returns to the same scroll position.

## B5. Staying signed in, updates, offline

- People stay signed in until they sign out. Only a clear refusal from the sign-in server (400, 401 or 403 with an error code in a JSON answer) may end a session. A 429, a server error, a Wi-Fi login page or a timeout counts as "no connection". Wrap `fetch` for `grant_type=refresh_token` and throw `new TypeError('Failed to fetch')` in those cases.
- `signOut()` in `authService.ts` ends every device today. Use `scope: 'local'`.
- New version: show a small pop-up "Update available" with Later and Update when the app is opened, and check every 15 minutes. Never reload during a workout entry or a save.
- Offline: a slim notice fixed at the very top. GymTrack does not store changes offline, so it must not promise that they sync. Use "You're offline. Changes can't be saved right now." and "Back online." for a few seconds after. Full offline saving is a bigger project. Leave it out and tell me what it would take.

## B6. Hints and forms

- Swipe rows (`WorkoutSplitSelector.tsx`) get a small hint naming the item: "Swipe left on the split for more actions". No icon, shown only where a swipe exists and there are rows.
- Save button (snippet C): it shrinks to a circle with a spinner while saving, then draws a check once it is **really** saved. Spinner at least 480 ms, check 560 ms. On failure it becomes the button again. Block double taps. The attendance buttons do the same, and then play their existing confetti or petals.
- Any form or dialog that can't be saved shakes once (snippet D) and shows what is wrong next to the field. Forms: ForgotPinPanel, ProfileModal, PersonalRecordPanel, AuthPage (both), ExerciseFormVideosPage, ProfilePinGatePage. Error messages also in BodyWeightSection, SetTracker, SplitEditor, WorkoutSplitSelector, ProfileLockSettings and the background editors.
- Weight, reps, sets, age and height accept numbers only. `inputMode="decimal"` for weight and height, `"numeric"` for the rest. `type="text"`, so letters are filtered while typing, pasting and autofilling (snippet E). Keep the cursor where it was.
- Empty places: instead of plain text, a tinted icon, a few words, and a button where one helps ("No splits yet", Add). One shared component: a one-line version for cards, a centred one for sections.
- The three system dropdowns (two in `ProfileModal.tsx`, one in `ExerciseFormVideosPage.tsx`) become the app's own menu, growing out of its button, with a check at the chosen item. Arrow keys, Enter and Escape work.

## B7. One look on every screen

GymTrack keeps its own themes, colours and font. This is about how things are drawn and lined up.

- **Icons:** one family (Lucide), one line thickness, tinted in the accent colour, no filled boxes behind them. 20 px in rows, 16 px beside text, 24 px in the bar. The same meaning has the same icon everywhere. An icon and its text are centred on one line.
- **Cards:** every card has the same edge, padding (16 px), title size and distance to the next card (12 px). Things inside start on one left line.
- **Side by side:** titles of cards next to each other sit at the same height, also when only one of them has a small note at the right. Their numbers line up too.
- **Card heads:** title left, value or button right, a small line under it. A long title wraps and never pushes the button away.
- **Numbers:** `font-variant-numeric: tabular-nums`, so they don't jump.
- **Colours with a meaning:** done is green, missed is red, in every theme. The accent is for what can be tapped.
- **Buttons, fields and switches:** at least 44 px to tap, one height within a row.
- **Loading:** grey shapes in the size of what is coming, then a soft change. Nothing jumps.
- **Pages:** Back always in the same place, the same title size, the same movement forward and back.
- Go through all screens: Auth, Profiles, Leaderboard, shared Exercises and Timer, Plan, Day, Split editor, Today, Track, Weight history, Monthly statistics, Exercises, Muscle groups and regions, Exercise details, Form videos, Profile, Edit profile, Security, Feedback, the PIN screen, and every dialog.

## B8. Five design rules, everywhere

1. **Concentric border radius.** When you nest rounded corners, don't reuse the same radius. Outer radius minus the padding: 24 minus 16 gives 8. Pills and circles stay round.
2. **4-point spacing.** Every gap, padding and size is a multiple of 4. 13 becomes 12, 18 becomes 16. When in doubt the smaller one, so screens stay compact.
3. **3-layer depth.** A soft ambient shadow, a key shadow for direction and a tight contact shadow, light enough that scrolling stays smooth.
4. **Surface elevation.** In dark mode, lighter surfaces feel closer. Four steps: page, cards, floating bars, sheets and menus. Not more shadows.
5. **60, 30, 10.** 60% dominant, 30% secondary, 10% accent for the actions that matter. Check it in every theme.

Put the values in variables in one place first (4, 8, 12, 16, 20, 24, radii as `calc(outer - padding)`), then replace the loose numbers in `index.css` and `liquid-glass.css`. Compare screenshots before and after in light, dark and with a custom background.

## B9. Five animation rules, everywhere

1. **Never linear.** Ease out, a fast start and a soft stop. `cubic-bezier(0.25, 0.9, 0.3, 1)`.
2. **Don't drop everything at once.** Stagger lists 30 ms apart, at most 6 steps.
3. **Buttons need a press.** Scale down a little, then spring back. One listener on the document for all buttons and links (snippet I). `useLiquidInteractions` may do this already: extend it, never let two effects run on one button.
4. **Keep it short.** 200 to 300 ms.
5. **Open from where you tapped.** The menu grows out of its button. Dialogs too: remember the last tap, and set `transform-origin` to it before the first frame. Closing goes back the same way.

Exceptions: an evenly turning spinner, skeletons, confetti and petals, the shake while rearranging, and anything dragged, which follows the finger. With reduced motion, only fades.

## Snippets for part B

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

**G. Attendance header.** Tested with GymTrack's own styles from 300 to 460 px. Replace the old rules for these classes.

```css
.heatmap-card__header { position: relative; flex-wrap: wrap; align-items: center; gap: 8px; }
.heatmap-card__heading { display: flex; flex: 1 0 auto; align-items: center; gap: 4px; }
.heatmap-card__heading .heatmap-card__title { margin: 0; white-space: nowrap; }
.heatmap-card__header .segmented { flex: none; }
.colour-info { position: static; }
.colour-info__button { width: 32px; height: 32px; }
.colour-info__panel { top: calc(100% + 4px); right: 0; left: 0; width: auto; max-width: 288px; }
```

**H. Smooth line.** `smoothLine.ts`, then the chart for "This week". Tested with 20,000 random series: it meets every value and never overshoots.

```ts
export interface Point { x: number; y: number }

/** A curve through every point that never leaves the range between two neighbours (monotone cubic). */
export function smoothLine(points: readonly Point[]): string {
  const first = points[0];
  if (!first) return '';
  const parts = points.slice(1).map((to, i) => {
    const from = points[i] ?? first;
    const width = to.x - from.x || 1e-6;
    return { from, to, width, slope: (to.y - from.y) / width };
  });
  const lean = points.map((_, i) => {
    const before = parts[i - 1], after = parts[i];
    if (!before || !after) return (before ?? after)?.slope ?? 0;
    if (before.slope * after.slope <= 0) return 0; // a peak, a dip or a flat stretch: no overshoot
    const middle = (before.slope * after.width + after.slope * before.width) / (before.width + after.width);
    return Math.sign(middle) * Math.min(Math.abs(middle), 3 * Math.abs(before.slope), 3 * Math.abs(after.slope));
  });
  return parts.reduce((path, { from, to, width }, i) => {
    const third = width / 3;
    return `${path}C${from.x + third},${from.y + (lean[i] ?? 0) * third} ${to.x - third},${to.y - (lean[i + 1] ?? 0) * third} ${to.x},${to.y}`;
  }, `M${first.x},${first.y}`);
}
```

```tsx
import { smoothLine } from './smoothLine';

export interface TrendPoint { key: string; value: number; label: string; /** Read aloud, e.g. "Dec 14 to 20: 4 of 6 gym days". */ says: string }

/** Values over time as one smooth line. The last point is the current one. */
export function TrendLine({ label, points, max, testId }: { label: string; points: readonly TrendPoint[]; max: number; testId?: string }) {
  const coords = points.map((point, i) => ({ x: ((i + 0.5) / points.length) * 100, y: (1 - point.value / Math.max(1, max)) * 100 }));
  const line = smoothLine(coords);
  const slope = (i: number) => {
    const value = points[i]?.value ?? 0;
    const before = points[i - 1]?.value ?? value;
    const after = points[i + 1]?.value ?? value;
    return before === after ? '' : before <= value && value <= after ? ' is-rising' : before >= value && value >= after ? ' is-falling' : '';
  };
  return (
    <div>
      <ol className="trend-line trend-line__plot" aria-label={label} data-testid={testId}>
        {coords.length > 1 && (
          <li role="presentation" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <path className="trend-line__area" d={`${line}L${coords[coords.length - 1]?.x},100L${coords[0]?.x},100Z`} />
              <path className="trend-line__line" d={line} />
            </svg>
          </li>
        )}
        {points.map((point, i) => (
          <li key={point.key} className={`trend-line__point${i === points.length - 1 ? ' is-current' : ''}${slope(i)}`} style={{ left: `${coords[i]?.x}%`, top: `${coords[i]?.y}%` }} aria-label={point.says}>
            <span className="trend-line__value" aria-hidden="true">{point.value}</span>
          </li>
        ))}
      </ol>
      <div className={`trend-line__labels${points.length > 6 ? ' is-tight' : ''}`} aria-hidden="true">
        {points.map((point) => <span key={point.key}>{point.label}</span>)}
      </div>
    </div>
  );
}
```

```css
.trend-line { margin: 0; padding: 0; list-style: none; }
.trend-line__plot { position: relative; height: 104px; margin-top: 28px; }
.trend-line__plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; animation: trend-draw 300ms cubic-bezier(0.25, 0.9, 0.3, 1) backwards; }
.trend-line__line { fill: none; stroke: var(--color-brand); stroke-width: 2.5; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.trend-line__area { fill: rgba(var(--color-brand-rgb), 0.12); }
.trend-line__point { position: absolute; width: 8px; height: 8px; margin: -4px; border-radius: 50%; background: var(--color-brand); }
.trend-line__point.is-current { width: 12px; height: 12px; margin: -6px; }
.trend-line__value { position: absolute; bottom: calc(100% + 4px); left: 50%; color: var(--color-text); font-size: 0.75rem; font-weight: 700; font-variant-numeric: tabular-nums; translate: -50% 0; }
/* On a slope the number stands on the free side of the line. */
.is-rising .trend-line__value { translate: -100% 0; }
.is-falling .trend-line__value { translate: 0 0; }
.trend-line__labels { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; margin: 12px 0 0; padding: 0; color: var(--color-text-subtle); font-size: 0.625rem; list-style: none; text-align: center; white-space: nowrap; }
@media (max-width: 374px) { .trend-line__labels.is-tight > :nth-last-child(even) { visibility: hidden; } }
@keyframes trend-draw { from { clip-path: inset(-12px 100% -12px -12px); } to { clip-path: inset(-12px); } }
@media (prefers-reduced-motion: reduce) { .trend-line__plot svg { animation: none; } }
```

In `ProgressSummary.tsx`: `key={period}` so it draws again after switching, `max={maxVisits}`, `value` is `summary.attendance.visits`, `label` is `summary.range.shortLabel`, and `says` is the aria-label the bars have now.

**I. Press and open from the tap**

```ts
let last = { x: 0, y: 0, at: -Infinity };
export const lastTap = () => (performance.now() - last.at < 1000 ? { x: last.x, y: last.y } : null);

const PRESSABLE = 'button, a[href], [role="button"], [role="option"], summary';
const OWN_MOTION = '.bottom-nav, .drag-seg, input, [data-no-press]'; // these move by themselves
const pressScale = (width: number) => Math.min(0.985, Math.max(0.92, 1 - 7 / Math.max(1, width)));

/** Call once at the start. Uses `scale`, so a button's own transform stays free. */
export function startPressFeedback(): void {
  let release: ((tapped: boolean) => void) | null = null;
  const end = (tapped: boolean) => {
    release?.(tapped);
    release = null;
  };
  const options = { capture: true, passive: true };
  document.addEventListener('pointerdown', (event) => {
    last = { x: event.clientX, y: event.clientY, at: performance.now() };
    end(false);
    if (event.button !== 0 || prefersReducedMotion() || !(event.target instanceof Element) || event.target.closest(OWN_MOTION)) return;
    const node = event.target.closest<HTMLElement>(PRESSABLE);
    if (!node?.animate || node.matches(':disabled, [aria-disabled="true"]')) return;
    const small = String(pressScale(node.offsetWidth));
    let down: Animation | null = null;
    // A finger that is about to scroll is not a press.
    const timer = window.setTimeout(() => {
      down = node.animate([{ scale: '1' }, { scale: small }], { duration: 100, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)', fill: 'forwards' });
    }, event.pointerType === 'touch' ? 40 : 0);
    release = (tapped) => {
      window.clearTimeout(timer);
      if (!down && !tapped) return;
      const from = down ? getComputedStyle(node).scale : small;
      down?.cancel();
      node.animate([{ scale: from === 'none' ? '1' : from }, { scale: '1' }], { duration: 240, easing: 'cubic-bezier(0.32, 1.6, 0.5, 1)' });
    };
  }, options);
  document.addEventListener('pointerup', () => end(true), options);
  document.addEventListener('pointercancel', () => end(false), options);
}
```

For a dialog, in a `useLayoutEffect` when it opens: read `lastTap()`, set `transform-origin` to that point measured from the dialog's own corner, and start from `scale: 0.4` with `opacity: 0`.

**J. Switch.** `<input type="checkbox" role="switch" className="switch-toggle">`

```css
.switch-toggle { position: relative; width: 44px; height: 24px; flex: none; margin: 0; border-radius: 999px; appearance: none; background: var(--color-border-strong); cursor: pointer; transition: background-color 200ms ease-out; }
.switch-toggle::before { position: absolute; top: 4px; left: 4px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35); content: ''; transition: translate 240ms cubic-bezier(0.32, 1.25, 0.5, 1); }
.switch-toggle:checked { background: var(--color-brand); }
.switch-toggle:checked::before { translate: 20px 0; }
```

## Checks for part B

Test only what you changed here, as described in the rules. Always include, if you touched them: a PIN profile and a locked tab show nothing before the PIN, and signing out ends only this device. Run the type check, the tests and the normal build.
