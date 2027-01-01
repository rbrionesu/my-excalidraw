import { newFrameElement } from "@excalidraw/element";
import * as json from "@excalidraw/excalidraw/data/json";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import { Keyboard } from "@excalidraw/excalidraw/tests/helpers/ui";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";
import { STORAGE_KEYS } from "../app_constants";
import { applyBoardAction, DEFAULT_BOARD_ID } from "../data/boards";
import { LocalData } from "../data/LocalData";
import { getSlides } from "../presentation/slides";

const openSlidesMenu = async () => {
  fireEvent.click(await screen.findByTestId("main-menu-trigger"));
  fireEvent.click(await screen.findByText("Slides"));
};

const openSlides = async () => {
  const editor = await render(<ExcalidrawApp />);
  await openSlidesMenu();
  fireEvent.click(await screen.findByText("Manage slides"));
  await screen.findByRole("button", { name: "Add slide" });
  return editor;
};

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => {
  LocalData.cancelSave();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it("adds and focuses a default slide from the submenu in one undo step", async () => {
  await render(<ExcalidrawApp />);
  expect(screen.queryByRole("button", { name: "Slides" })).toBeNull();
  await openSlidesMenu();
  const add = await screen.findByRole("menuitem", { name: /Add slide frame/ });
  expect(add).toHaveTextContent("1600 × 900");
  fireEvent.keyDown(add, { key: "Enter" });
  const slides = getSlides(window.h.elements);
  expect(slides).toMatchObject([
    { frame: { width: 1600, height: 900 }, order: 0, notes: "", hidden: false },
  ]);
  expect(window.h.state.selectedElementIds[slides[0].frame.id]).toBe(true);
  expect(window.h.state.editingFrame).toBeNull();
  expect(screen.getByRole("button", { name: "Slides" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.queryByRole("textbox", { name: "Speaker notes" })).toBeNull();
  Keyboard.undo();
  expect(getSlides(window.h.elements)).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "Slides" })).toBeNull();
  Keyboard.redo();
  expect(screen.getByRole("button", { name: "Slides" })).toBeVisible();
});

it("toggles the Slides panel beside Library after converting a frame and hides the shortcut after deleting the last slide", async () => {
  await render(<ExcalidrawApp />);
  const frame = newFrameElement({ x: 0, y: 0, width: 400, height: 225 });
  API.setElements([frame]);
  API.setSelectedElements([frame]);
  expect(screen.queryByRole("button", { name: "Slides" })).toBeNull();

  await openSlidesMenu();
  fireEvent.click(await screen.findByText("Manage slides"));
  fireEvent.click(
    await screen.findByRole("button", { name: "Convert selected frame" }),
  );

  const shortcut = screen.getByRole("button", {
    name: "Slides",
    pressed: true,
  });
  expect(shortcut).toHaveAttribute("title", "Slides");
  const library = screen.getByRole("button", { name: "Library" });
  expect(shortcut.closest(".exc-region-top-right-content")).toContainElement(
    library,
  );
  fireEvent.pointerDown(shortcut);
  fireEvent.click(shortcut);
  expect(shortcut).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByRole("heading", { name: "Slides" })).toBeNull();

  fireEvent.click(library);
  fireEvent.pointerDown(shortcut);
  fireEvent.click(shortcut);
  expect(shortcut).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("heading", { name: "Slides" })).toBeVisible();
  expect(library).toHaveAttribute("aria-pressed", "false");

  click("Delete slide");
  const confirmation = screen.getByRole("dialog");
  fireEvent.click(
    within(confirmation).getByRole("button", { name: "Delete slide" }),
  );
  expect(screen.queryByRole("button", { name: "Slides" })).toBeNull();
  Keyboard.undo();
  expect(
    screen.getByRole("button", { name: "Slides", pressed: true }),
  ).toBeVisible();
});

