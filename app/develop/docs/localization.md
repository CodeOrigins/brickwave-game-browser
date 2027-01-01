# Brickwave localization

[Architecture](architecture.md) | [Testing](testing.md) | [Packaging](packaging.md)

Both offline launchers load the same [language registry](../../core/content/locales/languages.js),
message catalogs and [shared Help topics](../../core/content/docs/guide.js) as
deferred classic scripts. English is the default, reference and fallback.
Each locale uses the same game, artwork, styles, Help illustrations and
score tables. Dutch for Belgium overrides shared Dutch for the Netherlands;
load the Netherlands catalogs first. Bokmål and Nynorsk have separate
catalogs. Browser language doesn't choose the player's language.

## Update a translation

1. Start with [English messages](../../core/content/locales/en/messages.js)
   and [English Help](../../core/content/docs/en/guide.js). Change the
   wording, not keys, campaign IDs or saved values. For a board, use
   `board.<board-id>` and keep the ID in the level data. For a mechanic,
   use the same term in its pickup message and Help copy. Help headings
   can use a shared message; the prose should refer to the same term.
2. Update the corresponding `content\locales\<tag>\messages.js` and
   `content\docs\<tag>\guide.js` entries. Preserve named values such as
   `{score}`, but place them where natural. For counted text, include
   every cardinal category returned by `Intl.PluralRules(tag)` and keep
   `{count}` in the sentence. Pass numbers for formatting by
   `Intl.NumberFormat`; never localize or reparse stored numbers, tags,
   keyboard shortcuts or user-entered names.
3. Update nine `touch` overrides when relevant. Refer to the visible
   action labels and thumb strip, not the desktop bindings. The shared
   card structure and art stay in the Help renderer. Lab titles for shared
   mechanics use the same terms; tools and lab-specific instructions
   remain English.
4. Run the checker and inspect the term in the running game and in
   Help, including a portrait view when it is an action label. An
   English fallback is a way to keep playing, not a finished translation.
   Structural validation does not verify meaning or legibility.

To add a tag, supply a native name and English fallback name in the
registry, add both catalog files, and include them in registry order in
both `index.html` files. The list uses stable tags, browser-provided
localized display names and collation, and the registry's native names.
Add the tag to the expected test inventory in
[localized-help.mjs](../../../tests/browser/localized-help.mjs).

From the project root:

```powershell
node .\app\develop\tools\localization\check.mjs
node --test .\tests\unit\localization.test.mjs
```

The checker reports missing and unexpected keys, mismatched named
values, incomplete plural forms, missing Help sections and launcher
coverage. When English wording changes, the reviewed fingerprints flag
the affected entries for every non-English catalog. After reviewing
those entries across all languages, run
`node .\app\develop\tools\localization\check.mjs --record-source` to update
the fingerprints, then rerun the checker. Do not refresh the record to
silence unreviewed changes.

Players select **Options > Language > Apply** before serving or while
paused. Style, difficulty and name still can't change mid-game. The
language has its own `brickwave.language.v1` preference; the same file
and profile can remember it, but a denied write doesn't prevent switching.
