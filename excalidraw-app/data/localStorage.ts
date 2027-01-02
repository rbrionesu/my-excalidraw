import {
  clearAppStateForLocalStorage,
  getDefaultAppState,
} from "@excalidraw/excalidraw/appState";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";

import { STORAGE_KEYS } from "../app_constants";

import { boardKey, DEFAULT_BOARD_ID } from "./boards";

export const importFromLocalStorage = (
  boardId: string = DEFAULT_BOARD_ID,
  storage: Storage = localStorage,
) => {
  let savedElements = null;
  let savedState = null;

  try {
    savedElements = storage.getItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId),
    );
    savedState = storage.getItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, boardId),
    );
  } catch (error: any) {
    // Unable to access localStorage
    console.error(error);
  }

  let elements: ExcalidrawElement[] = [];
  if (savedElements) {
    try {
      const parsed = JSON.parse(savedElements);
      if (Array.isArray(parsed)) {
        elements = parsed;
      }
    } catch (error: any) {
      console.error(error);
      // Do nothing because elements array is already empty
    }
  }

  let appState = null;
  if (savedState) {
    try {
      appState = {
        ...getDefaultAppState(),
        ...clearAppStateForLocalStorage(
          JSON.parse(savedState) as Partial<AppState>,
        ),
      };
    } catch (error: any) {
      console.error(error);
      // Do nothing because appState is already null
    }
  }
  return { elements, appState };
};

export const getElementsStorageSize = (boardId: string = DEFAULT_BOARD_ID) => {
  try {
    const elements = localStorage.getItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId),
    );
    const elementsSize = elements?.length || 0;
    return elementsSize;
  } catch (error: any) {
    console.error(error);
    return 0;
  }
};

export const getTotalStorageSize = (boardId: string = DEFAULT_BOARD_ID) => {
  try {
    const appState = localStorage.getItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, boardId),
    );

    const appStateSize = appState?.length || 0;

    return appStateSize + getElementsStorageSize(boardId);
  } catch (error: any) {
    console.error(error);
    return 0;
  }
};
