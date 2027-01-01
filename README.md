# Brickwave

An offline browser brick-breaker with four visual and sound styles,
two difficulty modes and 22 interface languages. Styles change the look
and sound, not the rules of the game.

This repository contains readable game source, the developer Lab, asset
generators, build tools and tests. It is not the hosted player's deployment
repository.

## Play locally

Download or clone the repository, keep its folder structure intact, and
open `app/core/index.html` in a desktop browser. No build, server, account
or internet connection is required.

Use **Options** to choose language, style and difficulty. In-game **Help**
explains controls, campaign rules and scoring. Browser profiles and local
file locations can have separate saved settings and scores.

## Develop

Open `app/develop/index.html` for the same game with development-only tools:
press `L` to open the Lab and use `1`-`3` for board previews before serving.
The standalone player does not include those tools.

| Path | Contents |
| --- | --- |
| `app/core/` | Player entry, shared gameplay, interface, styles and runtime assets. |
| `app/develop/` | Development entry, Lab, previews, developer documentation and tools. |
| `tests/unit/` | Unit tests. |
| `tests/browser/` | Browser regression checks. |
| `dist/` | Git-ignored local build output, not source. |

Start with the [developer guide](app/develop/docs/development.md) and
[architecture](app/develop/docs/architecture.md). Keep gameplay independent
of presentation: a style must not change simulation outcomes.

## Test and build

Playing from source needs no toolchain. Building and running the full checks
requires Node.js 24 or newer, npm, Git and desktop Chrome; the documented
commands use Windows PowerShell.

From the repository root:

```powershell
npm ci --prefix .\app\develop\tools\build --cache .\.scratch\brickwave-build-npm-cache --no-audit --no-fund
node .\app\develop\tools\build\build.mjs
```

The build produces `dist\<version>\brickwave\index.html` and its companion
assets. It minifies HTML, CSS and JavaScript, verifies the output against a
manifest and runs an offline browser smoke check. It does not create a
player ZIP, publish source or deploy a site.

See [Testing](app/develop/docs/testing.md) for unit and full browser checks,
and [Packaging](app/develop/docs/packaging.md) for build behavior,
prerequisites and output verification. The build's smoke check is not a
replacement for the full regression suite.

## Publication

A source change here is not a live game release. The hosted player is built
and verified from reviewed source, then published separately. The
[CodeOrigins Studio](https://studio.codeorigins.com) portfolio is also an
independent site.

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for licensing and dependency
information.
