# Translations

Lore Desktop ships in English, Simplified Chinese, Japanese, and Korean. The app follows the operating system's UI language: a Chinese, Japanese, or Korean OS starts in that language, everything else starts in English. There is no language setting to switch at runtime, so changing the OS UI language (and restarting the app) is how you get another language.

## Where the strings live

Three resource sets cover the app, and they are separate because they run in different processes:

| Surface | File | Read by |
| --- | --- | --- |
| Renderer UI | `src/renderer/src/translations/<locale>/common.json` | the renderer's i18next instance in `src/renderer/src/utils/i18n.ts` |
| Native menus and dialogs | `src/main/uiStrings.ts` | the main process, which has no i18next instance |
| Plugins | `packages/plugins/@lore/branch-explorer/src/i18n/<locale>.json` and `packages/branch-visualizer/src/translations/<locale>/common.json` | each plugin's own i18next instance |

`common.json` uses flat dotted keys (`filesTree.rename`, `branches.dialog.delete`) with `keySeparator: false`, so a key is a single literal string, not a nested path. Messages may carry `{{placeholder}}` interpolation and inline HTML (`<strong>`, `<code>`) that `<Trans>` renders; keep both identical across locales or the sentence renders wrong, not just untranslated.

Plugins get the language pushed into them: the renderer publishes its resolved language on the `app.language` data domain, and `branchExplorerPage` applies it to both i18next instances it drives. A new plugin that shows text should read that domain rather than reading the OS locale itself.

## Adding a language

1. Copy `src/renderer/src/translations/en/common.json` to `<locale>/common.json` and translate the values, leaving keys, placeholders and HTML tags alone.
2. Add the locale to `SUPPORTED_LANGUAGES` and `resources` in `src/renderer/src/utils/i18n.ts`, and extend `detectLanguage` if the OS reports the language under a different tag than the resource key (Chinese, for example, arrives as `zh-CN`, `zh-TW` or `zh-Hans-CN` and all resolve to `zh-CN`; Japanese and Korean arrive as `ja-JP` and `ko-KR` and resolve to their base tags).
3. Add the same locale to `uiStrings.ts` if the language is not English; that table is typed, so the compiler lists every string a new language owes. `uiLanguageFromLocale` maps the OS locale onto it.
4. Repeat for the plugin resource sets above.

`src/renderer/src/translations/__tests__/localesTranslations.test.ts` runs every shipped locale against the English file and checks that the key list matches, no value is empty, and placeholders and HTML tags survive. Add the new locale to its `locales` table, so a missing key fails a test instead of silently rendering English.