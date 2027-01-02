import {
  mutateElement,
  newElement,
  newImageElement,
  newTextElement,
} from "@excalidraw/element";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import { resolvablePromise } from "@excalidraw/common";
import { createStore, get, setMany } from "idb-keyval";
import { vi } from "vitest";

import type {
  BinaryFileData,
  ExcalidrawElement,
  FileId,
} from "@excalidraw/element/types";

import { SAVE_TO_LOCAL_STORAGE_TIMEOUT, STORAGE_KEYS } from "../app_constants";
import { LocalData } from "../data/LocalData";
import { FileManager } from "../data/FileManager";
import { applyBoardAction, boardKey, DEFAULT_BOARD_ID } from "../data/boards";
import {
  importFromLocalStorage,
  getElementsStorageSize,
  getTotalStorageSize,
} from "../data/localStorage";
import {
  isBrowserStorageStateNewer,
  updateBrowserStateVersion,
} from "../data/tabSync";

const sceneKey = STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS;
const rectangle = () => newElement({ type: "rectangle", x: 10, y: 10 });
const makeState = (scrollX = 0) => ({
  ...getDefaultAppState(),
  scrollX,
  width: 1440,
  height: 900,
  offsetLeft: 0,
  offsetTop: 0,
});
const save = (
  elements: readonly ExcalidrawElement[],
  scrollX = 0,
  boardId?: string,
) => {
  const onFilesSaved = vi.fn();
  LocalData.save(elements, makeState(scrollX), {}, onFilesSaved, boardId);
  LocalData.flushSave();
  return onFilesSaved;
};

afterEach(() => {
  LocalData.cancelSave();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Local autosave", () => {
  it("persists pans without rewriting the drawing or notifying tabs of file changes", async () => {
    const elements = [rectangle()];
    save(elements);
    const write = vi.spyOn(localStorage, "setItem");
    const callback = save(elements, 20);
    await Promise.resolve();
    expect(write.mock.calls.map(([key]) => key)).toEqual([
      STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
      STORAGE_KEYS.VERSION_DATA_STATE,
    ]);
    expect(
      JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE)!),
    ).toMatchObject({ scrollX: 20 });
    expect(callback).not.toHaveBeenCalled();
  });

  it("writes board search text when text changes, skips it on pan, and ignores search index quota errors", () => {
    const text = newTextElement({ x: 0, y: 0, text: "Initial architecture" });
    save([text]);
    expect(localStorage.getItem(STORAGE_KEYS.BOARD_SEARCH_TEXT)).toBe(
      "Initial architecture",
    );

    const panWrite = vi.spyOn(localStorage, "setItem");
    save([text], 40);
    expect(panWrite.mock.calls.map(([key]) => key)).toEqual([
      STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
      STORAGE_KEYS.VERSION_DATA_STATE,
    ]);
    panWrite.mockRestore();

    const updated = newTextElement({ x: 0, y: 0, text: "Updated roadmap" });
    save([updated]);
    expect(localStorage.getItem(STORAGE_KEYS.BOARD_SEARCH_TEXT)).toBe(
      "Updated roadmap",
    );

    const realSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === STORAGE_KEYS.BOARD_SEARCH_TEXT) {
        throw new DOMException("Full", "QuotaExceededError");
      }
      realSetItem(key, value);
    });
    const next = newTextElement({ x: 0, y: 0, text: "Quota resilient text" });
    save([next]);
    expect(LocalData.flushSave()).toBe(true);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify([next]));
  });

  it("handles in-place edits, reordering, replacement and deletion", () => {
    const a = rectangle();
    const b = rectangle();
    save([a, b]);
    mutateElement(a, new Map(), { x: 42 });
    save([a, b]);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify([a, b]));
    save([b, a]);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify([b, a]));
    const replacement = { ...a, x: 79 };
    save([b, replacement]);
    expect(localStorage.getItem(sceneKey)).toBe(
      JSON.stringify([b, replacement]),
    );
    save([{ ...b, isDeleted: true }, replacement]);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify([replacement]));
  });

  it("retries failed writes and restores missing or replaced storage", () => {
    const elements = [rectangle()];
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    save(elements);
    expect(localStorage.getItem(sceneKey)).toBeNull();
    save(elements);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify(elements));
    localStorage.clear();
    save(elements);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify(elements));
    localStorage.setItem(sceneKey, "[]");
    save(elements);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify(elements));
  });

  it("retries failed image writes and updates pending duplicates without writing twice", async () => {
    const id = "asset" as FileId;
    const image = newImageElement({ type: "image", x: 0, y: 0, fileId: id });
    const file: BinaryFileData = {
      id,
      mimeType: "image/png",
      created: 1,
      dataURL: "data:image/png;base64,AA==" as BinaryFileData["dataURL"],
    };
    const saveFiles = vi
      .fn()
      .mockResolvedValueOnce(new Map())
      .mockResolvedValue(new Map([[id, file]]));
    const manager = new FileManager({ getFiles: vi.fn(), saveFiles });
    const scene = {
      elements: [image, { ...image, id: "copy" }],
      files: { [id]: file },
    };
    await manager.saveFiles(scene);
    expect(manager.shouldUpdateImageElementStatus(image)).toBe(false);
    const retry = manager.saveFiles(scene);
    expect(manager.shouldPreventUnload(scene.elements)).toBe(true);
    await retry;
    expect(manager.shouldPreventUnload(scene.elements)).toBe(false);
    expect(manager.shouldUpdateImageElementStatus(image)).toBe(true);
    expect(await manager.saveFiles(scene)).toBe(true);
    expect(saveFiles).toHaveBeenCalledTimes(2);
  });
});

