import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { newElementWith } from "@excalidraw/element";
import { isInitializedImageElement } from "@excalidraw/element";

import type {
  ExcalidrawElement,
  FileId,
  InitializedExcalidrawImageElement,
} from "@excalidraw/element/types";
import type {
  BinaryFileData,
  ExcalidrawImperativeAPI,
  BinaryFiles,
} from "@excalidraw/excalidraw/types";

type FileVersion = Required<BinaryFileData>["version"];

export class FileManager {
  protected savingFiles = new Map<
    FileId,
    { version: FileVersion; write: Promise<Map<FileId, BinaryFileData>> }
  >();
  protected savedFiles = new Map<FileId, FileVersion>();

  private _getFiles;
  private _saveFiles;
  private _onFileStatusChange;

  constructor({
    getFiles,
    saveFiles,
    onFileStatusChange,
  }: {
    getFiles: (fileIds: FileId[]) => Promise<{
      loadedFiles: BinaryFileData[];
      erroredFiles: Map<FileId, true>;
    }>;
    saveFiles: (data: {
      addedFiles: Map<FileId, BinaryFileData>;
    }) => Promise<Map<FileId, BinaryFileData>>;
    onFileStatusChange?: (
      updates: Array<[FileId, "loading" | "loaded" | "error"]>,
    ) => void;
  }) {
    this._getFiles = getFiles;
    this._saveFiles = saveFiles;
    this._onFileStatusChange = onFileStatusChange;
  }

  private isFileSavedOrBeingSaved = (file: BinaryFileData) => {
    const fileVersion = this.getFileVersion(file);
    return (
      this.savedFiles.get(file.id) === fileVersion ||
      this.savingFiles.get(file.id)?.version === fileVersion
    );
  };

  private getFileVersion = (file: BinaryFileData) => {
    return file.version ?? 1;
  };

  saveFiles = async ({
    elements,
    files,
  }: {
    elements: readonly ExcalidrawElement[];
    files: BinaryFiles;
  }) => {
    const addedFiles: Map<FileId, BinaryFileData> = new Map();
    let hasPendingImages = false;

    for (const element of elements) {
      if (!isInitializedImageElement(element)) {
        continue;
      }
      hasPendingImages ||= element.status === "pending";
      const fileData = files[element.fileId];
      if (fileData && !this.isFileSavedOrBeingSaved(fileData)) {
        addedFiles.set(element.fileId, fileData);
      }
    }

    if (!addedFiles.size) {
      return hasPendingImages;
    }

    const write = this._saveFiles({ addedFiles });
    for (const [id, file] of addedFiles) {
      this.savingFiles.set(id, { version: this.getFileVersion(file), write });
    }

    try {
      const savedFiles = await write;

      for (const [fileId, fileData] of savedFiles) {
        this.savedFiles.set(fileId, this.getFileVersion(fileData));
      }

      return hasPendingImages;
    } finally {
      for (const [fileId] of addedFiles) {
        if (this.savingFiles.get(fileId)?.write === write) {
          this.savingFiles.delete(fileId);
        }
      }
    }
  };

  getFiles = async (
    ids: FileId[],
  ): Promise<{
    loadedFiles: BinaryFileData[];
    erroredFiles: Map<FileId, true>;
  }> => {
    if (!ids.length) {
      return {
        loadedFiles: [],
        erroredFiles: new Map(),
      };
    }
    this._onFileStatusChange?.(ids.map((id) => [id, "loading"]));

    const pending = ids.map((id) => this.savingFiles.get(id)?.write);
    if (pending.some(Boolean)) {
      await Promise.allSettled(pending);
    }
    const { loadedFiles, erroredFiles } = await this._getFiles(ids);

    for (const file of loadedFiles) {
      this.savedFiles.set(file.id, this.getFileVersion(file));
    }

    this._onFileStatusChange?.([
      ...loadedFiles.map((f) => [f.id, "loaded"] as [FileId, "loaded"]),
      ...[...erroredFiles.keys()].map(
        (id) => [id, "error"] as [FileId, "error"],
      ),
    ]);

    return { loadedFiles, erroredFiles };
  };

  shouldPreventUnload = (_elements?: readonly ExcalidrawElement[]) =>
    this.savingFiles.size > 0;

  /**
   * helper to determine if image element status needs updating
   */
  shouldUpdateImageElementStatus = (
    element: ExcalidrawElement,
  ): element is InitializedExcalidrawImageElement => {
    return (
      isInitializedImageElement(element) &&
      this.savedFiles.has(element.fileId) &&
      element.status === "pending"
    );
  };
}

export const updateStaleImageStatuses = (params: {
  excalidrawAPI: ExcalidrawImperativeAPI;
  erroredFiles: Map<FileId, true>;
}) => {
  if (!params.erroredFiles.size) {
    return;
  }
  params.excalidrawAPI.updateScene({
    elements: params.excalidrawAPI
      .getSceneElementsIncludingDeleted()
      .map((element) => {
        if (
          isInitializedImageElement(element) &&
          params.erroredFiles.has(element.fileId)
        ) {
          return newElementWith(element, {
            status: "error",
          });
        }
        return element;
      }),
    captureUpdate: CaptureUpdateAction.NEVER,
  });
};
