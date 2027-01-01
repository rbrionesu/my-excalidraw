# Contributing to my-excalidraw

Bug fixes, accessibility improvements, tests, and ideas for simpler local workflows are welcome. For a new feature, explain which task it makes easier and how it fits into the editor.

1. Fork [my-excalidraw](https://github.com/rbrionesu/my-excalidraw) and clone your copy. If you have write access here, you can use a branch in this repository.
2. Follow the [local setup](README.md#run-locally) starting at the install step. Create a branch with `git switch -c my-change`.
3. Follow [the project guidelines](AGENTS.md). Write in English, make atomic commits, and avoid code comments. Add a test for new behavior or a regression. Leave credentials, private drawings, and personal data out of the commit.
4. Run these checks from the repository root.

```sh
pnpm test:typecheck
pnpm test:app --watch=false
```

For editor changes, also draw something, save it as an `.excalidraw` file, and reopen it.

Before pushing, run `git remote -v` to check that `origin` points to your copy. Run `git push -u origin my-change`. GitHub may suggest the original Excalidraw project by default. Set the pull request's base repository to **`rbrionesu/my-excalidraw`** and the base branch to **`master`**.

Describe what changed and how you tested it. Contributions use the project's [MIT license](LICENSE). Preserve the credits and licenses for any assets you include.
