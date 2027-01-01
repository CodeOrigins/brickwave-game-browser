# Brickwave developer guide

Open [the player](../../core/index.html) or [the development entry](../index.html)
as a local file. Both run the same campaign. Only the entire `core` folder
can travel alone. For player instructions, open **Help** in the game.

| Task | Start here |
| --- | --- |
| Find who owns a value, event or file | [Components](components.md) |
| Follow startup, [touch input](interactions.md#follow-touch-input), a Style change or a ball hitting armor | [Interactions](interactions.md) |
| Understand offline loading and the trade-offs | [Design decisions](design-decisions.md) |
| Try Lab, preview a board or extend the game | [Development](development.md) |
| Run checks and diagnose a difference | [Testing](testing.md) |
| Update words, check translations and inspect localized views | [Localization](localization.md) |
| Build and verify an offline player folder | [Packaging](packaging.md) |

## Dependency direction

Arrows mean "loads or uses", not the order of a frame. The two HTML
files are alternatives; neither launches the other.

```text
app/develop                              app/core
index.html ---------------------------+  index.html
    |                                 |      |
    v                                 v      v
Lab + previews --------------------> shared scripts and themes
    |                                 |
    +-- use Game and showGame         +-- main.js wires the active Game to the interface
                                      +-- logic  ---> content/levels
                                      +-- interface/help ---> content/docs
                                      +-- interface/localization ---> content/locales
                                      +-- interface + styles render state and cues

tools/assets --- offline generation only ---> local paintings and Retro font
tools/build  --- local packaging only ------> player folder
tools/localization --- development checks only
docs         --- no runtime dependency
```

The [player entry](../../core/index.html) lists the product inputs in load
order. The [development entry](../index.html) points to those **same files**
via `../core/`, adds Lab markup and CSS and runs its extensions after
[main.js](../../core/main.js). There is no development switch in core.
Neither the [Lab](../lab/panel.js) nor [previews](../previews/boards.js)
replace the campaign's board definitions. They select another instance;
the shared frame loop drives only the selected one.

The game consumes intent, elapsed time and a source of random draws. It
emits named cues through a callback and exposes the resulting state.
Renderers can read geometry; collision code never reads a pixel. The
[layout](../../core/interface/display/layout.css) and [sprite compositor](../../core/interface/display/sprites.js)
own the common screen and contact shapes. Retro, Modern, Pinball and
Industrial supply materials, motion and sound, not dimensions or rules.
Help uses [one set of cards](../../core/content/docs/guide.js) and the
selected art and motion. Scores are browser data, not player files.

For a change review, treat **all** of `core` as player input, even Help.
A generator edit calls for comparing its outputs. A change confined to
these guides, the Lab or the tests does not by itself change the player.
