import { UI } from "@excalidraw/excalidraw/tests/helpers/ui";
import { newElement, newTextElement } from "@excalidraw/element";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";
import { STORAGE_KEYS } from "../app_constants";
import { LocalData } from "../data/LocalData";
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
});
