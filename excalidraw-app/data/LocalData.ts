import { clearAppStateForLocalStorage } from "@excalidraw/excalidraw/appState";
import {
  CANVAS_SEARCH_TAB,
  DEFAULT_SIDEBAR,
  debounce,
} from "@excalidraw/common";
import {
  createStore,
  entries,
  delMany,
  getMany,
  set,
  setMany,
  get,
} from "idb-keyval";

import { getNonDeletedElements } from "@excalidraw/element";

import type { LibraryPersistedData } from "@excalidraw/excalidraw/data/library";
import type { ImportedDataState } from "@excalidraw/excalidraw/data/types";
import type { ExcalidrawElement, FileId } from "@excalidraw/element/types";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
} from "@excalidraw/excalidraw/types";
import type { MaybePromise } from "@excalidraw/common/utility-types";

import { appJotaiStore, atom } from "../app-jotai";
import { SAVE_TO_LOCAL_STORAGE_TIMEOUT, STORAGE_KEYS } from "../app_constants";

import { boardExists, boardKey, DEFAULT_BOARD_ID, getBoardIds } from "./boards";
import {
  boardSearchIndex,
  extractBoardSearchText,
  writeBoardSearchText,
} from "./boardSearch";
import { FileManager } from "./FileManager";
import { FileStatusStore } from "./fileStatusStore";
import { updateBrowserStateVersion } from "./tabSync";

const filesStore = createStore("files-db", "files-store");

export const readLocalFiles = async (ids: FileId[]): Promise<BinaryFiles> => {
  const files: BinaryFiles = {};
  if (ids.length) {
    for (const file of await getMany<BinaryFileData | undefined>(
      ids,
      filesStore,
    )) {
      if (file) {
        files[file.id] = file;
      }
    }
  }
  return files;
};

export const localStorageQuotaExceededAtom = atom(false);

class LocalFileManager extends FileManager {
  clearObsoleteFiles = async (opts: {
    currentFileIds: ReadonlySet<FileId>;
  }) => {
    try {
      const files = await entries<FileId, BinaryFileData>(filesStore);
      const obsolete = new Set(
        files
          .filter(
            ([id, data]) =>
              !opts.currentFileIds.has(id) &&
              !this.savingFiles.has(id) &&
              (!data.lastRetrieved ||
                Date.now() - data.lastRetrieved > 24 * 3600 * 1000),
          )
          .map(([id]) => id),
      );
      for (const boardId of getBoardIds()) {
        if (!obsolete.size) {
          return;
        }
        const key = boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId);
        const elements = JSON.parse(localStorage.getItem(key) ?? "[]");
        if (!Array.isArray(elements)) {
          return;
        }
        for (const element of elements) {
          if (element.fileId) {
            obsolete.delete(element.fileId);
          }
        }
      }
      if (obsolete.size) {
        await delMany([...obsolete], filesStore);
        for (const id of obsolete) {
          this.savedFiles.delete(id);
        }
      }
    } catch (error) {
      console.warn(error);
    }
  };
}

let lastSave:
  | {
      boardId: string;
      elements: readonly ExcalidrawElement[];
      versions: number[];
      json: string;
    }
  | undefined;

const lastSearchTextByBoard = new Map<string, string>();

const matchesLastSave = (
  elements: readonly ExcalidrawElement[],
  previous: NonNullable<typeof lastSave>,
) => {
  const prevElements = previous.elements;
  const prevVersions = previous.versions;
  const prevLen = prevElements.length;
  let liveIndex = 0;
  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    if (element.isDeleted) {
      continue;
    }
    if (
      liveIndex >= prevLen ||
      element !== prevElements[liveIndex] ||
      element.version !== prevVersions[liveIndex]
    ) {
      return false;
    }
    liveIndex++;
  }
  return liveIndex === prevLen;
};

const saveElements = (
  elements: readonly ExcalidrawElement[],
  boardId: string,
) => {
  const key = boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId);
  const previous = lastSave;
  if (
    previous &&
    previous.boardId === boardId &&
    matchesLastSave(elements, previous) &&
    localStorage.getItem(key) === previous.json
  ) {
    return;
  }
  const live = getNonDeletedElements(elements);
  const json = JSON.stringify(live);
  localStorage.setItem(key, json);
  lastSave = {
    boardId,
    elements: live,
    versions: live.map((el) => el.version),
    json,
  };

  const searchText = extractBoardSearchText(live);
  boardSearchIndex.setBoardText(boardId, searchText);
  const searchKey = boardKey(STORAGE_KEYS.BOARD_SEARCH_TEXT, boardId);
  if (
    lastSearchTextByBoard.get(boardId) !== searchText ||
    localStorage.getItem(searchKey) === null
  ) {
    writeBoardSearchText(localStorage, boardId, searchText);
    if (localStorage.getItem(searchKey) === searchText) {
      lastSearchTextByBoard.set(boardId, searchText);
    } else {
      lastSearchTextByBoard.delete(boardId);
    }
  }
};

