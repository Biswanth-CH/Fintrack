# FinTrack Phases 4–7: budgets and goals, credit cards, analytics and Home, recurring and notifications

Status: built and tested locally, online-only (offline queue is Phase 8). Not pushed, not deployed, no live Supabase project touched, no outside service called. Three new migrations (`…040000_phase4`, `…050000_phase5`, `…070000_phase7`); Phase 6 needs none.

## What works

**Phase 4: budgets and savings goals**
- Add Account wizard now has all four steps: 1 currency, 2 details, 3 monthly budgets (optional), 4 savings goals (optional, as many as you like). Everything is saved in one server call, so a failure never leaves a half-created account, and a retry creates it once.
- Budgets: per category, either a fixed amount or a percentage of this month's income, shown as "₹10,000.00 – 10% of monthly income". A percentage budget keeps the percentage and recalculates its amount as income changes (transfers and card payments never count as income). A fixed budget never changes on its own.
- Budgets page and Home: monthly income, total allocated, total spent, remaining (or over budget), then a card per category with icon, allocated, spent, remaining, maximum limit, progress bar and % used. Expanding a card shows this month's transactions in it, Edit budget and Delete category (past transactions keep the category; built-in categories can't be deleted).
- Alerts: "nearly used" at 80% and "exceeded" above 100%, once per category per month, for the current month only.
- Goals: name, target, currency, due date, current amount saved, optional account. Goal cards show saved, remaining, due date and progress. Add, edit, delete, add or take out money, and contribution history.
- Goal contributions can be manual, or linked to an income or transfer ("Count toward a goal" on the transaction). If the linked transaction is deleted, it stops counting. Reaching the target sends one "Goal reached" notification.

**Phase 5: credit cards**
- Add card: name, currency, limit, current outstanding, statement day and due day (optional), notes. The starting outstanding is an opening balance, not spending.
- Purchases: choose Credit Card as the payment method on an expense; only your cards are offered, never a normal account. The form warns when a purchase goes over the limit but still records it.
- Payments: choose the card, the account to pay from and the amount, then confirm. Both balances go down; it is recorded as a card payment, never as spending. Partial and full payments work; paying more than is owed is refused (by the screen and by the database). Payments can be edited and deleted.
- Card dashboard: total limit, outstanding, available and utilisation in the base currency; per card: outstanding, available, limit, % used, next due date and status (Nothing owed, Next due, Payment due soon, Over the limit); recent purchases and payments. Cards are listed apart from normal accounts and are not part of the total balance.

**Phase 6: analytics and the Home dashboard**
- Analytics views: Overview (income vs expense, savings, last 12 months), Income and Expense (chart, by category, by account, 12-month trend, comparison with the previous period) and Savings (income minus expense, savings rate, 12-month trend, comparison, goal progress).
- Filters: This Month (default), All Time, Custom range. All amounts are converted to the base currency with stored rates; currencies without a rate are left out and named.
- Charts: one shared axis, a legend, hover and keyboard tooltips, a Table view for every chart, empty states, loading skeletons, light and dark colours, reduced-motion support.
- Only income and expense rows are read, so transfers, card payments, opening balances and adjustments can never be counted.
- Home: total balance, this month's income and spending (tapping opens Analytics on that view), budget overview with category cards, credit cards, savings goals, recurring income, autopay, accounts and recent transactions with View all.

**Phase 7: recurring transactions and notifications**
- Recurring income and autopay: name, amount, category, description, account, start date, optional end date, frequency (daily, weekly, monthly, yearly), next run, active or paused. Add, edit, pause, resume, delete, upcoming runs and run history.
- Each run records a transaction in the account (and in the budget and goal, if set) and sends a notification. FinTrack only records it; it never moves money at a bank, and the screens say so.
- Autopay never goes through silently when it can't be covered: the run is recorded as failed (not enough balance or available credit, account removed, category deleted, currency changed) and you get an "Autopay failed" notification.
- Scheduling is on the server: an hourly Supabase Cron job (see `notes/SUPABASE_SETUP.md`, section 5) plus a catch-up whenever the app starts or reconnects. Each date has a unique key (`recurring:<schedule>:<date>`), so a retry or both paths running at once records it once. Missed dates are run in order; monthly dates past a short month use its last day; "today" uses the time zone of the device that created the schedule.
- Reminders: upcoming autopay (within 2 days), goal due soon (within 7 days), card payment due (within 3 days, when something is owed). Each is sent once per item and date.
- Notifications now open the related transaction, goal, budget list, schedule, card or account.

## Tests run
- Unit tests: 94 of 94 pass (`npm test`), including budgets, goals, cards, schedule dates, analytics maths, routes and notification links.
- `npm run build` (typecheck plus production build): passes.
- Offline SQL checks in PGlite (never a live database): Phase 0 20 of 20, Phases 1–3 62 of 62, Phases 4–7 92 of 92. They cover spec test cases #4–8 (credit cards), #11–14 (budgets, goals, recurring) and #17 (one user can't see or change another's data), plus budget editing, notifications without duplicates, schedule edits, pause and resume.
- All seven migrations applied twice in a row without error.
- Browser run against a local stand-in database: Add Account with a fixed and a percentage budget and a goal; income and expenses raising "nearly used" and "exceeded" alerts once; adding a card, an over-limit purchase warning, refusing an overpayment, a confirmed part payment; linking salary to a goal until it was reached; an autopay that ran once and did not run again after reloading; Analytics and Home in dark and light at desktop and phone width. No console errors.

## Decisions made by default (easy to change)
- Budgets are per category and cover all accounts; a new budget uses the base currency. "Spent" in the overview counts budgeted categories only.
- Manual card purchases over the limit are allowed with a warning; autopay checks the available credit and fails instead.
- Card refunds (income on a card) are not supported yet.
- There is no "overdue" card status: FinTrack has no statement data to know whether a due date was met.
- A failed run is not retried; the schedule moves to the next date. Creating or resuming a schedule never back-fills past dates.
- Reminders use the server's date (UTC).
- Goal contributions can link only to income or transfers.
