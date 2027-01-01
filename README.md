# my-excalidraw

An independent, unofficial fork of [Excalidraw](https://github.com/excalidraw/excalidraw) for local use. Sketch on multiple boards, find a drawing by name or thumbnail, and keep different boards open in separate tabs. Drawings autosave in your browser without an account or a remote backend.

![The floating Boards menu with previews of a mountain sketch, a packing list and a route diagram](.github/assets/boards.png)

## Work with boards

Open **Boards** next to the main menu in the upper left. Your existing drawing appears as **Board 1**.

- **Create or switch.** Choose **+ New** for a blank board, or search by name and select a thumbnail. A check marks the active board.
- **Manage a board.** Open the three dots beside its name to rename, duplicate or delete it. Deletion requires confirmation and cannot be undone. The last board cannot be deleted.
- **Use multiple tabs.** Each tab remembers its board when you reload. A new tab opens the last board you used. The library is shared across boards.

Switching boards starts a fresh undo history. Duplicate a board first if you want to keep an earlier version.

## Run locally

Use Git, Node.js 22.13 or later, and the pnpm version pinned in [package.json](package.json).

```sh
git clone https://github.com/rbrionesu/my-excalidraw.git
cd my-excalidraw
pnpm install --frozen-lockfile
pnpm start
```

On Windows, use `pnpm.cmd` in place of `pnpm` if PowerShell blocks scripts.

Open [localhost:5178](http://localhost:5178) in your browser. Press `Ctrl+C` in the terminal to stop the server.

### Run the production build with Docker

With a recent Docker Desktop and Compose, run `docker compose up -d --build --wait` from the repository root. Use the same [localhost:5178](http://localhost:5178) address. Only one server can use this port at a time. Run `docker compose down` to stop the container.

See [local performance measurements](scripts/stats/local-performance.md) for the comparison workloads and commands.

## Keep your drawings

The editor autosaves each board in your browser. Return to the same address and port in the same browser profile to resume drawing. All boards share the site's storage quota. Clearing site data can erase all of them.

Save each board you want to back up as an editable `.excalidraw` file on your computer. To reopen a file separately, create a blank board and drag the file onto it. You can also export the active board as a PNG or SVG image.

Running locally does not guarantee network isolation. Installation downloads dependencies, and opening external content can contact other servers.

## Credits and license

[Excalidraw and its contributors](https://github.com/excalidraw/excalidraw/graphs/contributors) created the original editor. This fork retains the [MIT license](LICENSE) and original copyright notice. You may use, modify, and redistribute the code under those terms.

See [Contributing](CONTRIBUTING.md) to run tests or propose changes.
