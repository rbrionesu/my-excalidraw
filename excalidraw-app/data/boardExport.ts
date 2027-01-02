import {
  getInitializedImageElements,
  getNonDeletedElements,
} from "@excalidraw/element";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";

import type { ExcalidrawElement, FileId } from "@excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";

import { LocalData, readLocalFiles } from "./LocalData";
import { importFromLocalStorage } from "./localStorage";

import type { Board } from "./boards";

export type ActiveBoardExportScene = {
  id: string;
  elements: readonly ExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
};

export type BoardExportManifestEntry = {
  id: string;
  name: string;
  tags: string[];
  file: string;
};

export type BoardsExportManifest = {
  type: "excalidraw/boards-export";
  version: 1;
  exportedAt: string;
  boards: BoardExportManifestEntry[];
};

export type ZipEntry = {
  name: string;
  data: Uint8Array;
};

export type CreateBoardsExportOptions = {
  boards: readonly Board[];
  storage: Storage;
  activeScene?: ActiveBoardExportScene;
  getDefaultBoardName: (number: number) => string;
  exportedAt?: Date;
};

export type ExportAllBoardsOptions = CreateBoardsExportOptions & {
  ownerDocument: Document;
  ownerWindow: Window & typeof globalThis;
};

const ZIP_LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const ZIP_CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const ZIP_VERSION = 20;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_STORE_METHOD = 0;

