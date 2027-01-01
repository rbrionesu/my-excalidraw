import { useState } from "react";
import { vi } from "vitest";

import { newFrameElement } from "@excalidraw/element";
import { Excalidraw } from "@excalidraw/excalidraw";
import { actionRenameFrame } from "@excalidraw/excalidraw/actions/actionFrame";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import { Keyboard } from "@excalidraw/excalidraw/tests/helpers/ui";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { getSlides } from "./slides";
import { SlidesPanel } from "./SlidesPanel";

const mountPanel = async () => {
  const onPresent = vi.fn();
  const Fixture = () => {
    const [api, setAPI] = useState<ExcalidrawImperativeAPI | null>(null);
    return (
      <Excalidraw onExcalidrawAPI={setAPI} handleKeyboardGlobally>
        {api && <SlidesPanel api={api} onPresent={onPresent} />}
      </Excalidraw>
    );
  };

  await render(<Fixture />);
  const api = window.h.app.api;
  const open = (force: boolean) =>
    act(() => {
      api.toggleSidebar({ name: "presentation", force });
    });

  await open(true);
  return { api, onPresent, open };
};

const addSlide = () => {
  fireEvent.click(screen.getByRole("button", { name: "Add slide" }));
};

describe("SlidesPanel", () => {
  it("shows canvas title edits and keeps the inspector focused on notes", async () => {
    const { api } = await mountPanel();
    addSlide();
    const notes = screen.getByRole("textbox", { name: "Speaker notes" });
    expect(screen.getAllByRole("textbox")).toEqual([notes]);
    fireEvent.change(notes, { target: { value: "Opening remarks" } });
    const { frame } = getSlides(api.getSceneElements())[0];
    API.executeAction(actionRenameFrame);
    const canvasTitle = screen.getByRole("textbox", { name: "" });
    expect(api.getAppState().editingFrame).toBe(frame.id);
    fireEvent.change(canvasTitle, { target: { value: "Overview" } });
    fireEvent.blur(canvasTitle);
    expect(
      await screen.findByText("Overview", {
        selector: ".slides-panel__row-name",
      }),
    ).toBeVisible();
    fireEvent.blur(notes);
    expect(getSlides(api.getSceneElements())[0]).toMatchObject({
      frame: { name: "Overview" },
      notes: "Opening remarks",
    });
    fireEvent.change(notes, { target: { value: "" } });
    fireEvent.blur(notes);
    expect(getSlides(api.getSceneElements())[0]).toMatchObject({
      frame: { name: "Overview" },
      notes: "",
    });
  });

  it("renames an inactive slide inline with one undo step and keeps selection separate", async () => {
    const { api } = await mountPanel();
    addSlide();
    const notes = screen.getByRole("textbox", { name: "Speaker notes" });
    fireEvent.change(notes, { target: { value: "Opening remarks" } });
    fireEvent.blur(notes);
    addSlide();
    const [first, second] = getSlides(api.getSceneElements());
    const row = within(screen.getAllByRole("listitem")[0]);
    const title = row.getByRole("button", {
      name: "Untitled slide",
    });
    const undoCount = API.getUndoStack().length;

    expect(title).toHaveAccessibleDescription("Rename slide");
    fireEvent.click(title);
    const input = row.getByRole("textbox", { name: "Rename slide" });
    expect(input).toHaveFocus();
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "  Overview  " } });
    expect(getSlides(api.getSceneElements())[0].frame.name).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(getSlides(api.getSceneElements())[0]).toMatchObject({
      frame: { id: first.frame.id, name: "Overview" },
      notes: "Opening remarks",
    });
    expect(row.getByRole("button", { name: "Overview" })).toHaveFocus();
    expect(api.getAppState().selectedElementIds[second.frame.id]).toBe(true);
    expect(API.getUndoStack()).toHaveLength(undoCount + 1);

    Keyboard.undo();
    expect(row.getByRole("button", { name: "Untitled slide" })).toBeVisible();
    Keyboard.redo();
    expect(row.getByRole("button", { name: "Overview" })).toBeVisible();

    fireEvent.click(row.getByRole("button", { name: "1 Overview" }));
    expect(api.getAppState().selectedElementIds[first.frame.id]).toBe(true);
  });

  it("cancels on Escape and clears a name on blur", async () => {
    const { api } = await mountPanel();
    addSlide();
    API.updateElement(getSlides(api.getSceneElements())[0].frame, {
      name: "Overview",
    });
    const undoCount = API.getUndoStack().length;
    const title = () => screen.getByRole("button", { name: "Overview" });

    fireEvent.keyDown(title(), { key: "Enter" });
    expect(api.getAppState().editingFrame).toBeNull();
    fireEvent.click(title());
    const input = screen.getByRole("textbox", {
      name: "Rename slide",
    }) as HTMLInputElement;
    expect(input).toHaveValue("Overview");
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("Overview".length);
    fireEvent.change(input, { target: { value: "Discard this" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(title()).toHaveFocus();
    expect(api.getAppState().selectedElementIds).toEqual({
      [getSlides(api.getSceneElements())[0].frame.id]: true,
    });
    expect(API.getUndoStack()).toHaveLength(undoCount);

    fireEvent.click(title());
    const reopened = screen.getByRole("textbox", { name: "Rename slide" });
    fireEvent.change(reopened, { target: { value: "  " } });
    const notes = screen.getByRole("textbox", { name: "Speaker notes" });
    act(() => notes.focus());
    expect(notes).toHaveFocus();
    expect(getSlides(api.getSceneElements())[0].frame.name).toBeNull();
    expect(
      screen.getByRole("button", { name: "Untitled slide" }),
    ).toBeVisible();
  });

  it("shows the titles of locked and view-only slides as text", async () => {
    const { api } = await mountPanel();
    addSlide();
    const { frame } = getSlides(api.getSceneElements())[0];
    API.updateElement(frame, { name: "Locked", locked: true });
    expect(
      screen.getByText("Locked", { selector: ".slides-panel__row-name" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Locked" })).toBeNull();

    addSlide();
    act(() => api.updateScene({ appState: { viewModeEnabled: true } }));
    expect(
      screen.getByText("Untitled slide", {
        selector: ".slides-panel__row-name",
      }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Untitled slide" })).toBeNull();
  });

  it("commits notes before presenting without a blur and saves edits on close", async () => {
    const { api, onPresent, open } = await mountPanel();
    addSlide();
    const notes = screen.getByRole("textbox", { name: "Speaker notes" });
    const slideId = getSlides(api.getSceneElements())[0].frame.id;

    fireEvent.change(notes, { target: { value: "Present this note" } });
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    expect(onPresent).toHaveBeenCalledWith(slideId, false);
    expect(getSlides(api.getSceneElements())[0].notes).toBe(
      "Present this note",
    );

    fireEvent.change(notes, { target: { value: "Keep this note" } });
    await open(false);
    expect(screen.queryByRole("textbox", { name: "Speaker notes" })).toBeNull();
    expect(getSlides(api.getSceneElements())[0].notes).toBe("Keep this note");
  });

  it("commits draft notes before keyboard save and browser reload", async () => {
    const { api } = await mountPanel();
    addSlide();
    const notes = screen.getByRole("textbox", { name: "Speaker notes" });
    fireEvent.change(notes, { target: { value: "Keyboard save" } });
    fireEvent.keyDown(notes, { key: "s", ctrlKey: true });
    expect(getSlides(api.getSceneElements())[0].notes).toBe("Keyboard save");

    fireEvent.change(notes, { target: { value: "Reload" } });
    fireEvent(window, new window.Event("beforeunload"));
    expect(getSlides(api.getSceneElements())[0].notes).toBe("Reload");
  });

  it("converts a populated frame and confirms before deleting its contents", async () => {
    const { api } = await mountPanel();
    const frame = newFrameElement({ x: 0, y: 0, width: 200, height: 100 });
    const child = API.createElement({ type: "rectangle", frameId: frame.id });
    act(() => {
      api.updateScene({
        elements: [frame, child],
        appState: {
          selectedElementIds: { [frame.id]: true, [child.id]: true },
        },
      });
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Convert selected frame" }),
    );
    expect(getSlides(api.getSceneElements())[0].frame.id).toBe(frame.id);

    fireEvent.click(screen.getByRole("button", { name: "Delete slide" }));
    expect(api.getSceneElements()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.getSceneElements()).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Delete slide" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Delete slide" }),
    );
    expect(api.getSceneElements()).toEqual([]);
  });

  it("reorders the selected slide and disables playback for hidden slides", async () => {
    const { api } = await mountPanel();
    addSlide();
    addSlide();
    const ids = getSlides(api.getSceneElements()).map(({ frame }) => frame.id);
    expect(api.getAppState().selectedElementIds[ids[1]]).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Move slide up" }));
    expect(
      getSlides(api.getSceneElements()).map(({ frame }) => frame.id),
    ).toEqual([...ids].reverse());
    fireEvent.click(screen.getByRole("button", { name: "Hide slide" }));
    expect(getSlides(api.getSceneElements())[0].hidden).toBe(true);

    const rows = screen.getAllByRole("listitem");
    fireEvent.click(rows[1].querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Hide slide" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Present" })).toBeDisabled(),
    );
  });
});
