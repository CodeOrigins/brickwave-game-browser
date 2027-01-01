# Components and state

[Architecture](architecture.md) | [Follow a hit](interactions.md) | [Extend a component](development.md)

## Simulation

One [`Game`](../../core/logic/engine/game.js) instance holds a run's state.
The constructor takes `cue`, `random` and `boards`; only the callback is
required. `Object.assign(Game.prototype, ...)` installs the method groups
below once. Inside each method `this` is the current game, not a second
copy of its balls, bricks or timers. Lab subclasses can override methods
and call `super`.

| Owner | Inputs, decisions and outputs |
| --- | --- |
| [Board data](../../core/content/levels/campaign.js) | `CAMPAIGN_BOARDS` describes rows, starting cells, ghosts, motion and abilities. Nightfall marks row 6, columns 4 and 6 for descent; it contains no movement code. |
| [Engine](../../core/logic/engine/game.js) | Owns the current phase, `action`, `pause`, `advance`, the substep clock and `rallyEnd` snapshots. Coordinates the other methods; no browser clock or DOM. |
| [Physics](../../core/logic/physics/motion.js) | Court geometry, aim, pace, moving faces, trajectories and contacts. `moveBricks` returns the time to advance; `hitBricks` chooses the closing face and delegates effects to `strikeBrick`. `hitPaddle` calls `onReturn` only on contact. |
| [Brick mechanics](../../core/logic/mechanics/bricks.js) | `makeBricks` decodes and validates the layout. `advanceDescent` moves surviving markers one row per return and reports a breach. `damage` handles layers, chains, shards and first-break drops; it calls scoring and progression. |
| [Effect mechanics](../../core/logic/mechanics/effects.js) | `roll` consumes the game's draws. `collect`, `replaceEffect` and `endEffect` manage catches, timers and charges by `EFFECT_OBJECTS`. Also owns abilities, ghost hits, door intent, escape and delivery. |
| [Progression](../../core/logic/progression/campaign.js) | `restart`, `load` and `ready` prepare the next serve. `pendingClear` and `checkShardClear` account for possible rebuilds. `finish` spends lives, advances the board or commits a terminal state, then emits the outcome. |
| [Scoring](../../core/logic/scoring/points.js) | Receives the struck layer, first-break status, hazard status or delivery. Updates `score` and the regenerating-layer payment flag; returns the delivery bonus for display. No knowledge of names, ranks or storage. |

## Browser

| Owner | Inputs, decisions and outputs |
| --- | --- |
| [Startup](../../core/main.js) | Owns `campaign`, the active `game`, `styles`, `display` and `sound`. `showGame` clears stale input, capture and presentation. `frame` connects the browser clock to the simulation and screen. |
| [Controls](../../core/interface/controls/controls.js) | Keys, pointer events, focus and visibility become actions, direction or target. Tracks both requested and acknowledged capture. `controlschange` notifies observers without knowing about the Lab. |
| [Touch](../../core/interface/controls/touch.js) | Handheld input eligibility and confirmation, one relative steering ID, and independent validated action taps. Routes input through Controls and does not own game rules. |
| [Menus](../../core/interface/menus/menus.js) | Dialog guards, Restart confirmation and Options. Selecting Style or Difficulty saves the pair as `{ style, mode }` under `brickwave.options.v1`. `readOptions` validates both against the available buttons. Invalid data leaves the defaults until the player chooses again; a failed save leaves the choice active for this page. Dialog opening releases capture and resets input. |
| [Screen](../../core/interface/display/screen.js), [layout](../../core/interface/display/layout.css) and [HUD](../../core/interface/display/hud.js) | Shared markup, responsive court, prompts, score, lives and abilities. Builds Falling from uncaught drops; Active uses remaining time, charges or split state. |
| [Sprite compositor](../../core/interface/display/sprites.js) | `courtArt` places tiles, badges and paddles at game coordinates, masks balls and ghosts to the physics radii, and paints shared effect marks, doors and weapons. Caches static surfaces by material state, not burn or repair time. |
| [Court](../../core/interface/display/display.js) and [sound](../../core/interface/sound.js) | `Display.impact` records transients or the outgoing scene; `draw` uses the chosen sprites and motion. `Sound.present` limits repeated transients per frame; `playCue` synthesizes the selected notes. |
| [Guide content](../../core/content/docs/guide.js) and [Help](../../core/interface/help/help.js) | Card groups, labels and example data feed topic navigation, canvases and visible animations. The HUD also reads `POWER_NAMES`. |
| [Rankings](../../core/interface/high-scores/rankings.js) and [storage](../../core/interface/high-scores/storage.js) | The optional name and finished campaign result use `brickwave.user-name.v1` and `brickwave.scores.v1`. Save once, only for `game === campaign` when finished. Top ten per mode, earlier ties first. Invalid data is not overwritten. |

Each style supplies [sprites](../../core/styles/retro/sprites/objects.js),
[motion and effects](../../core/styles/retro/animations/motion.js),
[cue definitions](../../core/styles/retro/sounds/cues.js) and
[theme](../../core/styles/retro/theme.css). [Modern](../../core/styles/modern),
[Pinball](../../core/styles/realistic) and [Industrial](../../core/styles/tech-noir)
implement the same contract. The last two share `mechanicalMotion` for
the five outgoing scenes, with separate painters for breakage, reveals,
burns and impacts. CSS resolves scenery and fonts relative to its own
file, not the launcher. The `realistic` and `tech-noir` IDs are stored
values, not labels. Keep them stable across Options, CSS, script bindings,
Lab and packaging so both first-release choices still load.

Bank entries are lists of `[delay, duration, initialHz, finalHz, waveform,
gain, attack?, glide?]` in seconds and Hz. `noise` uses a separately
seeded buffer per context and a band-pass filter; other notes use
oscillators. The live master is independent of the disposable cue
channel, so a switch can retire even future notes without changing mute.
The [Industrial bank](../../core/styles/tech-noir/sounds/cues.js) combines
short `girder` strikes, a `piston` thump, filtered `steamJet` noise,
`coil` snaps and detuned `plantHorn` signals. [Lab](../lab/feedback.js)
uses the same voices for its four proposal cues. These are individual
game events, not a continuous machinery loop.

## Development only

[Board shortcuts](../previews/boards.js) use another `Game` with independent
draws. The [panel](../lab/panel.js) saves `returnGame`, selects a
[trial](../lab/games.js), supplies prompts, [overlay and extra cues](../lab/feedback.js)
and restores the saved instance on exit. The selected look, sound setting
and difficulty belong to the shared experience, not a private copy of the UI.
