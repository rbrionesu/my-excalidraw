# Working on my-excalidraw

This independent MIT-licensed fork is intended for local use and personal workflows. Preserve upstream attribution, license notices, and local file compatibility. Keep the interface minimal. Do not add tracking, promotions, or dependencies on hosted accounts.

## Writing and commits

- Write all new content in English, including code identifiers, UI source strings, documentation, commit messages, and pull requests. Preserve existing translations and use the appropriate target language for localization.
- Make atomic commits. Give each commit a single purpose, keep its related tests with it, and use a concise English imperative subject.
- Avoid comments in code. Prefer clear names and small functions. Preserve required license notices.
- Run the relevant tests and type checks before publishing. Target this fork by default. Do not publish packages or send changes to upstream services.

## Editor conventions

- For new DOM or browser API usage, use `app.ownerDocument` and `app.ownerWindow`. Without an app, derive them from the mounted node's `ownerDocument` and its `defaultView`.
- When overriding properties of an existing type, prefer `Merge<Base, Overrides>` from `@excalidraw/common/utility-types` over `Omit<Base, keyof Overrides> & Overrides`.

## Localization

Use `packages/excalidraw/locales/en.json` as the source for UI strings. Keep placeholders and tags intact. Remove obsolete keys across all locales. Upstream uses Crowdin. Keep fork changes local to this repository and do not upload them to upstream's translation project.
