import { newFrameElement } from "@excalidraw/element";
import { AppContext } from "@excalidraw/excalidraw/components/App.context";
import {
  EditorJotaiProvider,
  editorJotaiStore,
} from "@excalidraw/excalidraw/editor-jotai";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { vi } from "vitest";

import type {
  AppClassProperties,
  ExcalidrawImperativeAPI,
} from "@excalidraw/excalidraw/types";

import { PresentationPlayer } from "./PresentationPlayer";

import type { Slide } from "./slides";

vi.mock("./SlidePreview", () => ({
  SlidePreview: ({ slide }: { slide: Slide }) => <div>{slide.frame.name}</div>,
}));

const slides = ["Opening slide", "Closing slide"].map((name, order) => ({
  frame: newFrameElement({ x: 0, y: 0, width: 1600, height: 900, name }),
  elements: [],
  order,
  hidden: false,
  notes: order === 0 ? "Private opening notes" : "",
}));

const renderPlayer = ({
  startId = slides[0].frame.id,
  presenterWindow = null,
  onClose = vi.fn(),
}: {
  startId?: string;
  presenterWindow?: Window | null;
  onClose?: () => void;
} = {}) =>
  render(
    <EditorJotaiProvider store={editorJotaiStore}>
      <AppContext.Provider
        value={
          { ownerDocument: document, ownerWindow: window } as AppClassProperties
        }
      >
        <PresentationPlayer
          api={{} as ExcalidrawImperativeAPI}
          slides={slides}
          startId={startId}
          presenterWindow={presenterWindow}
          onClose={onClose}
        />
      </AppContext.Provider>
    </EditorJotaiProvider>,
  );

describe("PresentationPlayer", () => {
  it("starts at the selected slide, clamps navigation and restores editor focus", () => {
    const editorButton = document.createElement("button");
    document.body.append(editorButton);
    editorButton.focus();
    const onClose = vi.fn();
    const player = renderPlayer({ startId: slides[1].frame.id, onClose });
    const dialog = screen.getByRole("dialog", { name: "Slideshow" });

    try {
      expect(dialog).toHaveFocus();
      expect(editorButton).toHaveAttribute("inert");
      expect(within(dialog).getByText("Closing slide")).toBeInTheDocument();
      expect(
        within(dialog).getByRole("button", { name: "Next slide" }),
      ).toBeDisabled();
      fireEvent.keyDown(dialog, { key: "ArrowRight" });
      expect(within(dialog).getByText("2 of 2")).toBeInTheDocument();

      fireEvent.keyDown(dialog, { key: "Home" });
      expect(within(dialog).getByText("Opening slide")).toBeInTheDocument();
      expect(
        within(dialog).getByRole("button", { name: "Previous slide" }),
      ).toBeDisabled();
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Next slide" }),
      );
      expect(within(dialog).getByText("Closing slide")).toBeInTheDocument();

      fireEvent.keyDown(dialog, { key: "Escape" });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      player.unmount();
      expect(editorButton).not.toHaveAttribute("inert");
      expect(editorButton).toHaveFocus();
      editorButton.remove();
    }
  });

  it("intercepts editor keyboard and clipboard events", () => {
    const onEditorEvent = vi.fn();
    document.addEventListener("keydown", onEditorEvent, true);
    document.addEventListener("paste", onEditorEvent, true);
    try {
      const player = renderPlayer();
      const dialog = screen.getByRole("dialog", { name: "Slideshow" });
      fireEvent.keyDown(dialog, { key: "Delete" });
      fireEvent.keyDown(dialog, { key: "z", ctrlKey: true });
      expect(fireEvent.paste(dialog)).toBe(false);
      expect(onEditorEvent).not.toHaveBeenCalled();

      player.unmount();
      fireEvent.keyDown(document.body, { key: "Delete" });
      expect(onEditorEvent).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", onEditorEvent, true);
      document.removeEventListener("paste", onEditorEvent, true);
    }
  });

  it("synchronizes presenter controls and confines notes to the presenter document", () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const presenterWindow = frame.contentWindow!;
    const presenter = within(presenterWindow.document.body);
    const player = renderPlayer({ presenterWindow });

    try {
      expect(
        presenter.getByRole("heading", { name: "Presenter view" }),
      ).toBeInTheDocument();
      expect(presenter.getByText("Opening slide")).toBeInTheDocument();
      expect(presenter.getByText("Closing slide")).toBeInTheDocument();
      expect(presenter.getByText("Private opening notes")).toBeInTheDocument();
      const notes = presenter.getByRole("region", { name: "Speaker notes" });
      for (const key of [" ", "PageDown", "End"]) {
        expect(fireEvent.keyDown(notes, { key })).toBe(true);
        expect(screen.getByText("Opening slide")).toBeInTheDocument();
      }
      expect(presenter.getByText("00:00")).toBeInTheDocument();
      expect(
        screen.queryByText("Private opening notes"),
      ).not.toBeInTheDocument();

      fireEvent.click(presenter.getByRole("button", { name: "Next slide" }));
      expect(screen.getByText("Closing slide")).toBeInTheDocument();
      expect(presenter.getByText("End of slideshow")).toBeInTheDocument();

      fireEvent.keyDown(presenterWindow.document.body, { key: "ArrowLeft" });
      expect(screen.getByText("Opening slide")).toBeInTheDocument();
      fireEvent(presenterWindow, new Event("pagehide"));
      expect(
        presenter.queryByText("Private opening notes"),
      ).not.toBeInTheDocument();
      expect(screen.getByText("Opening slide")).toBeInTheDocument();
    } finally {
      player.unmount();
      frame.remove();
    }
  });

  it("keeps slideshow controls available when fullscreen is denied", async () => {
    const original = Object.getOwnPropertyDescriptor(
      document,
      "fullscreenEnabled",
    );
    Object.defineProperty(document, "fullscreenEnabled", {
      configurable: true,
      value: true,
    });

    try {
      renderPlayer();
      const dialog = screen.getByRole("dialog", { name: "Slideshow" });
      const requestFullscreen = vi
        .fn()
        .mockRejectedValue(new Error("Fullscreen denied"));
      Object.defineProperty(dialog, "requestFullscreen", {
        value: requestFullscreen,
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Enter fullscreen" }),
      );
      await waitFor(() => expect(requestFullscreen).toHaveBeenCalledTimes(1));
      expect(dialog).toBeInTheDocument();

      const laser = within(dialog).getByRole("button", {
        name: "Laser pointer",
      });
      fireEvent.click(laser);
      expect(laser).toHaveAttribute("aria-pressed", "true");
      fireEvent.keyDown(laser, { key: "l" });
      expect(laser).toHaveAttribute("aria-pressed", "false");
    } finally {
      if (original) {
        Object.defineProperty(document, "fullscreenEnabled", original);
      } else {
        Reflect.deleteProperty(document, "fullscreenEnabled");
      }
    }
  });
});
