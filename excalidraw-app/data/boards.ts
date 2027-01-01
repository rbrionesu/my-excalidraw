import { randomId } from "@excalidraw/common";

import { STORAGE_KEYS } from "../app_constants";

export type Board = { id: string; name: string };

export const DEFAULT_BOARD_ID = "default";

export const boardKey = (key: string, id: string) =>
  id === DEFAULT_BOARD_ID ? key : `${key}:${id}`;

const recoverBoards = (storage: Storage): Board[] => {
  const scene = STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS;
  const ids = new Set<string>();
  if (storage.getItem(scene) !== null) {
    ids.add(DEFAULT_BOARD_ID);
  }
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(`${scene}:`) && key.length > scene.length + 1) {
      ids.add(key.slice(scene.length + 1));
    }
  }
  if (!ids.size) {
    ids.add(DEFAULT_BOARD_ID);
  }
  return Array.from(ids, (id) => ({ id, name: "" }));
};

export const readBoards = (storage: Storage): Board[] => {
  const raw = storage.getItem(STORAGE_KEYS.BOARDS);
  if (raw === null) {
    return [{ id: DEFAULT_BOARD_ID, name: "" }];
  }
  try {
    const boards = JSON.parse(raw);
    if (
      Array.isArray(boards) &&
      boards.length &&
      boards.every(
        (board) =>
          typeof board?.id === "string" &&
          board.id &&
          typeof board.name === "string",
      ) &&
      new Set(boards.map(({ id }) => id)).size === boards.length
    ) {
      return boards;
    }
  } catch (error) {
    console.warn(error);
  }
  return recoverBoards(storage);
};

export const getBoardIds = () => readBoards(localStorage).map(({ id }) => id);

export const boardExists = (id: string) => getBoardIds().includes(id);

export const clearBoard = (storage: Storage, id: string) => {
  for (const key of [
    STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
    STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
    STORAGE_KEYS.VERSION_DATA_STATE,
  ]) {
    storage.removeItem(boardKey(key, id));
  }
};

export type BoardAction =
  | { type: "select" | "delete"; id: string }
  | { type: "rename" | "duplicate"; id: string; name: string }
  | { type: "create"; name: string };

export const applyBoardAction = (
  storage: Storage,
  activeId: string,
  action: BoardAction,
) => {
  let boards = readBoards(storage);
  if (
    ("id" in action && !boards.some(({ id }) => id === action.id)) ||
    ("name" in action && !action.name.trim())
  ) {
    return null;
  }
  const saveBoards = () =>
    storage.setItem(STORAGE_KEYS.BOARDS, JSON.stringify(boards));

  switch (action.type) {
    case "select":
      activeId = action.id;
      break;
    case "create":
    case "duplicate": {
      const id = randomId();
      boards.push({ id, name: action.name.trim() });
      try {
        if (action.type === "duplicate") {
          for (const key of [
            STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
            STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
          ]) {
            const value = storage.getItem(boardKey(key, action.id));
            if (value !== null) {
              storage.setItem(boardKey(key, id), value);
            }
          }
        }
        saveBoards();
      } catch (error) {
        clearBoard(storage, id);
        throw error;
      }
      activeId = id;
      break;
    }
    case "rename":
      boards = boards.map((board) =>
        board.id === action.id ? { ...board, name: action.name.trim() } : board,
      );
      saveBoards();
      break;
    case "delete":
      if (boards.length === 1) {
        return null;
      }
      boards = boards.filter((board) => board.id !== action.id);
      saveBoards();
      clearBoard(storage, action.id);
      if (action.id === activeId) {
        activeId = boards[0].id;
      }
      break;
  }
  return { boards, activeId };
};