it("shows the shortcut for a saved deck when switching boards", async () => {
  const frame = newFrameElement({
    x: 0,
    y: 0,
    width: 400,
    height: 225,
    customData: {
      presentation: { version: 1, order: 0, hidden: true, notes: "" },
    },
  });
  localStorage.setItem(
    STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
    JSON.stringify([frame]),
  );
  const other = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
    type: "create",
    name: "Empty board",
  })!.activeId;
  sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, other);
  await render(<ExcalidrawApp />);
  expect(screen.queryByRole("button", { name: "Slides" })).toBeNull();

  click("Boards");
  click("Board 1");
  expect(
    await screen.findByRole("button", { name: "Slides", pressed: false }),
  ).toBeVisible();
  click("Boards");
  click("Empty board");
  await waitFor(() => expect(window.h.state.isLoading).toBe(false));
  expect(screen.queryByRole("button", { name: "Slides" })).toBeNull();
});

it("keeps freehand frames distinct from slide creation in More tools", async () => {
  await render(<ExcalidrawApp />);
  fireEvent.click(await screen.findByTitle("More tools"));
  fireEvent.click(await screen.findByTestId("toolbar-frame"));
  expect(window.h.state.activeTool.type).toBe("frame");
  expect(getSlides(window.h.elements)).toHaveLength(0);
  fireEvent.click(screen.getByTitle("More tools"));
  fireEvent.click(
    await screen.findByRole("menuitem", { name: /Add slide frame/ }),
  );
  expect(window.h.state.activeTool.type).toBe("selection");
  expect(getSlides(window.h.elements)).toMatchObject([
    { frame: { width: 1600, height: 900 } },
  ]);
});

it("saves a separate editable copy without notes and reopens the original with notes", async () => {
  const save = vi
    .spyOn(json, "saveAsJSON")
    .mockResolvedValue({ fileHandle: null });
  const editor = await openSlides();
  click("Add slide");
  const notes = screen.getByRole("textbox", { name: "Speaker notes" });
  fireEvent.change(notes, { target: { value: "Only for the speaker" } });
  fireEvent.blur(notes);
  click("Duplicate slide");
  click("Hide slide");
  click("Save a copy without notes");
  expect(save).toHaveBeenCalledTimes(1);
  const { data, fileHandle } = save.mock.calls[0][0];
  expect(fileHandle).toBeNull();
  const copy = await data;
  expect(getSlides(copy.elements)).toMatchObject([
    { notes: "", hidden: false },
    { notes: "", hidden: true },
  ]);
  LocalData.flushSave();
  editor.unmount();
  await render(<ExcalidrawApp />);
  await waitFor(() =>
    expect(getSlides(window.h.elements)).toMatchObject([
      { notes: "Only for the speaker", hidden: false },
      { notes: "Only for the speaker", hidden: true },
    ]),
  );
});

it("keeps notes out of the audience window after playback and preserves them when reopening the panel", async () => {
  await openSlides();
  click("Add slide");
  const notes = screen.getByRole("textbox", { name: "Speaker notes" });
  fireEvent.change(notes, { target: { value: "Private" } });
  vi.spyOn(window, "open").mockReturnValue(null);
  click("Presenter view");
  expect(notes).toBeVisible();
  click("Present");
  const player = screen.getByRole("dialog", { name: "Slideshow" });
  fireEvent.keyDown(player, { key: "Escape" });
  expect(screen.queryByRole("textbox", { name: "Speaker notes" })).toBeNull();
  await openSlidesMenu();
  fireEvent.click(await screen.findByText("Manage slides"));
  expect(
    await screen.findByRole("textbox", { name: "Speaker notes" }),
  ).toHaveValue("Private");
});

it("handles a blocked popup and plays visible slides without changing the editor", async () => {
  await openSlides();
  click("Add slide");
  click("Add slide");
  click("Hide slide");
  expect(screen.getByText("Playback starts at slide 1.")).toBeVisible();
  vi.spyOn(window, "open").mockReturnValue(null);
  click("Presenter view");
  expect(await screen.findByText(/Allow pop-ups/)).toBeVisible();
  expect(screen.queryByRole("dialog", { name: "Slideshow" })).toBeNull();
  click("Present");
  const player = screen.getByRole("dialog", { name: "Slideshow" });
  expect(within(player).getByText("1 of 1")).toBeVisible();
  await waitFor(() => expect(player.querySelector("canvas")).toBeTruthy());
  fireEvent.keyDown(player, { key: "Delete" });
  fireEvent.keyDown(player, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Slideshow" })).toBeNull();
  expect(getSlides(window.h.elements)).toHaveLength(2);
});
