import { UI } from "@excalidraw/excalidraw/tests/helpers/ui";
import {
  newElement,
  newImageElement,
  newTextElement,
} from "@excalidraw/element";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";
import { createStore, setMany } from "idb-keyval";

import type { BinaryFileData, FileId } from "@excalidraw/element/types";

import ExcalidrawApp from "../App";
import { STORAGE_KEYS } from "../app_constants";
import { LocalData } from "../data/LocalData";
import {
  buildBoardExportFilename,
  createZipArchive,
} from "../data/boardExport";
import { boardSearchIndex, writeBoardSearchText } from "../data/boardSearch";
import {
  applyBoardAction,
  boardKey,
  DEFAULT_BOARD_ID,
  readBoards,
} from "../data/boards";

const choose = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name: "Boards" }));
  if (["Duplicate", "Rename", "Delete"].includes(name)) {
    const current = await screen.findByRole("button", { current: true });
    fireEvent.click(
      within(current.closest("li")!).getByRole("button", {
        name: /Actions for/,
      }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name }));
  } else {
    fireEvent.click(await screen.findByRole("button", { name }));
  }
};

const submit = async (action: string, name: string) => {
  const field = await screen.findByRole("textbox", { name: "Board name" });
  fireEvent.change(field, { target: { value: name } });
  fireEvent.click(
    within(field.closest("form")!).getByRole("button", { name: action }),
  );
};

const expectScene = async (...ids: string[]) => {
  await screen.findByRole("button", { name: "Boards" });
  await waitFor(() => {
    expect(window.h.state.isLoading).toBe(false);
    expect(window.h.elements.map(({ id }) => id)).toEqual(ids);
  });
};

const readBlobBytes = async (blob: Blob): Promise<Uint8Array> => {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
};

const parseZipArchive = (bytes: Uint8Array): Map<string, string> => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, string>();
  const eocdOffset = bytes.byteLength - 22;
  expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
  const entryCount = view.getUint16(eocdOffset + 10, true);
  let centralOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < entryCount; i++) {
    expect(view.getUint32(centralOffset, true)).toBe(0x02014b50);
    const compressedSize = view.getUint32(centralOffset + 20, true);
    const uncompressedSize = view.getUint32(centralOffset + 24, true);
    const nameLength = view.getUint16(centralOffset + 28, true);
    const extraLength = view.getUint16(centralOffset + 30, true);
    const commentLength = view.getUint16(centralOffset + 32, true);
    const localOffset = view.getUint32(centralOffset + 42, true);
    const name = decoder.decode(
      bytes.subarray(centralOffset + 46, centralOffset + 46 + nameLength),
    );
    expect(compressedSize).toBe(uncompressedSize);
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const content = decoder.decode(
      bytes.subarray(dataOffset, dataOffset + uncompressedSize),
    );
    entries.set(name, content);
    centralOffset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
};

