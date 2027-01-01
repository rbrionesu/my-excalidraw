import { act, render, waitFor } from "@testing-library/react";
import { createStore, get, set, del } from "idb-keyval";
import { vi } from "vitest";
import {
  getNonDeletedElements,
  getRenderEnvironment,
  newElement,
  newImageElement,
} from "@excalidraw/element";
import {
  AppContext,
  ExcalidrawAppStateContext,
  ExcalidrawElementsContext,
} from "@excalidraw/excalidraw/components/App.context";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import * as exporter from "@excalidraw/excalidraw/scene/export";
import { resolvablePromise } from "@excalidraw/common";

import type { AppClassProperties } from "@excalidraw/excalidraw/types";
import type { FileId } from "@excalidraw/element/types";

import { BoardThumbnail } from "../components/BoardThumbnail";
import { boardKey } from "../data/boards";
import { STORAGE_KEYS } from "../app_constants";

const rectangle = newElement({
  type: "rectangle",
  x: 0,
  y: 0,
  width: 30000,
  height: 6000,
});
const app = {
  ownerWindow: window,
  renderEnvironment: getRenderEnvironment(),
  files: {},
} as AppClassProperties;
const preview = (boardId: string, active = false) => (
  <AppContext.Provider value={app}>
    <ExcalidrawAppStateContext.Provider
      value={{
        ...getDefaultAppState(),
        width: 800,
        height: 600,
        offsetLeft: 0,
        offsetTop: 0,
        theme: "dark",
        viewBackgroundColor: "#abcdef",
      }}
    >
      <ExcalidrawElementsContext.Provider
        value={getNonDeletedElements([rectangle])}
      >
        <BoardThumbnail boardId={boardId} active={active} />
      </ExcalidrawElementsContext.Provider>
    </ExcalidrawAppStateContext.Provider>
  </AppContext.Provider>
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("renders unsaved active elements at thumbnail resolution using the editor theme", async () => {
  const create = vi.spyOn(exporter, "createExportPreview");
  const encode = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL");
  const { container } = render(preview("active", true));
  await waitFor(() => expect(container.querySelector("img")).toBeTruthy());
  expect(create).toHaveBeenCalledWith(
    {
      elements: [rectangle],
      files: app.files,
      appState: { viewBackgroundColor: "#abcdef" },
    },
    expect.objectContaining({
      theme: "dark",
      environment: app.renderEnvironment,
    }),
  );
  expect(encode.mock.contexts.at(-1)).toMatchObject({ width: 252 });
});

it("reads saved images without touching file metadata or writing board state", async () => {
  const store = createStore("files-db", "files-store");
  const id = "thumbnail-test" as FileId;
  const file = { id, lastRetrieved: 10 };
  await set(id, file, store);
  try {
    const image = newImageElement({ type: "image", fileId: id, x: 0, y: 0 });
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "other"),
      JSON.stringify([image]),
    );
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, "other"),
      JSON.stringify({ viewBackgroundColor: "#123456" }),
    );
    const write = vi.spyOn(localStorage, "setItem");
    const create = vi.spyOn(exporter, "createExportPreview").mockReturnValue({
      getSize: vi.fn(),
      render: vi.fn().mockResolvedValue(document.createElement("canvas")),
    });
    const { container } = render(preview("other"));
    await waitFor(() => expect(container.querySelector("img")).toBeTruthy());
    expect(create.mock.calls[0][0]).toMatchObject({
      files: { [id]: file },
      appState: { viewBackgroundColor: "#123456" },
      elements: [{ id: image.id }],
    });
    expect(await get(id, store)).toEqual(file);
    expect(write).not.toHaveBeenCalled();
  } finally {
    await del(id, store);
  }
});

it("defers offscreen previews and discards late results after switching to a blank board", async () => {
  let intersect: IntersectionObserverCallback;
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersect = callback;
      }
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  const pending = resolvablePromise<HTMLCanvasElement>();
  const renderCanvas = vi.fn().mockReturnValue(pending);
  vi.spyOn(exporter, "createExportPreview").mockReturnValue({
    getSize: vi.fn(),
    render: renderCanvas,
  });
  const { container, rerender, unmount } = render(preview("active", true));
  expect(renderCanvas).not.toHaveBeenCalled();
  act(() =>
    intersect(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
  await waitFor(() => expect(renderCanvas).toHaveBeenCalledTimes(1));
  rerender(preview("blank"));
  expect(renderCanvas.mock.calls[0][0].signal.aborted).toBe(true);
  await act(async () => {
    pending.resolve(document.createElement("canvas"));
    await pending;
  });
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector('[aria-hidden="true"] svg')).toBeTruthy();
  unmount();
  expect(disconnect).toHaveBeenCalled();
});
