import { useEffect, useState } from "react";

import { STORAGE_KEYS } from "./app_constants";
import { applyBoardAction, readBoards } from "./data/boards";
import { LocalData } from "./data/LocalData";

import type { BoardAction } from "./data/boards";
import type { BoardMenuProps } from "./components/BoardMenu";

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
      if (action.type === "delete" && activeId === action.id) {
        LocalData.cancelSave();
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
    onSelect: (id) => run({ type: "select", id }),
    onCreate: (name) => run({ type: "create", name }),
    onRename: (id, name) => run({ type: "rename", id, name }),
    onDuplicate: (id, name) => run({ type: "duplicate", id, name }),
    onDelete: (id) => run({ type: "delete", id }),
  };
};