afterEach(() => {
  LocalData.cancelSave();
  boardSearchIndex.invalidate();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("Local boards", () => {
  it("recovers saved scenes when the board list is damaged", () => {
    localStorage.setItem(STORAGE_KEYS.BOARDS, "{}");
    localStorage.setItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "[]");
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "other"),
      "[]",
    );
    expect(readBoards(localStorage).map(({ id }) => id)).toEqual([
      DEFAULT_BOARD_ID,
      "other",
    ]);
    expect(localStorage.getItem(STORAGE_KEYS.BOARDS)).toBe("{}");
  });

  it("flushes edits on switch, keeps copies independent and reopens the last board", async () => {
    const app = await render(<ExcalidrawApp />);
    const first = UI.createElement("rectangle", { size: 100 }).id;
    await choose("New board");
    await submit("Create", "Ideas");
    await expectScene();
    const second = UI.createElement("ellipse", { size: 80 }).id;
    await choose("Duplicate");
    await submit("Duplicate", "Draft");
    await expectScene(second);
    const third = UI.createElement("diamond", { size: 90 }).id;
    await choose("Ideas");
    await expectScene(second);
    await choose("Board 1");
    await expectScene(first);
    await choose("Draft");
    await expectScene(second, third);
    await choose("Rename");
    await submit("Rename", "Final");
    LocalData.flushSave();
    app.unmount();
    sessionStorage.clear();
    await render(<ExcalidrawApp />);
    await expectScene(second, third);
    await choose("Delete");
    const confirmation = screen.getByText(/Delete “Final”/);
    expect(confirmation).toBeVisible();
    fireEvent.click(
      within(confirmation.closest("form")!).getByRole("button", {
        name: "Delete",
      }),
    );
    await expectScene(first);
    expect(readBoards(localStorage).map(({ name }) => name)).toEqual([
      "",
      "Ideas",
    ]);
  });

  it("picks up edits from another visible window on the same board without a focus change", async () => {
    const id = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "Shared",
    })!.activeId;
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, id);
    await render(<ExcalidrawApp />);
    LocalData.flushSave();
    const remote = newElement({ type: "rectangle", x: 10, y: 20 });
    const key = boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, id);
    const newValue = JSON.stringify([remote]);
    localStorage.setItem(key, newValue);
    localStorage.setItem(
      boardKey(STORAGE_KEYS.VERSION_DATA_STATE, id),
      String(Date.now() + 1),
    );
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
    await expectScene(remote.id);
    const added = UI.createElement("ellipse", { size: 80 }).id;
    LocalData.flushSave();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject([
      { id: remote.id },
      { id: added },
    ]);
  });

  it("keeps the tab's selection until another tab deletes its active board", async () => {
    const other = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "Other",
    })!.activeId;
    localStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, other);
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, DEFAULT_BOARD_ID);
    await render(<ExcalidrawApp />);
    const box = UI.createElement("rectangle", { size: 90 });
    const refresh = () =>
      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", { key: STORAGE_KEYS.BOARDS }),
        );
      });
    applyBoardAction(localStorage, other, {
      type: "rename",
      id: other,
      name: "Changed",
    });
    refresh();
    await expectScene(box.id);
    applyBoardAction(localStorage, other, {
      type: "delete",
      id: DEFAULT_BOARD_ID,
    });
    refresh();
    await expectScene();
    LocalData.flushSave();
    expect(
      localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS),
    ).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.ACTIVE_BOARD)).toBe(other);
  });

  it("rolls back partially written duplicates and refuses to delete the last board", () => {
    const elements = STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS;
    localStorage.setItem(elements, "[]");
    localStorage.setItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, "{}");
    const write = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === STORAGE_KEYS.BOARDS) {
        throw new DOMException("Full", "QuotaExceededError");
      }
      write(key, value);
    });
    expect(() =>
      applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
        type: "duplicate",
        id: DEFAULT_BOARD_ID,
        name: "Copy",
      }),
    ).toThrow("Full");
    expect(localStorage.length).toBe(2);
    expect(
      applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
        type: "delete",
        id: DEFAULT_BOARD_ID,
      }),
    ).toBeNull();
    expect(localStorage.getItem(boardKey(elements, DEFAULT_BOARD_ID))).toBe(
      "[]",
    );
  });

  it("creates tagged boards, searches text inside another board, and switches to it", async () => {
    const otherId = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "System Design",
      tags: ["Work", "Backend"],
    })!.activeId;
    const textEl = newTextElement({
      x: 10,
      y: 20,
      text: "PostgreSQL sharding strategy",
    });
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, otherId),
      JSON.stringify([textEl]),
    );
    writeBoardSearchText(localStorage, otherId, "PostgreSQL sharding strategy");
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, DEFAULT_BOARD_ID);

    await render(<ExcalidrawApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Boards" }));

    const search = await screen.findByRole("searchbox", {
      name: "Search boards",
    });
    fireEvent.change(search, { target: { value: "sharding" } });

    expect(screen.queryByRole("button", { name: "Board 1" })).toBeNull();
    const matchedButton = screen.getByRole("button", { name: "System Design" });
    expect(matchedButton.querySelector(".board-match mark")?.textContent).toBe(
      "sharding",
    );

    fireEvent.click(matchedButton);
    await expectScene(textEl.id);
  });

  it("preserves tags on rename and duplicate, reads legacy boards without tags, and syncs cross-tab tags and search text", async () => {
    localStorage.setItem(
      STORAGE_KEYS.BOARDS,
      JSON.stringify([{ id: DEFAULT_BOARD_ID, name: "Legacy" }]),
    );
    expect(readBoards(localStorage)).toEqual([
      { id: DEFAULT_BOARD_ID, name: "Legacy" },
    ]);

    const created = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "Notes",
      tags: ["#Work", "work", "  ##Design  "],
    })!;
    expect(created.boards[1].tags).toEqual(["Work", "Design"]);

    const renamed = applyBoardAction(localStorage, created.activeId, {
      type: "rename",
      id: created.activeId,
      name: "Renamed Notes",
    })!;
    expect(renamed.boards[1].tags).toEqual(["Work", "Design"]);

    const duplicated = applyBoardAction(localStorage, created.activeId, {
      type: "duplicate",
      id: created.activeId,
      name: "Copy of Notes",
    })!;
    expect(duplicated.boards[2].tags).toEqual(["Work", "Design"]);

    const updated = applyBoardAction(localStorage, duplicated.activeId, {
      type: "setTags",
      id: duplicated.activeId,
      tags: ["#Archive"],
    })!;
    expect(updated.boards[2].tags).toEqual(["Archive"]);

    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, DEFAULT_BOARD_ID);
    await render(<ExcalidrawApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Boards" }));

    const targetId = created.activeId;
    applyBoardAction(localStorage, targetId, {
      type: "setTags",
      id: targetId,
      tags: ["SyncedTag"],
    });
    writeBoardSearchText(localStorage, targetId, "Cross tab indexed phrase");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: STORAGE_KEYS.BOARDS }),
      );
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: boardKey(STORAGE_KEYS.BOARD_SEARCH_TEXT, targetId),
        }),
      );
    });

    expect(
      await screen.findByRole("button", { name: "Filter by tag SyncedTag" }),
    ).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Search boards" });
    fireEvent.change(search, { target: { value: "indexed phrase" } });
    expect(
      screen
        .getByRole("button", { name: "Renamed Notes" })
        .querySelector(".board-match"),
    ).toBeTruthy();

    fireEvent.change(search, { target: { value: "" } });
    const renamedRow = screen
      .getByRole("button", { name: "Renamed Notes" })
      .closest("li")!;
    fireEvent.click(
      within(renamedRow).getByRole("button", { name: "Add tag" }),
    );
    const inlineInput = within(renamedRow).getByRole("textbox", {
      name: "Add tag",
    });
    fireEvent.change(inlineInput, { target: { value: "#slides" } });
    fireEvent.keyDown(inlineInput, { key: "Enter" });
    expect(
      readBoards(localStorage).find((board) => board.id === targetId)?.tags,
    ).toEqual(["SyncedTag", "slides"]);
    expect(within(renamedRow).getByText("#slides")).toBeVisible();

    fireEvent.keyDown(inlineInput, { key: "Escape" });
    expect(
      within(renamedRow).queryByRole("textbox", { name: "Add tag" }),
    ).toBeNull();

    fireEvent.click(
      within(renamedRow).getByRole("button", { name: "Remove tag slides" }),
    );
    expect(
      readBoards(localStorage).find((board) => board.id === targetId)?.tags,
    ).toEqual(["SyncedTag"]);
    expect(within(renamedRow).queryByText("#slides")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Filter by tag slides" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Filter by tag SyncedTag" }),
    ).toBeVisible();
  });

  it("sanitizes and deduplicates board export filenames and builds valid UTF-8 ZIP archives", () => {
    const used = new Set<string>();
    expect(buildBoardExportFilename("Ideas / Q1*", 0, used)).toBe(
      "Ideas - Q1-.excalidraw",
    );
    expect(buildBoardExportFilename("ideas / q1*", 1, used)).toBe(
      "ideas - q1- (2).excalidraw",
    );
    expect(buildBoardExportFilename("CON", 2, used)).toBe("CON_.excalidraw");
    expect(buildBoardExportFilename("...", 3, used)).toBe("board-4.excalidraw");

    const encoder = new TextEncoder();
    const archive = createZipArchive([
      { name: "Diseño.excalidraw", data: encoder.encode('{"ok":true}') },
    ]);
    const parsed = parseZipArchive(archive);
    expect(parsed.get("Diseño.excalidraw")).toBe('{"ok":true}');
  });

  it("flushes active edits and exports all boards with metadata, appState, and IndexedDB images as a ZIP", async () => {
    const inactiveId = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "Architecture: Q1",
      tags: ["Work", "Backend"],
    })!.activeId;
    const duplicateNameId = applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "create",
      name: "Architecture: Q1",
      tags: ["Copy"],
    })!.activeId;
    applyBoardAction(localStorage, DEFAULT_BOARD_ID, {
      type: "setTags",
      id: DEFAULT_BOARD_ID,
      tags: ["Active"],
    });

    const inactiveFileId = "inactive-img" as FileId;
    const unusedFileId = "unused-img" as FileId;
    const inactiveImage = newImageElement({
      type: "image",
      x: 20,
      y: 30,
      fileId: inactiveFileId,
    });
    const inactiveText = newTextElement({
      x: 50,
      y: 60,
      text: "Persisted board text",
    });
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, inactiveId),
      JSON.stringify([inactiveImage, inactiveText]),
    );
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, inactiveId),
      JSON.stringify({ viewBackgroundColor: "#f8f9fa", gridModeEnabled: true }),
    );
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, duplicateNameId),
      JSON.stringify([newElement({ type: "ellipse", x: 5, y: 5 })]),
    );

    const inactiveFileData: BinaryFileData = {
      id: inactiveFileId,
      created: 1700000000000,
      mimeType: "image/png",
      dataURL:
        "data:image/png;base64,iVBORw0KGgo=" as BinaryFileData["dataURL"],
    };
    const unusedFileData: BinaryFileData = {
      id: unusedFileId,
      created: 1700000000001,
      mimeType: "image/png",
      dataURL: "data:image/png;base64,AAAA" as BinaryFileData["dataURL"],
    };
    const filesStore = createStore("files-db", "files-store");
    await setMany(
      [
        [inactiveFileId, inactiveFileData],
        [unusedFileId, unusedFileData],
      ],
      filesStore,
    );

    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, DEFAULT_BOARD_ID);
    await render(<ExcalidrawApp />);
    const activeRect = UI.createElement("rectangle", { size: 120 });

    const flushSpy = vi.spyOn(LocalData, "flushSave");
    let capturedBlob: Blob | null = null;
    let capturedDownload = "";
    const createObjectURL = vi
      .spyOn(window.URL, "createObjectURL")
      .mockImplementation((obj: Blob | MediaSource) => {
        capturedBlob = obj as Blob;
        return "blob:export-all-test";
      });
    const revokeObjectURL = vi
      .spyOn(window.URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        capturedDownload = this.download;
      });

    fireEvent.click(await screen.findByRole("button", { name: "Boards" }));
    fireEvent.click(await screen.findByRole("button", { name: "Export all" }));

    await waitFor(() => {
      expect(anchorClick).toHaveBeenCalledTimes(1);
    });
    expect(flushSpy).toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(capturedDownload).toMatch(
      /^excalidraw-boards-\d{4}-\d{2}-\d{2}\.zip$/,
    );
    expect(capturedBlob).not.toBeNull();
    expect(capturedBlob!.type).toBe("application/zip");
    expect(
      JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS)!),
    ).toMatchObject([{ id: activeRect.id }]);

    const zipEntries = parseZipArchive(await readBlobBytes(capturedBlob!));
    expect([...zipEntries.keys()].sort()).toEqual([
      "Architecture- Q1 (2).excalidraw",
      "Architecture- Q1.excalidraw",
      "Board 1.excalidraw",
      "boards.json",
    ]);

    const manifest = JSON.parse(zipEntries.get("boards.json")!);
    expect(manifest).toMatchObject({
      type: "excalidraw/boards-export",
      version: 1,
      boards: [
        {
          id: DEFAULT_BOARD_ID,
          name: "Board 1",
          tags: ["Active"],
          file: "Board 1.excalidraw",
        },
        {
          id: inactiveId,
          name: "Architecture: Q1",
          tags: ["Work", "Backend"],
          file: "Architecture- Q1.excalidraw",
        },
        {
          id: duplicateNameId,
          name: "Architecture: Q1",
          tags: ["Copy"],
          file: "Architecture- Q1 (2).excalidraw",
        },
      ],
    });

    const board1 = JSON.parse(zipEntries.get("Board 1.excalidraw")!);
    expect(board1).toMatchObject({
      type: "excalidraw",
      version: 2,
      elements: [{ id: activeRect.id }],
      files: {},
    });

    const archBoard = JSON.parse(
      zipEntries.get("Architecture- Q1.excalidraw")!,
    );
    expect(archBoard).toMatchObject({
      type: "excalidraw",
      version: 2,
      appState: {
        viewBackgroundColor: "#f8f9fa",
        gridModeEnabled: true,
      },
      elements: [{ id: inactiveImage.id }, { id: inactiveText.id }],
      files: {
        [inactiveFileId]: inactiveFileData,
      },
    });
    expect(archBoard.files[unusedFileId]).toBeUndefined();

    const copyBoard = JSON.parse(
      zipEntries.get("Architecture- Q1 (2).excalidraw")!,
    );
    expect(copyBoard).toMatchObject({
      type: "excalidraw",
      version: 2,
      files: {},
    });
    expect(copyBoard.elements).toHaveLength(1);
    expect(copyBoard.elements[0].type).toBe("ellipse");
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });
});
