# Working on my-excalidraw

This is an independent MIT-licensed fork. Preserve upstream attribution and license notices.

## Project scope

- Build a minimal drawing editor for personal use on localhost. The primary app is `excalidraw-app`, served on port 5178.
- Keep drawing, editing, and saving usable without a hosted account or remote backend. Do not add tracking, promotions, or hosted collaboration services.
- Preserve browser autosave, local images and libraries, synchronization between tabs, editable `.excalidraw` files, and PNG and SVG export. Keep existing drawings readable.
- Distinguish unused app code from shared editor APIs and file compatibility paths. Check consumers before removing code.
- For performance changes, report comparable before and after measurements with the workload, sample count, and reproduction command.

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
