# Testing Brickwave

[Architecture](architecture.md) | [Development](development.md) | [Hit trace](interactions.md) | [Packaging](packaging.md)

Use PowerShell 7 (`pwsh`) from the Brickwave project root. The game needs only a browser.
For checks use Node 24 and desktop Chrome (verified with Node 24.22.3
and Chrome 159). No npm install is needed for source checks. The [browser harness](../../../tests/browser/chrome.mjs)
looks for Chrome in the standard Windows and macOS install locations and
for Chrome or Chromium on the Linux `PATH`. Set `$env:CHROME_PATH` to the
executable if it is elsewhere. Only the
[art generators](development.md#where-to-make-a-change) require Python
with Pillow (`paint.py`, `finishes.py`) or fontTools (`lettering.py`).

## Units and browser journeys

Use a **fresh** output directory per attempt. Stop on a nonzero exit
and keep the failed attempt's output for diagnosis.

```powershell
node --test ./tests/unit/game.test.cjs ./tests/unit/lab.test.cjs ./tests/unit/scores.test.cjs
$out = Join-Path '.scratch' ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$looks = 'retro','modern','pinball','industrial'
$modes = 'relaxed','arcade'
foreach ($entry in 'core','develop') {
  $env:BRICKWAVE_ENTRY = $entry
  $p = "$out/$entry"
  foreach ($look in $looks) {
    foreach ($mode in $modes) {
      foreach ($task in 'controls','tour') {
        node ./tests/browser/playtest.mjs $task $mode "$p/$task-$look-$mode" $look
        if ($LASTEXITCODE) { throw "$entry $task $look $mode" }
      }
      node ./tests/browser/restart.mjs "$p/restart-$look-$mode" $look $mode
      if ($LASTEXITCODE) { throw "$entry restart $look $mode" }
    }
    foreach ($task in 'mouse','scenes','encounters','outcomes') {
      node "./tests/browser/$task.mjs" "$p/$task-$look" $look
      if ($LASTEXITCODE) { throw "$entry $task $look" }
    }
  }
  foreach ($task in 'player','geometry','materials') {
    node "./tests/browser/$task.mjs" "$p/$task"
    if ($LASTEXITCODE) { throw "$entry $task" }
  }
}
$env:BRICKWAVE_ENTRY = 'develop'
$p = "$out/develop"
node ./tests/browser/catalog.mjs "$p/catalog"
node ./tests/browser/preview.mjs "$p/preview"
foreach ($mode in $modes) {
  node ./tests/browser/lab-parity.mjs "$p/lab-parity-$mode" $mode
  if ($LASTEXITCODE) { throw "Lab replay $mode" }
  foreach ($look in $looks) {
    node ./tests/browser/lab.mjs "$p/lab-$look-$mode" $look $mode
    if ($LASTEXITCODE) { throw "Lab $look $mode" }
  }
}
```

The IDs `pinball` and `industrial` select **Pinball** and **Industrial**.
Saved choices using the former `realistic` and `tech-noir` IDs are converted on load.
`node ./tests/browser/style-id-migration.mjs` verifies this migration in a
fresh offline browser profile for the selected launcher.
The harness launches headless Chrome with a disposable profile, disables
networking before `file:` navigation and mutes the device, not the audio
graph. `develop` is the default. Leave `BRICKWAVE_GAME_DIR` unset for
source checks. The selectors check the actual art, motion, cue bank and
mode. A staged approach is not a real-time tour. Run parity and sound
as described in the sections below.

[Player menus and preferences](../../../tests/browser/player.mjs) switches through all looks by
keyboard and mouse, reloads during play and checks the selected buttons,
bank, exact user-facing names, saved IDs and fresh campaign. It also covers malformed and obsolete options,
denied writes, recovery, reopening the same file and observing a different
source URL in the same disposable profile. File storage sharing is not portable.
Scores should open on the restored difficulty; changing the ranking filter
does not select a new game difficulty.

## Localization

Run the [catalog and source-review checks](localization.md) first. Use
fresh evidence directories for both entries:

```powershell
foreach ($entry in 'core','develop') {
  $env:BRICKWAVE_ENTRY = $entry
  node ./tests/browser/localization.mjs "$out/$entry-languages" journey
  node ./tests/browser/localization.mjs "$out/$entry-language-layout" matrix
}
```

The journey distinguishes keyboard, mouse and emulated touch choice from
the 22-option Apply and illustrated Help fixtures. It covers default,
reopen, invalid and unavailable preferences, sorting, paused state, ranks
and deliberate missing-entry fallback. The matrix compares the same
busy court, pause and outcome targets in every locale, look and mode
at wide, mid-width and compact desktop and portrait sizes. Inspect
representative captures, including scripts and long labels. Neither
matrix rows nor programmatic failure fixtures are playthroughs,
physical-device tests or native-speaker review.

## Portrait touch

```powershell
$env:BRICKWAVE_ENTRY = 'core'
node ./tests/browser/touch.mjs "$out/touch-core"
$env:BRICKWAVE_ENTRY = 'develop'
node ./tests/browser/touch.mjs "$out/touch-develop"
node ./tests/browser/lab-touch.mjs "$out/lab-touch"
```

[Touch](../../../tests/browser/touch.mjs) sends browser touch events into
the offline page. It separates ordinary launches from staged ball
approaches and tests relative motion, two fingers, canceled gestures,
scrollable Help, touch actions, dialog focus and same-file reopen.
The two-contact check uses real emulated touch starts and moves, then
dispatches one pointer release explicitly to keep steering active.
It compares all four looks and both difficulties. The input matrix
includes normal and narrow desktop, a touchscreen laptop, portrait and
landscape, keyboard input, and a simulated fine-pointer report alongside
browser-generated mouse input. It checks row order, compact and tall
viewports, and stable positions during gameplay and panel scrolling.
[Lab touch](../../../tests/browser/lab-touch.mjs) sends mouse drags and
clicks to the preview, including both abilities, restart confirmation,
and the return to desktop pointer capture. OSK viewport, blur and visibility are
fixtures; none of these tests attaches real hardware or measures thumb
comfort, browser chrome, or system gestures on an actual phone.

## Parity before and after

Use a fresh baseline **before** editing. Save both modes and the original
signals separately for each entry. For example, with `$out` from above:

```powershell
foreach ($entry in 'core','develop') {
  $env:BRICKWAVE_ENTRY = $entry
  $before = "$out/before/$entry"
  foreach ($mode in $modes) {
    node ./tests/browser/parity.mjs "$before/parity-$mode" $mode
  }
  node ./tests/browser/signals.mjs "$before/signals"
  node ./tests/browser/relief.mjs "$before/relief"
}
```

[Parity](../../../tests/browser/parity.mjs) replays the same inputs,
40 ms clock and seeded draws across looks, including muted/reduced play.
It compares victory, three misses through loss, restarts, the campaign
after shortcut visits and an independent Beacon layout. When comparing
with a two-style source baseline, both old traces must still match;
new styles follow Retro's exact commands. A package baseline needs all four.
Beacon is a fixture, not the development Lab. [Lab parity](../../../tests/browser/lab-parity.mjs)
uses 20 ms steps.

## Presentation and sound

[Geometry](../../../tests/browser/geometry.mjs) compares real CSS bounds
and pointer positions at 1440x900, 800x600 and 320x620. It checks every
row of isolated solid paint (alpha at least 128) and probes exact contact
versus a one-unit gap. Inspect the actual scene images too: a faint shadow
can still be misleading. [Relief](../../../tests/browser/relief.mjs)
stages Nightfall in Relaxed, serves with Space and holds Left in 20 ms
steps. Compare the same 320 and 640 ms frames, including the ball, both
ghosts and the paddle. It checks saved values, game state, directional
edge lighting and shadow falloff on neutral grey. On 0.14.0 it writes
the comparison files before failing the missing-shadow assertion.
[Materials](../../../tests/browser/materials.mjs)
records five real rendered frames per staged event with matching game
state and cue data. [Outcomes](../../../tests/browser/outcomes.mjs)
checks uninterrupted, reduced and skipped sequences, including escape
and the late frame after a pre-paint skip. Its repeated canvas reads
use a consistent readback backend from the first frame, so switching
backends cannot look like a late reset in the strict pixel comparison.

Pass a pre-edit geometry output directory as the second argument to
require an exact desktop match, including any known findings in that
reference. Without it, every contact-extent assertion must pass.

**After** editing, use the matching baseline and the same `$out`:

```powershell
foreach ($entry in 'core','develop') {
  $env:BRICKWAVE_ENTRY = $entry
  $p = "$out/$entry"
  $before = "$out/before/$entry"
  node ./tests/browser/relief.mjs "$p/relief" "$before/relief"
  if ($LASTEXITCODE) { throw "$entry relief" }
  foreach ($mode in $modes) {
    node ./tests/browser/parity.mjs "$p/parity-$mode" $mode "$before/parity-$mode"
    if ($LASTEXITCODE) { throw "$entry replay $mode" }
  }
  node ./tests/browser/signals.mjs "$p/signals" "$before/signals"
  if ($LASTEXITCODE) { throw "$entry signals" }
}
$env:BRICKWAVE_ENTRY = 'develop'
$s = "$out/develop/signals"
node ./tests/browser/audio.mjs "$out/develop/audio" "$s/retro" "$s/modern" "$s/pinball" "$s/industrial"
```

[Signals](../../../tests/browser/signals.mjs) renders each selected bank
through `Sound.play` at 24 kHz. Compare original samples, the rapid mix
and the `contacts.wav` sequence listed in `signals.json`. Only when
comparing **0.14.1 source against the 0.14.0 bank**, append
`--industrial-update` to the two-argument signals command. This requires
a different first 100 ms for every Industrial cue and the burst while
still checking the other three banks for unchanged samples. Never use
it for same-bank runs or package checks. [Audio](../../../tests/browser/audio.mjs)
needs development signals for the extra Lab voices. It taps the live
master, aligns attacks and compares all four alternatives. On the cold
serve it verifies play, then presses P before waiting for the device
clock. This keeps a real Arcade brick out of the launch sample without
stopping audio or extending the 30-frame observation. Mixed hits,
burns and rate-sensitive material voices use device-rate references.
Check mute, switched and skipped tails separately from the simulated
device failures. Matching event names alone do not verify samples;
analyser measurements are not a listening test.

## Distribution checks

These checks cover the standalone game build. They are separate from
routine source development, which needs no package build or npm install.
Gameplay tours, localization, relief, both parity checks, offline signals,
and touch share a pool of eight workers by default. Pass
`-BrowserWorkers <count>` to `test-brickwave-source.ps1`,
`prepare-brickwave-source.ps1` or `prepare-brickwave-dist.ps1` to change
this, or `-BrowserWorkers 1` for fully serial runs. When running the regression script
directly, use `--browser-workers <count>`.
Overlapping browser work delays the live audio clock, so parallel tours
skip only the wall-clock silence check (`--skip-wall-clock-quiet`). They keep the device-clock
silence check. Portable and the eight controls checks measure live audio
timing, so they run alone after the pool finishes. Geometry runs in the pool;
its fixed shard-mask mismatch was traced to an antialiased game-rendering
corner and corrected without weakening the assertion.

The [build command](packaging.md) already verifies checksums and offline
smoke play for the built folder. With those same dependencies installed,
run the following for deeper verification. Choose a fresh evidence path,
and do not rebuild while checks run. Overlapping browser batches can delay
the live audio clock.

```powershell
node --test ./tests/unit/distribution.test.mjs
node ./tests/browser/package-regression.mjs "$out/package-folder" "$out/core"
```

The built folder is used for the language journey and all
illustrated Help, trusted tours and controls in all eight style/difficulty
combinations, geometry, Nightfall relief, deterministic campaign parity,
sound signals, same-file reopen, score persistence and emulated portrait
touch. The last argument is the post-edit core baseline directory
containing `geometry`, `parity-relaxed`, `parity-arcade`, `relief` and
`signals`. Omit it only for a standalone run without source-to-package
comparisons. Inspect `matrix.json`, individual logs and screenshots;
live browser play and deterministic fixtures are reported separately.

## Test the game in isolation

To test the unbuilt game away from its source, create a **new** writable
system temporary directory outside the project. Copy only the regular
`core` tree, not links, developer files, profiles or test output. Keep
`$out` in the project.

```powershell
$name = 'brickwave-' + [guid]::NewGuid().ToString('N')
$temp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) $name) -ErrorAction Stop
$copy = Join-Path $temp.FullName 'core'
Copy-Item -LiteralPath ./app/core -Destination $copy -Recurse -ErrorAction Stop
node ./tests/browser/portable.mjs "$out/isolated" $copy
```

[Portable](../../../tests/browser/portable.mjs) checks the files against
source, opens **the copy**, verifies completed local responses, tries
all four looks and reopens the same file in the same profile. The simulated
storage-denial and pickup examples use separate profiles. Inspect
`portable.json` and the screenshots. Afterward remove only the new copy
and its temporary directory, including after a failure. If permission is
denied, report the gap; an in-tree launch is not a substitute.
The distribution matrix reuses this browser journey in `--runtime` mode,
after verifying the distinct minified payload against its own manifest.

## Diagnosing failures

- **Blank screen or missing art:** check the first script error, deferred
  order in both entries and CSS-relative URLs. Switch looks to trigger
  late loads. Do not disable file security.
- **Unexpected movement or stalled input:** inspect the active element,
  open dialog and `document.pointerLockElement` alongside `capture`.
  Wait for both a real grant and `locked`; a closed dialog may still own
  focus. Separate simulated denial from a failed trusted click.
- **Trace divergence:** compare the first differing step's input, draw,
  cue and state, not just the final points. Check the same seed and layout,
  then the [contact order](interactions.md#follow-one-contact). For an
  intentional rule change document which expectation changed.
- **Storage or sound:** use synthetic names and fresh profiles; never
  clear a personal profile. Check the exact file path and visible error.
  Separate scheduled notes, rendered PCM, live analyser output and listening.
