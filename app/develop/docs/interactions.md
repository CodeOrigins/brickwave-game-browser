# Startup, a Style change and a brick hit

[Architecture](architecture.md) | [Component owners](components.md) | [Testing](testing.md)

## Startup

1. The [game](../../core/index.html) or [development page](../index.html)
   loads stylesheets and runs deferred classic scripts in document order.
   Content and the rule groups precede the [Game class](../../core/logic/engine/game.js).
2. [Screen](../../core/interface/display/screen.js) inserts the court and
   menu buttons. Dialog owners insert their markup and bind listeners.
   The name is read from local storage. All four styles define their drawing,
   motion and sound objects before [main.js](../../core/main.js) uses them.
3. `new Game(present)` calls `restart`, `load` and `ready`. Startup reads
   [Options](components.md#browser), applies the saved difficulty and calls
   `selectStyle` to connect the theme, icons, canvas and bank. Without valid
   preferences it starts in Retro / Relaxed. Reloading never resumes a rally.
   `updatePanel` fills the HUD and reflects the choices;
   `requestAnimationFrame(frame)` starts the loop, not the serve.
4. Only the development page then installs previews and the Lab. On
   either entry a trusted Launch click can unlock sound and request mouse
   capture. [Controls](../../core/interface/controls/controls.js) call `action`;
   the game aims the ball and emits `launch`.

## Follow touch input

1. After `updatePanel` paints the waiting game, [Touch](../../core/interface/controls/touch.js)
   checks handheld platform hints, touch and coarse-pointer capability,
   screen portrait orientation, and the absence of a reported fine/hover
   pointer. It asks whether a mouse, trackpad or physical keyboard is
   connected before exposing the controls. Browsers cannot enumerate idle
   keyboards; some do not report secondary pointers reliably either. A
   trusted mouse pointer or a named key outside text entry vetoes touch
   mode for the page. Reopening the file asks again. On-screen name entry
   does not select an input mode; screen orientation takes precedence
   over the shape of the remaining viewport.
2. `body[data-input="touch"]` selects the [shared portrait layout](../../core/interface/display/touch.css).
   Fixed rows hold the ability buttons, action buttons and the bottom strip.
   The side-by-side Falling and Active panels use the remaining space with
   scrollable lists. The rows stay put at a given viewport between serves,
   during rallies, when paused and on results. The small-viewport height
   reserves room for browser chrome rather than moving targets when it hides.
   The strip captures one pointer ID, records the starting X without moving
   the paddle, and passes deltas to the same `steerRelative` helper as
   locked mouse movement. It cancels the pending target on lift, cancel
   or capture loss. A phase change, dialog or focus loss also resets
   pending input. Rotation or detected external input leaves touch mode
   and pauses a playing rally; returning never resumes.
3. A second pointer can tap a button without releasing steering. A
   press must start on an enabled button, stay in it and release there
   without a drag. `act`, `togglePause` and `useAbility` route into the
   same `Game` methods as desktop Space, P, X and C; Restart uses the
   same confirmation. The [HUD](../../core/interface/display/hud.js)
   reads readiness from the game and `effects.js` predicates, including
   shutter blocking and laser cooldown. No style changes button positions,
   eligibility or game rules. Touch-only English copy and illustrations
   live alongside the desktop [Help content](../../core/content/docs/guide.js).
4. From the offline development entry, open **Gameplay Lab**, enable
   **Touch Controls**, then choose a trial and collapse the panel. This
   selects a phone-width preview of the same layout. Drag the bottom
   strip with the primary mouse button and click the actions. No pointer
   lock is needed. **Restart** confirms a reset of the current trial.
   The [Lab](../lab/panel.js) selects the preview pointer only while the
   toggle is on. Exit Lab or reload to return to automatic detection;
   the toggle is neither persisted nor packaged with the game.

## Follow a Style change

1. Before serving, use **Options**, then Tab to **Industrial** and press
   Space. [Menus](../../core/interface/menus/menus.js) checks
   `game.canChooseMode`. The `data-style="industrial"` button calls
   `selectStyle`, not `game.action`. The listener saves Style and Difficulty
   together and calls `updatePanel`; the name has its own storage key.
   The visible labels come from the buttons. `industrial` and `pinball`
   are saved in `brickwave.options.v1`; former `tech-noir` and
   `realistic` values are converted on load.
2. [Startup](../../core/main.js) sets `body.dataset.look` for the
   [theme](../../core/styles/industrial/theme.css). The `styles` entry
   assigns `INDUSTRIAL`, `INDUSTRIAL_MOTION` and `INDUSTRIAL_CUES` to
   `display.art`, `display.motion` and `sound.cues`. It updates the control
   icons and calls `clearPresentation` to retire old notes, clear trails
   and draw immediately. No game reset, audio unlock or mute toggle.
3. [Shared layout](../../core/interface/display/layout.css) sets the
   cabinet inset, arena and control bounds. Input maps the arena rectangle
   back to the 640-unit court. [courtArt](../../core/interface/display/sprites.js)
   puts the [relay finish](../../core/styles/industrial/sprites/objects.js)
   on each 48 by 24 face and masks the ball to radius 8. The sealed
   shutter's extra seam is painted by `Display.drawTile`. `drawBricks`
   casts all brick shadows before painting any faces. The compositor
   also casts the paddle, ghost and ball shadows. Only their shadows
   snap to whole pixels; the pieces retain their actual coordinates.
   Help reuses these painters instead of storing separate screenshots.
4. Close Options and click **Launch**. `action` emits `launch` through
   `present`. `Display.impact` clears the last outcome; `Display.draw`
   uses the selected material and [motion](../../core/styles/industrial/animations/motion.js).
   `Sound.present` calls `play` and [playCue](../../core/interface/sound.js)
   for the selected [Industrial bank](../../core/styles/industrial/sounds/cues.js)
   if enabled and available. [Lab](../lab/panel.js) adds only its proposal
   voices while active. Compare the [geometry and sound checks](testing.md#presentation-and-sound)
   after switching back.

## Follow one contact

This is the ordinary, non-piercing path with no active pickup. Arrows
here describe calls and events, not imports.

```text
frame -> advanceWithInput -> Game.advance -> moveBall -> hitBricks
                                                            |
                                        closing face? -> rebound
                                                            |
                                    strikeBrick -> damage -> strike
                                                /                    \
                                  scoreLayer, HP falls         remove last layer
                                   brick survives             scoreBreak, cue brick
                                        |                     pendingClear, roll drop
                                     cue armor                         |
                                        |                 finish(clear) if no targets
                                        |                 or pending repairs remain
                                        |                              |
                                        |                   load next -> cue clear
                                        v                              v
                      present -> Display.impact + Sound.present
                      frame   -> HUD update + Display.draw
```

1. `frame` caps elapsed time at 0.1 s. The engine subdivides it, moving
   faces up to contact, then steering the paddle, ticking effects and
   processing drops, shards, shots and balls. Paused frames do not advance play.
2. [Physics](../../core/logic/physics/motion.js) clamps the ball center to the
   rectangle, checks radius and relative approach, and reflects only on
   a closing axis. It skips a restored overlapping brick until the ball
   has left it. A one-hit Pierce break skips the rebound; armor does not.
3. [Brick rules](../../core/logic/mechanics/bricks.js) decide between solid,
   ignition, explosive impact and ordinary damage. With two HP,
   [scoreLayer](../../core/logic/scoring/points.js) awards 50 on the first
   hit, HP drops to one, `armor` fires and the ball returns. No removal,
   drop roll, clear or ranking write occurs.
4. The next ordinary hit removes the brick. `scoreBreak` awards 100 on
   its first break, then `brick` fires. With no other targets,
   [pendingClear](../../core/logic/progression/campaign.js) remembers the
   struck brick and captures the outgoing rally unless a shard could
   rebuild it. First-break drops still resolve: fixed first, otherwise
   Mystery or a chance draw, then [weighted selection](../../core/logic/mechanics/effects.js)
   if needed. Chains finish before `finish('clear', ending)`.
5. `finish` loads the next board ready to serve **before** emitting `clear`
   with the old scene. On the final board it commits `won` and emits `win`
   instead. With targets left, play continues. With shards pending,
   `checkShardClear` rechecks after they resolve. Destruction takes priority
   over a last-ball miss, which precedes passage resolution.
6. Each cue reaches `present` immediately. [Display](../../core/interface/display/display.js)
   can replace sparks with an outcome snapshot; [Sound](../../core/interface/sound.js)
   schedules the selected bank if available and enabled. Back in `frame`,
   the [HUD](../../core/interface/display/hud.js) shows the committed score
   and phase. [Rankings](../../core/interface/high-scores/rankings.js) only
   record a finished campaign. Neither a note nor an animation must finish
   before another serve.

## Reproduce the two hits

Run from the project root in PowerShell with Node. This isolates First
Light's armor at row 2, column 2. It stages the approaches, not the
contacts or decisions. A constant 0.5 draw avoids a random pickup.

```powershell
@'
const { Game, BRICK_W, BRICK_H, RADIUS } = require('./app/core/logic/engine/game.js');
const game = new Game(name => console.log(name, game.score, game.phase, game.level), () => .5);
game.action();
const brick = game.bricks.find(b => b.row === 2 && b.col === 2);
game.bricks = [brick];
for (let hit = 0; hit < 2; hit++) {
  Object.assign(game.ball, { x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H + RADIUS + 1,
    vx: 0, vy: -game.speed });
  game.advance(.004);
}
'@ | node
```

Expect `launch 0 playing 0`, `armor 50 playing 0`, `brick 150 playing 0`,
then `clear 150 ready 1`. Levels are zero-based here. This exercises the
simulation and callback, not pixels or audio.