const INVALID_FILENAME_CHARS = /[<>:"/\\|?*]/g;
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_BOARD_FILENAME_LENGTH = 120;
const URL_REVOKE_DELAY_MS = 1000;

const textEncoder = new TextEncoder();

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let value = i;
    for (let bit = 0; bit < 8; bit++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

const computeCrc32 = (data: Uint8Array) => {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const toDosTimestamp = (date: Date) => {
  const year = Math.max(1980, date.getFullYear());
  const dosDate =
    ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    (date.getSeconds() >> 1);
  return { dosDate, dosTime };
};

export const createZipArchive = (
  entries: readonly ZipEntry[],
  modifiedAt: Date = new Date(),
): Uint8Array<ArrayBuffer> => {
  const { dosDate, dosTime } = toDosTimestamp(modifiedAt);
  const prepared = entries.map((entry) => {
    const nameBytes = textEncoder.encode(entry.name);
    return {
      nameBytes,
      data: entry.data,
      crc: computeCrc32(entry.data),
    };
  });

  let localSectionSize = 0;
  let centralDirectorySize = 0;
  for (const item of prepared) {
    localSectionSize += 30 + item.nameBytes.length + item.data.length;
    centralDirectorySize += 46 + item.nameBytes.length;
  }

  const totalSize = localSectionSize + centralDirectorySize + 22;
  const buffer = new ArrayBuffer(totalSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const localOffsets: number[] = [];
  let offset = 0;

  for (const item of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, ZIP_LOCAL_FILE_HEADER_SIGNATURE, true);
    view.setUint16(offset + 4, ZIP_VERSION, true);
    view.setUint16(offset + 6, ZIP_UTF8_FLAG, true);
    view.setUint16(offset + 8, ZIP_STORE_METHOD, true);
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.data.length, true);
    view.setUint32(offset + 22, item.data.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    bytes.set(item.nameBytes, offset + 30);
    offset += 30 + item.nameBytes.length;
    bytes.set(item.data, offset);
    offset += item.data.length;
  }

  const centralDirectoryOffset = offset;

  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    view.setUint32(offset, ZIP_CENTRAL_DIRECTORY_SIGNATURE, true);
    view.setUint16(offset + 4, ZIP_VERSION, true);
    view.setUint16(offset + 6, ZIP_VERSION, true);
    view.setUint16(offset + 8, ZIP_UTF8_FLAG, true);
    view.setUint16(offset + 10, ZIP_STORE_METHOD, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.data.length, true);
    view.setUint32(offset + 24, item.data.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, localOffsets[i], true);
    bytes.set(item.nameBytes, offset + 46);
    offset += 46 + item.nameBytes.length;
  }

  view.setUint32(offset, ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralDirectorySize, true);
  view.setUint32(offset + 16, centralDirectoryOffset, true);
  view.setUint16(offset + 20, 0, true);

  return bytes;
};

const stripControlChars = (value: string) => {
  let result = "";
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    result += code < 0x20 || code === 0x7f ? "-" : value[i];
  }
  return result;
};

const sanitizeBoardFilename = (name: string, fallback: string) => {
  const cleaned = stripControlChars(name)
    .replace(INVALID_FILENAME_CHARS, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, MAX_BOARD_FILENAME_LENGTH)
    .replace(/[.\s]+$/g, "");
  if (!cleaned) {
    return fallback;
  }
  if (WINDOWS_RESERVED_NAMES.test(cleaned)) {
    return `${cleaned}_`;
  }
  return cleaned;
};

export const buildBoardExportFilename = (
  name: string,
  index: number,
  usedNames: Set<string>,
) => {
  const base = sanitizeBoardFilename(name, `board-${index + 1}`);
  let candidate = `${base}.excalidraw`;
  let suffix = 2;
  while (usedNames.has(candidate.toLocaleLowerCase())) {
    candidate = `${base} (${suffix}).excalidraw`;
    suffix += 1;
  }
  usedNames.add(candidate.toLocaleLowerCase());
  return candidate;
};

const formatArchiveFilename = (date: Date) => {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `excalidraw-boards-${year}-${month}-${day}.zip`;
};

export const createBoardsExportArchive = async ({
  boards,
  storage,
  activeScene,
  getDefaultBoardName,
  exportedAt = new Date(),
}: CreateBoardsExportOptions) => {
  LocalData.flushSave();

  const usedFilenames = new Set<string>();
  const referencedFileIds = new Set<FileId>();

  const snapshots = boards.map((board, index) => {
    const name = board.name.trim() || getDefaultBoardName(index + 1);
    const file = buildBoardExportFilename(name, index, usedFilenames);
    const isActive = activeScene !== undefined && board.id === activeScene.id;
    const saved = isActive ? null : importFromLocalStorage(board.id, storage);
    const elements = isActive
      ? getNonDeletedElements(activeScene.elements)
      : getNonDeletedElements(saved!.elements);
    const appState = isActive
      ? activeScene.appState
      : saved?.appState ?? getDefaultAppState();

    for (const image of getInitializedImageElements(elements)) {
      referencedFileIds.add(image.fileId);
    }

    return {
      id: board.id,
      name,
      tags: [...(board.tags ?? [])],
      file,
      elements,
      appState,
    };
  });

  const storedFiles = await readLocalFiles([...referencedFileIds]);
  const allFiles: BinaryFiles = {
    ...storedFiles,
    ...activeScene?.files,
  };

  const manifest: BoardsExportManifest = {
    type: "excalidraw/boards-export",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    boards: snapshots.map(({ id, name, tags, file }) => ({
      id,
      name,
      tags,
      file,
    })),
  };

  const entries: ZipEntry[] = snapshots.map((snapshot) => ({
    name: snapshot.file,
    data: textEncoder.encode(
      serializeAsJSON(snapshot.elements, snapshot.appState, allFiles, "local"),
    ),
  }));

  entries.push({
    name: "boards.json",
    data: textEncoder.encode(JSON.stringify(manifest, null, 2)),
  });

  const archiveBytes = createZipArchive(entries, exportedAt);
  const blob = new Blob([archiveBytes], { type: "application/zip" });

  return {
    blob,
    filename: formatArchiveFilename(exportedAt),
    manifest,
  };
};

export const downloadBlob = (
  ownerWindow: Window & typeof globalThis,
  ownerDocument: Document,
  blob: Blob,
  filename: string,
) => {
  const url = ownerWindow.URL.createObjectURL(blob);
  const anchor = ownerDocument.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  ownerDocument.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    ownerWindow.setTimeout(() => {
      ownerWindow.URL.revokeObjectURL(url);
    }, URL_REVOKE_DELAY_MS);
  }
};

export const exportAllBoards = async (
  options: ExportAllBoardsOptions,
): Promise<boolean> => {
  try {
    const { blob, filename } = await createBoardsExportArchive(options);
    downloadBlob(options.ownerWindow, options.ownerDocument, blob, filename);
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
};
