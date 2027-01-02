# Build the offline game

[Architecture](architecture.md) | [Testing](testing.md)

Use Windows PowerShell at the Brickwave project root in a Git working
tree. Install Node.js 24 with npm, Git and desktop Chrome. The checks use
the [same Chrome path](testing.md) as the existing browser tests. They need
write access to the project and a new directory in system temporary storage
outside the project. They do not touch your normal browser profile.

Install the locked build dependencies once (or after a lockfile change).
This step may use the npm registry; building and playing do not.

```powershell
npm ci --prefix .\app\develop\tools\build --cache .\.scratch\brickwave-build-npm-cache --no-audit --no-fund
```

Then run **one command** from the Brickwave root:

```powershell
node .\app\develop\tools\build\build.mjs
```

Set the game version in `app\core\version.js` by editing the `gameVersion`
declaration. Both launchers, the build and release checks read this value.
The standalone game loads it locally from `app\core`.
On exit `0`, open `dist\<version>\brickwave\index.html` directly. Keep the
assets beside it. The game needs no Node, Chrome, build, server or
connection to play. Choose **Options > Language > Apply** for any of 22 languages;
in-game **Help** explains the controls and rules in the chosen language. Lab and
board previews are only available from the development source entry.
Settings and scores may be separate at different `file:` locations or
in different browser profiles; a saved rally does not travel with the game.

The command selects the game entry, shared runtime scripts and styles,
campaign, language catalogs and illustrated Help, theme PNGs and Retro WOFF
from `app\core`, plus any root `LICENSE`, `LICENCE`, `COPYING` or `NOTICE`
files (plain, TXT, Markdown
or HTML). It leaves editable background SVGs, development code, tests
and private data out. It minifies HTML, CSS and classic JavaScript
without bundling or renaming the shared script bindings. Asset and notice
bytes are copied unchanged. `dist\<version>\manifest.json` stays **outside**
the game folder: it records the Git revision, dirty build inputs, input
hashes, comparable byte counts and SHA-256 for each game file.

On every build the command compares the generated folder's exact paths
and bytes against its manifest, then starts it from `file:` in a fresh
Chrome profile. Networking is disabled before navigation, and the checks
verify completed game requests, all four art/motion/bank combinations,
illustrated Help for all 22 languages and keyboard startup. The temporary
browser profile is removed afterward. [Distribution checks](testing.md#distribution-checks) exercise
both difficulties, sounds, complete desktop tours and emulated touch, not
just the desktop startup smoke check.

Failures return nonzero. A rerun replaces only a version directory
matching its prior manifest; unrelated versions are not cleaned. Extra,
missing or changed files in that version cause a refusal rather than
being silently deleted or carried into a new package. Move an unexpected
version directory aside yourself before rebuilding if you want to keep
it. A failed smoke check restores the previous verified version when
present, rather than reporting that version as a new build. A verified
folder with the legacy name `player` is replaced by `brickwave` on the
next successful build of that version. Do not run
two builds of the same version at once. If interrupted, inspect the
version-specific lock and staging directory before removing anything;
the staging directory can contain the previous verified version.

The source launch paths are unchanged: open the [game](../../core/index.html)
or [development](../index.html) entry without the build tools.
`dist` is Git-ignored and local; this command does not publish or deploy.
