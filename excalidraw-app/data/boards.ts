import { randomId } from "@excalidraw/common";

import { STORAGE_KEYS } from "../app_constants";

export type Board = { id: string; name: string; tags?: string[] };

export const DEFAULT_BOARD_ID = "default";

export const MAX_BOARD_TAG_LENGTH = 32;

export const normalizeBoardTag = (tag: string): string =>
  tag
    .trim()
    .replace(/^#+\s*/, "")
    .replace(/\s+/g, " ")
    .slice(0, MAX_BOARD_TAG_LENGTH)
    .trim();

export const normalizeBoardTags = (tags?: readonly string[]): string[] => {
  if (!tags?.length) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = normalizeBoardTag(raw);
    if (!tag) {
      continue;
    }
    const key = tag.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(tag);
    }
  }
  return result;
};

export const getAllBoardTags = (boards: readonly Board[]): string[] =>
  normalizeBoardTags(boards.flatMap((board) => board.tags ?? [])).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );

const withTags = (
  board: { id: string; name: string },
  tags?: readonly string[],
): Board => {
  const normalized = normalizeBoardTags(tags);
  return normalized.length
    ? { id: board.id, name: board.name, tags: normalized }
    : { id: board.id, name: board.name };
};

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
          typeof board.name === "string" &&
          (board.tags === undefined ||
            (Array.isArray(board.tags) &&
              board.tags.every((tag: unknown) => typeof tag === "string"))),
      ) &&
      new Set(boards.map(({ id }) => id)).size === boards.length
    ) {
      return boards.map((board) => withTags(board, board.tags));
    }
  } catch (error) {
    console.warn(error);
  }
  return recoverBoards(storage);
};

let cachedBoardsRaw: string | null | undefined;
let cachedBoardIdList: string[] | undefined;
let cachedBoardIdSet: Set<string> | undefined;

const getCachedLocalBoardIds = () => {
  const raw = localStorage.getItem(STORAGE_KEYS.BOARDS);
  if (
    raw !== null &&
    raw === cachedBoardsRaw &&
    cachedBoardIdList &&
    cachedBoardIdSet
  ) {
    return { list: cachedBoardIdList, set: cachedBoardIdSet };
  }
  const list = readBoards(localStorage).map(({ id }) => id);
  const set = new Set(list);
  if (raw !== null) {
    cachedBoardsRaw = raw;
    cachedBoardIdList = list;
    cachedBoardIdSet = set;
  } else {
    cachedBoardsRaw = undefined;
    cachedBoardIdList = undefined;
    cachedBoardIdSet = undefined;
  }
  return { list, set };
};

export const getBoardIds = () => getCachedLocalBoardIds().list;

export const boardExists = (id: string) => getCachedLocalBoardIds().set.has(id);

export const clearBoard = (storage: Storage, id: string) => {
  for (const key of [
    STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
    STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
    STORAGE_KEYS.VERSION_DATA_STATE,
    STORAGE_KEYS.BOARD_SEARCH_TEXT,
  ]) {
    storage.removeItem(boardKey(key, id));
  }
};

export type BoardAction =
  | { type: "select" | "delete"; id: string }
  | { type: "rename"; id: string; name: string }
  | { type: "duplicate"; id: string; name: string; tags?: string[] }
  | { type: "create"; name: string; tags?: string[] }
  | { type: "setTags"; id: string; tags: string[] };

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
      const source =
        action.type === "duplicate"
          ? boards.find((board) => board.id === action.id)
          : undefined;
      const tags =
        action.type === "duplicate"
          ? action.tags !== undefined
            ? action.tags
            : source?.tags
          : action.tags;
      boards.push(withTags({ id, name: action.name.trim() }, tags));
      try {
        if (action.type === "duplicate") {
          for (const key of [
            STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
            STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
            STORAGE_KEYS.BOARD_SEARCH_TEXT,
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
    case "setTags":
      boards = boards.map((board) =>
        board.id === action.id
          ? withTags({ id: board.id, name: board.name }, action.tags)
          : board,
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
