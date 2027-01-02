# my-excalidraw

An independent, unofficial fork of [Excalidraw](https://github.com/excalidraw/excalidraw) for local use. Sketch on multiple boards, organize them with `#tags`, search across board names and contents, and keep different boards open in separate tabs. Drawings autosave in your browser without an account or a remote backend.

![The floating Boards menu with #tag filters, direct tag controls, and previews of a mountain sketch, a packing list, and a route diagram](.github/assets/boards.png)

## Work with boards

Open **Boards** next to the main menu in the upper left. Your existing drawing appears as **Board 1**.

- **Create or switch.** Choose **+ New** for a blank board (with optional tags), or select any board thumbnail. A check marks the active board.
- **Search inside boards.** Type in **Search boards** to match board names, `#tags`, and text inside every board (canvas text, bound labels, frame titles, and slide speaker notes). Matching boards show a highlighted snippet from the board content. Search uses an incremental local text index so typing stays instant without reparsing saved scenes.
- **Organize with `#tags`.** Filter the board list with the `#tag` pills below the search bar (combining multiple tags and search queries). Add tags directly on any board card with `+`, click `×` on a tag pill to remove it in one click, or choose **Tags** in the three-dot menu.
- **Manage a board.** Open the three dots beside a board's name to rename it, edit its tags, duplicate it (keeping its tags), or delete it. Deletion requires confirmation and cannot be undone. The last board cannot be deleted.
- **Use multiple tabs.** Each tab remembers its board when you reload. A new tab opens the last board you used. Board tags, search indexes, and the library stay in sync across tabs.

![Searching inside boards highlights matching text snippets across board contents](.github/assets/boards-search.png)

Switching boards starts a fresh undo history. Duplicate a board first if you want to keep an earlier version.

## Present a board

Choose **Slides → Add slide frame** from the main menu to insert and focus a 1600 × 900 slide. The same action is available under **More tools** and in the command palette. Draw inside the frame with the usual editor tools.

On a board with slides, click **Slides** next to **Library** to open or close the panel. You can also choose **Slides → Manage slides** from the main menu or search for **Slides** in the command palette. To reuse a drawing, select its frame and choose **Convert selected frame** in the panel. The frame keeps its size and contents. Ordinary frames stay out of the presentation.

- Select a thumbnail to focus the slide, edit its speaker notes, duplicate it, hide it or delete it with its contents. Drag the handle or use the arrow buttons to change playback order without moving the frames on the canvas.
- Click a title in the slide list to rename it. Press **Enter** or leave the field to save. Press **Escape** to cancel. You can also double-click the frame title on the canvas or right-click the frame and choose **Rename frame**.
- Choose **Present** to start at the selected slide. Hidden slides are skipped. **Presenter view** opens a second window with speaker notes, a timer and previews of the current and next slides. Allow pop-ups for localhost and share only the slideshow window with your audience. If the board contains speaker notes, the Slides panel closes when playback starts so the notes stay out of view when you exit.
- Navigate with the arrow keys, Page Up, Page Down, Home or End. Press **L** for the laser pointer. Use the fullscreen button to expand the slideshow. Escape leaves fullscreen, then exits the slideshow.

**Speaker notes travel with the drawing.** Use **Save a copy without notes** in the Slides panel before sharing an editable file. The copy still includes hidden slides and the rest of the board. For PNG or SVG, turn off **Include drawing data** to avoid embedding the editable scene and its notes.

### Slide file format

A slide is a native `frame` with a `customData.presentation` object. Its title is the frame's `name`. A slide's contents use the frame's ID as their `frameId`. Bound labels can inherit membership from their container. All four metadata fields are required.

```json
{
  "version": 1,
  "order": 0,
  "hidden": false,
  "notes": "Introduce the project."
}
```

Use zero-based playback order. The editor sorts slides by ascending order and breaks ties by scene order. It skips deleted frames, unrecognized versions and malformed slide metadata.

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