describe("Board storage", () => {
  const createBoard = () =>
    applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "Other",
    })!.activeId;

  it("isolates drawings, viewport, sizes and scene versions while sharing file versions", () => {
    const other = createBoard();
    const first = [rectangle()];
    const second = [rectangle(), rectangle()];
    save(first, 15);
    save(second, 30, other);
    expect(localStorage.getItem(sceneKey)).toBe(JSON.stringify(first));
    expect(importFromLocalStorage().appState?.scrollX).toBe(15);
    expect(importFromLocalStorage(other)).toMatchObject({
      elements: JSON.parse(JSON.stringify(second)),
      appState: { scrollX: 30 },
    });
    expect(getElementsStorageSize(other)).toBe(JSON.stringify(second).length);
    expect(getTotalStorageSize(other)).toBe(
      JSON.stringify(second).length +
        localStorage.getItem(
          boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, other),
        )!.length,
    );
    const version = STORAGE_KEYS.VERSION_DATA_STATE;
    expect(isBrowserStorageStateNewer(version, other)).toBe(false);
    localStorage.setItem(boardKey(version, other), String(Date.now() + 1000));
    expect(isBrowserStorageStateNewer(version, other)).toBe(true);
    expect(isBrowserStorageStateNewer(version)).toBe(false);
    updateBrowserStateVersion(STORAGE_KEYS.VERSION_FILES, other);
    expect(localStorage.getItem(STORAGE_KEYS.VERSION_FILES)).not.toBeNull();
    expect(isBrowserStorageStateNewer(STORAGE_KEYS.VERSION_FILES)).toBe(false);
  });

  it("remembers failed background saves until a successful retry", () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    LocalData.save([rectangle()], makeState(), {}, vi.fn());
    vi.advanceTimersByTime(SAVE_TO_LOCAL_STORAGE_TIMEOUT);
    expect(LocalData.flushSave()).toBe(false);
    expect(LocalData.flushSave()).toBe(false);
    save([rectangle()]);
    expect(LocalData.flushSave()).toBe(true);
  });

  it("discards pending writes and prevents a deleted board from being recreated", () => {
    const other = createBoard();
    LocalData.save([rectangle()], makeState(), {}, vi.fn(), other);
    applyBoardAction(localStorage, other, { type: "delete", id: other });
    expect(LocalData.flushSave()).toBe(false);
    expect(localStorage.getItem(boardKey(sceneKey, other))).toBeNull();
    LocalData.save([rectangle()], makeState(), {}, vi.fn());
    LocalData.cancelSave();
    expect(LocalData.flushSave()).toBe(true);
    expect(localStorage.getItem(sceneKey)).toBeNull();
  });

  it("keeps images referenced by inactive boards and skips cleanup for unreadable scenes", async () => {
    const key = boardKey(sceneKey, createBoard());
    const store = createStore("files-db", "files-store");
    await setMany(
      [
        ["keep", { id: "keep" }],
        ["unused", { id: "unused" }],
      ],
      store,
    );
    const cleanup = () =>
      LocalData.fileStorage.clearObsoleteFiles({ currentFileIds: new Set() });
    localStorage.setItem(key, "{}");
    await cleanup();
    expect(await get("unused", store)).toBeDefined();
    localStorage.setItem(
      key,
      JSON.stringify([{ type: "image", fileId: "keep" }]),
    );
    await cleanup();
    expect(await get("keep", store)).toBeDefined();
    expect(await get("unused", store)).toBeUndefined();
  });

  it("waits for an image being saved across a remount and protects unloading on another board", async () => {
    const id = "pending" as FileId;
    const file: BinaryFileData = {
      id,
      created: 1,
      mimeType: "image/png",
      dataURL: "data:image/png;base64,AA==" as BinaryFileData["dataURL"],
    };
    const write = resolvablePromise<Map<FileId, BinaryFileData>>();
    const getFiles = vi
      .fn()
      .mockResolvedValue({ loadedFiles: [file], erroredFiles: new Map() });
    const manager = new FileManager({ getFiles, saveFiles: () => write });
    const saving = manager.saveFiles({
      elements: [newImageElement({ type: "image", x: 0, y: 0, fileId: id })],
      files: { [id]: file },
    });
    const loading = manager.getFiles([id]);
    expect(manager.shouldPreventUnload([])).toBe(true);
    expect(getFiles).not.toHaveBeenCalled();
    write.resolve(new Map([[id, file]]));
    await saving;
    expect((await loading).loadedFiles).toEqual([file]);
    expect(manager.shouldPreventUnload([])).toBe(false);
  });
});
