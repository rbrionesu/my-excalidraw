# my-excalidraw

An independent, unofficial open-source fork of [Excalidraw](https://github.com/excalidraw/excalidraw) for local use. I maintain it to keep my drawing tools simple and add features as my personal workflow evolves.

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

The editor autosaves the canvas in your browser. Return to the same address and port in the same browser profile to resume drawing. Clearing site data can erase your work.

Save an editable `.excalidraw` file on your computer as a backup. Drag it onto the canvas to reopen it. You can also export PNG or SVG images.

Running locally does not guarantee network isolation. Installation downloads dependencies, and opening external content can contact other servers.

## Credits and license

[Excalidraw and its contributors](https://github.com/excalidraw/excalidraw/graphs/contributors) created the original editor. This fork retains the [MIT license](LICENSE) and original copyright notice. You may use, modify, and redistribute the code under those terms.

See [Contributing](CONTRIBUTING.md) to run tests or propose changes.
