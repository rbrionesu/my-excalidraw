import {
  mutateElement,
  newElement,
  newImageElement,
} from "@excalidraw/element";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import { vi } from "vitest";

import type {
  BinaryFileData,
  ExcalidrawElement,
  FileId,
} from "@excalidraw/element/types";

import { STORAGE_KEYS } from "../app_constants";
import { LocalData } from "../data/LocalData";
import { FileManager } from "../data/FileManager";

const sceneKey = STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS;
const rectangle = () => newElement({ type: "rectangle", x: 10, y: 10 });
const save = (elements: readonly ExcalidrawElement[], scrollX = 0) => {
  const appState = {
    ...getDefaultAppState(),
    scrollX,
    width: 1440,
    height: 900,
    offsetLeft: 0,
    offsetTop: 0,
  };
  const onFilesSaved = vi.fn();
  LocalData.save(elements, appState, {}, onFilesSaved);
  LocalData.flushSave();
  return onFilesSaved;
};

afterEach(() => {
  localStorage.clear();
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
