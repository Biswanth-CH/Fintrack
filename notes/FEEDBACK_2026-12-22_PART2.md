# Feedback round, 22 December 2026, part 2

No new migration and no new package.

- **Look**: tinted glass surfaces, smaller components, own dropdowns and date picker (`Select`, `DateField`, `Popover`), GymTrack-style card and page animations. Font: Manrope (SIL Open Font License), bundled in `src/assets/fonts`; swap it in `src/styles/tokens.css` and `index.html`.
- **Top right corners**: every card header is `CardHead` (label and figure on one line, their notes on the next).
- **Small switches**: `PillBar` / `Segmented`; the pill can be dragged or tapped.
- **Accounts**: `AccountPicker` is the card carousel used everywhere an account is chosen. Card colour, name on card and last four digits are in `UiPreferences.accountStyles`; they sync once the phase 10 migration has run, otherwise they stay on the device.
- **Description** is required again (reverses the earlier round).
- **Category icons**: letters are stored as `letter-a`; a new category starts with its first letter. Existing icons are unchanged.
- **Credit cards**: the amount to pay this month is always the highlighted figure (`CardDuePanel`). Nothing due shows zero; a card without a statement and due day shows "Not set".
- **Analytics**: Expense, Income, Overview, Budgets, Savings. Payments is gone; old links open Expense. One expense chart with Year, Month and Week.
- **App icon**: made by `scripts/generate-icons.mjs`.
