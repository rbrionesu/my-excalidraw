import { STORAGE_KEYS } from "../app_constants";

import { boardKey, DEFAULT_BOARD_ID } from "./boards";

type BrowserStateTypes =
  | typeof STORAGE_KEYS.VERSION_DATA_STATE
  | typeof STORAGE_KEYS.VERSION_FILES;

const localStateVersions = new Map<string, number>();

const versionKey = (type: BrowserStateTypes, boardId: string) =>
  type === STORAGE_KEYS.VERSION_FILES ? type : boardKey(type, boardId);

export const isBrowserStorageStateNewer = (
  type: BrowserStateTypes,
  boardId: string = DEFAULT_BOARD_ID,
) => {
  const key = versionKey(type, boardId);
  const storageTimestamp = Number(localStorage.getItem(key) ?? -1);
  return storageTimestamp > (localStateVersions.get(key) ?? -1);
};

export const updateBrowserStateVersion = (
  type: BrowserStateTypes,
  boardId: string = DEFAULT_BOARD_ID,
) => {
  const key = versionKey(type, boardId);
  const timestamp = Date.now();
  try {
    localStorage.setItem(key, JSON.stringify(timestamp));
    localStateVersions.set(key, timestamp);
    return true;
  } catch (error) {
    console.error("Error while updating browser state version", error);
    return false;
  }
};
