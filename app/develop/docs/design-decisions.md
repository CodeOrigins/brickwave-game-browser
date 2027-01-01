# Design decisions

[Architecture](architecture.md) | [Components](components.md) | [Development](development.md)

## Required boundaries

The [project architecture](architecture.md)
requires an offline, movable player folder and development tools that
use the real game. Consequences in this implementation:

- **One game, two entries.** The [development page](../index.html) adds
  scripts to the same [player inputs](../../core/index.html). A hidden
  tools button in core would still ship the developer code. Separate
  instances let experiments consume their own draws and finish without
  qualifying for the [campaign table](../../core/interface/high-scores/rankings.js).
- **Paths indicate responsibility.** A [placement](../../core/content/levels/campaign.js)
  says where a descent begins; [mechanics](../../core/logic/mechanics/bricks.js)
  move the survivors and [progression](../../core/logic/progression/campaign.js)
  spends a life. [Points](../../core/logic/scoring/points.js) and
  [saved rankings](../../core/interface/high-scores/storage.js) have
  different reasons to change.
- **Styles report results.** Collisions use game geometry. A callback
  delivers the result and outgoing scene, so reduced motion, silence or
  skipping an animation cannot postpone a transition. Presentation must
  not spend gameplay randomness.
- **Two audiences.** One [player guide](../../core/content/docs/guide.js)
  drives all four looks offline. These implementation notes are not runtime
  inputs. Changing player text still changes what ships.

## Implementation choices and trade-offs

These are engineering reasons for the current choices, not additional
owner requirements or claims that all alternatives were tested.

| Choice | Benefit and cost |
| --- | --- |
| Deferred classic scripts, shared [screen markup](../../core/interface/display/screen.js), no fetched template | Double-click launch needs no server, package installation, module loader or relaxed file security. Two short lists of inputs must stay in order; top-level browser names must be unique. |
| [Prototype method groups](../../core/logic/engine/game.js) with local scopes and CommonJS exports | Browsers and Node run the same methods, including `super` calls in the Lab. Groups share instance state; a duplicate method name could shadow another. Check the composition and the [hit trace](interactions.md#follow-one-contact) when moving a method. |
| Local browser storage | No account or server. `file:` visibility depends on the browser, location and profile. Copying the folder neither exports nor necessarily isolates scores. Keep failures visible and gameplay available. |
| Common sprite surfaces and fixed UI slots | Shared collision rectangles alone do not contain brush strokes or font metrics. Pinball and Industrial bevel inside the face. Cache a blurred shadow per footprint instead of filtering each frame. Clear the round contact rim in the shadow to avoid adding opacity to an antialiased edge. [Compare painted rows and actual contacts](testing.md#presentation-and-sound). |
| Local paintings, procedural sprites and synthesized cues | All four looks share rules and illustrate Help with live art. The extra paintings cost package bytes. Loading HTML alone does not prove late images load or notes sound. Exercise every look on [both distribution targets](testing.md#distribution-checks). |
