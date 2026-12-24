# Design and animation rules

For FinTrack and GymTrack. The values are in `src/styles/tokens.css`. Use those, not new numbers.

## Design

1. **Concentric corners.** Inner radius = outer radius minus the padding between them. Cards 24 with 16 padding give 8 inside. Sheets 28 with 20 give 8. Menus 16 with 4 give 12. Pills and circles stay round.
2. **Steps of 4.** Every gap, padding and size: 4, 8, 12, 16, 20, 24. When in doubt take the smaller one. Exceptions: 1 to 3 px lines and the banknote drawing.
3. **Three shadows.** Ambient, key and contact: `--shadow-card`, `--shadow-raised`, `--shadow-modal`, `--shadow-nav`.
4. **Elevation.** In the dark, closer is lighter: `--elev-0` page, `-1` cards, `-2` floating bars, `-3` sheets and menus.
5. **60, 30, 10.** Page and plain surfaces, tinted surfaces, and the accent for what can be tapped. The page is plain dark or light, with a very light gradient of the chosen colour from its top right corner (`--page-glow`). Card borders are barely visible (`--card-edge`). Home cards are drawn as the thing they are about, by light and depth and never by patterns: wallet, clipboard with red pins, credit card, piggy bank (filled as far as the goals are), calendar, a rising green and a falling red line. The first card of their screens looks the same. Transactions and its forms are a paper bill, Notifications has a bell. Charts are tinted glass in their own colour with a faint edge, and table rows take turns between two shades. Lines between rows are faint and fade out to both sides (`--line`). Text has one small set of sizes (`--text-tiny` to `--text-huge`). A card may grow taller sooner than be crowded. Cards are plain too, with a touch of the chosen colour that fades from the top corner (`--tone-strength`). Total balance has none. Meaning colours (red to pay, green income, category colours) are separate.

## Animation

1. **Ease out, never linear.** `--ease`, `--ease-move`, `--spring`, `--spring-soft`. In code: `utils/motion.ts`.
2. **Stagger.** 30 ms apart (`--stagger`), at most 6 steps, so a long list isn't slow.
3. **Buttons give.** `utils/press.ts` does this for every button, link and tappable card.
4. **200 to 300 ms.** `--duration`, `--move`, `--slow`. Small answers to a finger may be shorter.
5. **From where you tapped.** Menus open from their button. Dialogs grow out of the tapped spot (`--from`, set in `Modal.tsx`) and go back into it.

Exceptions: a spinner turns evenly, a skeleton shimmers, confetti falls slowly, cards shake while being rearranged, and anything dragged follows the finger. With reduced motion on, things only fade.
