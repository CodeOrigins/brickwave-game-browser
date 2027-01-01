# Working on Brickwave

[Architecture](architecture.md) | [Components](components.md) | [Testing](testing.md)

## Launch and inspect

Double-click [app\core\index.html](../../core/index.html) for the player
or [app\develop\index.html](../index.html) for development. Keep `core`
beside `develop`. No build or server is needed. Use Options before serving,
then Launch to play the campaign on either page. For the actual player
rules use **Help**, not the Lab instructions.

On the local **development** page only:

1. At the opening serve, press `3` to preview Nightfall (`1` and `2`
   select the other boards). Even `1` is unranked. The
   [preview handler](../previews/boards.js) ignores digits during play.
2. Before serving, press `L` or click the flask. Search `bricks descend`.
   Click **Descending Bricks**, or use Down to move from search into
   the tree and Enter to select. Left/Right collapse or expand groups.
   Escape clears a nonempty search; typing there is not a game shortcut.
3. Pick another drill, for example **Courier Parcel**. **Collapse**
   hides the panel, not the drill. Serve on the court. A collapsed
   panel allows mouse lock; `P` releases it so the flask works again.
   Use Repeat/Retry after a result, or `R` outside search to reset.
4. **Exit Lab** or `L` outside search returns to the saved preview or
   campaign. From a later-board preview confirm **Restart** to get back
   to the normal first serve. From a board-one preview, pause after
   serving to get Restart. Play again after a terminal preview also
   returns to the campaign.

[Trial rules](../lab/games.js), the [catalog and selection](../lab/panel.js)
and [proposal feedback](../lab/feedback.js) stay in development. Reset
creates a fresh trial; collapsing must not. Leave proposal-only rules
such as Cash Out out of the normal point awards.

## Where to make a change

**New board, existing rules.** Edit [CAMPAIGN_BOARDS](../../core/content/levels/campaign.js).
Rows use `.` for space, `#` for an ordinary brick, `2` for armor, `T`
for a paired teleporter and `w` for a fixed Wide drop. Read `TYPES`,
`FIXED` and `makeBricks` in [bricks.js](../../core/logic/mechanics/bricks.js)
for the full vocabulary and validation. Coordinates are zero-based.
For example, change Nightfall's `descending` entries to change the starting
cells; use live, stationary breakables with clear lanes. Check the preview
and both difficulties. No style edit is needed. Keep player descriptions
of board order and approved campaign expectations current.

**New behaviour.** Change the appropriate [mechanic](../../core/logic/mechanics)
and use the existing collision and cue paths. For a pickup, check
eligibility, its affected object, replacement and cleanup in
[effects.js](../../core/logic/mechanics/effects.js). If it needs a new
indicator or cue, wire the [HUD](../../core/interface/display/hud.js),
all four styles and the [guide](../../core/content/docs/guide.js). Do not
hard-code a board name into the mechanic.

**Different reward.** For a change in points per paid layer use
[`scoreLayer`](../../core/logic/scoring/points.js), not the armor drawing,
hit geometry or local table. Exercise [the two-hit example](interactions.md#reproduce-the-two-hits)
and repeat hits after regeneration or a rebuild. Update the player rule.

**New look.** Follow [one change through the player](interactions.md#follow-a-style-change).
Supply the material painters to [courtArt](../../core/interface/display/sprites.js),
animation and cue contracts as in [Modern](../../core/styles/modern), and
`theme.css` with relative artwork. Keep sizes, gaps and targets in the
shared interface. Draw shadows separately; do not change the play plane.
Add its inputs to **both** pages and register `{ art, motion, cues }` in
[main.js](../../core/main.js). Add the Options choice in
[menus.js](../../core/interface/menus/menus.js), check guide examples,
Lab feedback, [browser identifiers](../../../tests/browser/chrome.mjs),
expected image requests and [build inclusion](../tools/build/build.mjs).
Do not edit levels or draw from `game.random`. Exercise unchanged play
with sound off and reduced motion as well as normal output.

**Pinball and Industrial paintings.** [finishes.py](../tools/assets/finishes.py)
uses Python and Pillow with a fixed random seed. From the project root,
`python .\app\develop\tools\assets\finishes.py` regenerates `walnut.png`
and `lacquer.png` under `realistic\backgrounds`, `workshop.png` and
`glass.png` under `tech-noir\backgrounds`. `skyline` paints the lattice
tower and works behind `wet_glass`; riveted `braces` are on the room
side. No rain sprites or game timers are involved. It writes directly to the
player. For a comparison run the complete script once in a new in-project
scratch mirror of `app\develop\tools\assets`; it creates the corresponding
`app\core\styles` outputs. Keep the PNGs, not the generator, in the player.

**Generated Retro art.** [paint.py](../tools/assets/paint.py) writes
`dusk.png` and `lake.png` in [backgrounds](../../core/styles/retro/backgrounds).
[lettering.py](../tools/assets/lettering.py) writes
[wave.woff](../../core/styles/retro/fonts/wave.woff). They resolve destinations
from the script file. When comparing, run them in a fresh mirror with the
same relative paths, not over the accepted assets. See [testing](testing.md).
