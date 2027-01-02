import { useEffect, useState } from "react";

import { STORAGE_KEYS } from "./app_constants";
import { exportAllBoards } from "./data/boardExport";
import { applyBoardAction, DEFAULT_BOARD_ID, readBoards } from "./data/boards";
import { boardSearchIndex } from "./data/boardSearch";
import { LocalData } from "./data/LocalData";

import type {
  BoardExportOptions,
  BoardMenuProps,
} from "./components/BoardMenu";
import type { BoardAction } from "./data/boards";

const getBoardIdFromStorageKey = (
  key: string,
  prefix: string,
): string | null => {
  if (key === prefix) {
    return DEFAULT_BOARD_ID;
  }
  if (key.startsWith(`${prefix}:`) && key.length > prefix.length + 1) {
    return key.slice(prefix.length + 1);
  }
  return null;
};

const loadBoards = (view: Window, currentId?: string) => {
  const boards = readBoards(view.localStorage);
  const tabId =
    currentId ?? view.sessionStorage.getItem(STORAGE_KEYS.ACTIVE_BOARD);
  const lastId = view.localStorage.getItem(STORAGE_KEYS.ACTIVE_BOARD);
  const activeId =
    boards.find(({ id }) => id === tabId)?.id ??
    boards.find(({ id }) => id === lastId)?.id ??
    boards[0].id;
  return { boards, activeId };
};

export const useBoards = (view: Window): BoardMenuProps => {
  const [{ boards, activeId }, setState] = useState(() => loadBoards(view));

  useEffect(() => {
    const remember = () => {
      try {
        view.sessionStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, activeId);
        if (!view.document.hidden) {
          view.localStorage.setItem(STORAGE_KEYS.ACTIVE_BOARD, activeId);
        }
      } catch (error) {
        console.error(error);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null) {
        boardSearchIndex.invalidate();
      } else {
        const changedBoardId =
          getBoardIdFromStorageKey(event.key, STORAGE_KEYS.BOARD_SEARCH_TEXT) ??
          getBoardIdFromStorageKey(
            event.key,
            STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
          );
        if (changedBoardId) {
          boardSearchIndex.invalidate(changedBoardId);
        }
      }
      if (event.key === STORAGE_KEYS.BOARDS || event.key === null) {
        const next = loadBoards(view, activeId);
        if (next.activeId !== activeId) {
          LocalData.cancelSave();
        }
        setState(next);
      }
    };
    remember();
    view.addEventListener("focus", remember);
    view.addEventListener("storage", onStorage);
    return () => {
      view.removeEventListener("focus", remember);
      view.removeEventListener("storage", onStorage);
    };
  }, [view, activeId]);

  const run = (action: BoardAction) => {
    try {
      if (action.type !== "delete" && !LocalData.flushSave()) {
        return false;
      }
      const next = applyBoardAction(view.localStorage, activeId, action);
      if (!next) {
        return false;
      }
      if (action.type === "delete") {
        boardSearchIndex.invalidate(action.id);
        if (activeId === action.id) {
          LocalData.cancelSave();
        }
      }
      setState(next);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  return {
    boards,
    activeId,
    onSelect: (id: string) => run({ type: "select", id }),
    onCreate: (name: string, tags?: string[]) =>
      run({ type: "create", name, tags }),
    onRename: (id: string, name: string) => run({ type: "rename", id, name }),
    onDuplicate: (id: string, name: string, tags?: string[]) =>
      run({ type: "duplicate", id, name, tags }),
    onSetTags: (id: string, tags: string[]) =>
      run({ type: "setTags", id, tags }),
    onDelete: (id: string) => run({ type: "delete", id }),
    onExportAll: (options: BoardExportOptions) =>
      exportAllBoards({
        boards,
        storage: options.ownerWindow.localStorage,
        activeScene: options.activeBoard,
        getDefaultBoardName: options.getDefaultBoardName,
        ownerDocument: options.ownerDocument,
        ownerWindow: options.ownerWindow,
      }),
  };
};
