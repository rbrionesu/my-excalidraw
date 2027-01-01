import { useState } from "react";
import { vi } from "vitest";

import { newFrameElement } from "@excalidraw/element";
import { Excalidraw } from "@excalidraw/excalidraw";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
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
      <Excalidraw onExcalidrawAPI={setAPI}>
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
  it("shows the canvas title and only edits notes in the inspector", async () => {
    const { api } = await mountPanel();
    addSlide();
    const notes = screen.getByRole("textbox", { name: "Speaker notes" });
    expect(screen.getAllByRole("textbox")).toEqual([notes]);
    fireEvent.change(notes, { target: { value: "Opening remarks" } });
    const { frame } = getSlides(api.getSceneElements())[0];
    API.updateElement(frame, { name: "Overview" });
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