const saveDataStateToLocalStorage = (
  elements: readonly ExcalidrawElement[],
  appState: AppState,
  boardId: string,
) => {
  const localStorageQuotaExceeded = appJotaiStore.get(
    localStorageQuotaExceededAtom,
  );
  try {
    if (!boardExists(boardId)) {
      return false;
    }
    const _appState = clearAppStateForLocalStorage(appState);

    if (
      _appState.openSidebar?.name === DEFAULT_SIDEBAR.name &&
      _appState.openSidebar.tab === CANVAS_SEARCH_TAB
    ) {
      _appState.openSidebar = null;
    }

    saveElements(elements, boardId);
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, boardId),
      JSON.stringify(_appState),
    );
    const success = updateBrowserStateVersion(
      STORAGE_KEYS.VERSION_DATA_STATE,
      boardId,
    );
    if (localStorageQuotaExceeded) {
      appJotaiStore.set(localStorageQuotaExceededAtom, false);
    }
    return success;
  } catch (error: any) {
    // Unable to access window.localStorage
    console.error(error);
    if (isQuotaExceededError(error) && !localStorageQuotaExceeded) {
      appJotaiStore.set(localStorageQuotaExceededAtom, true);
    }
    return false;
  }
};

const isQuotaExceededError = (error: any) => {
  return (
    error instanceof DOMException &&
    (error.name === "QuotaExceededError" ||
      error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      error.name === "QUOTA_EXCEEDED_ERR" ||
      error.code === 22 ||
      error.code === 1014)
  );
};

export class LocalData {
  private static saveSucceeded = true;

  private static _save = debounce(
    async (
      elements: readonly ExcalidrawElement[],
      appState: AppState,
      files: BinaryFiles,
      onFilesSaved: () => void,
      boardId: string,
    ) => {
      this.saveSucceeded = saveDataStateToLocalStorage(
        elements,
        appState,
        boardId,
      );

      const hasPendingImages = await this.fileStorage.saveFiles({
        elements,
        files,
      });
      if (hasPendingImages) {
        onFilesSaved();
      }
    },
    SAVE_TO_LOCAL_STORAGE_TIMEOUT,
  );

  /** Saves DataState, including files. Bails if saving is paused */
  static save = (
    elements: readonly ExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles,
    onFilesSaved: () => void,
    boardId: string = DEFAULT_BOARD_ID,
  ) => {
    // we need to make the `isSavePaused` check synchronously (undebounced)
    if (!this.isSavePaused()) {
      this._save(elements, appState, files, onFilesSaved, boardId);
    }
  };

  static flushSave = () => {
    this._save.flush();
    return this.saveSucceeded;
  };

  static cancelSave = () => {
    this._save.cancel();
    this.saveSucceeded = true;
    lastSave = undefined;
    lastSearchTextByBoard.clear();
    appJotaiStore.set(localStorageQuotaExceededAtom, false);
  };

  static isSavePaused = () => {
    return document.hidden;
  };

  // ---------------------------------------------------------------------------

  static fileStorage = new LocalFileManager({
    onFileStatusChange: FileStatusStore.updateStatuses.bind(FileStatusStore),
    getFiles(ids) {
      return getMany(ids, filesStore).then(
        async (filesData: (BinaryFileData | undefined)[]) => {
          const loadedFiles: BinaryFileData[] = [];
          const erroredFiles = new Map<FileId, true>();

          const filesToSave: [FileId, BinaryFileData][] = [];

          filesData.forEach((data, index) => {
            const id = ids[index];
            if (data) {
              const _data: BinaryFileData = {
                ...data,
                lastRetrieved: Date.now(),
              };
              filesToSave.push([id, _data]);
              loadedFiles.push(_data);
            } else {
              erroredFiles.set(id, true);
            }
          });

          try {
            // save loaded files back to storage with updated `lastRetrieved`
            setMany(filesToSave, filesStore);
          } catch (error) {
            console.warn(error);
          }

          return { loadedFiles, erroredFiles };
        },
      );
    },
    async saveFiles({ addedFiles }) {
      const savedFiles = new Map<FileId, BinaryFileData>();

      // before we use `storage` event synchronization, let's update the flag
      // optimistically. Hopefully nothing fails, and an IDB read executed
      // before an IDB write finishes will read the latest value.
      updateBrowserStateVersion(STORAGE_KEYS.VERSION_FILES);

      await Promise.all(
        [...addedFiles].map(async ([id, fileData]) => {
          try {
            await set(id, fileData, filesStore);
            savedFiles.set(id, fileData);
          } catch (error: any) {
            console.error(error);
          }
        }),
      );

      return savedFiles;
    },
  });
}
export class LibraryIndexedDBAdapter {
  /** IndexedDB database and store name */
  private static idb_name = STORAGE_KEYS.IDB_LIBRARY;
  /** library data store key */
  private static key = "libraryData";

  private static store = createStore(
    `${LibraryIndexedDBAdapter.idb_name}-db`,
    `${LibraryIndexedDBAdapter.idb_name}-store`,
  );

  static async load() {
    const IDBData = await get<LibraryPersistedData>(
      LibraryIndexedDBAdapter.key,
      LibraryIndexedDBAdapter.store,
    );

    return IDBData || null;
  }

  static save(data: LibraryPersistedData): MaybePromise<void> {
    return set(
      LibraryIndexedDBAdapter.key,
      data,
      LibraryIndexedDBAdapter.store,
    );
  }
}

/** LS Adapter used only for migrating LS library data
 * to indexedDB */
export class LibraryLocalStorageMigrationAdapter {
  static load() {
    const LSData = localStorage.getItem(
      STORAGE_KEYS.__LEGACY_LOCAL_STORAGE_LIBRARY,
    );
    if (LSData != null) {
      const libraryItems: ImportedDataState["libraryItems"] =
        JSON.parse(LSData);
      if (libraryItems) {
        return { libraryItems };
      }
    }
    return null;
  }
  static clear() {
    localStorage.removeItem(STORAGE_KEYS.__LEGACY_LOCAL_STORAGE_LIBRARY);
  }
}
