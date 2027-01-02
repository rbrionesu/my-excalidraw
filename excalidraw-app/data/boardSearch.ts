import { getSceneVersion } from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { STORAGE_KEYS } from "../app_constants";

import { boardKey } from "./boards";

export const BOARD_SEARCH_TEXT_KEY = STORAGE_KEYS.BOARD_SEARCH_TEXT;

const NON_ASCII_RE = /[\u0080-\uffff]/;
const DIACRITICS_RE = /[\u0300-\u036f]/g;
const WHITESPACE_RUN_RE = /\s+/g;
const SNIPPET_MAX_LENGTH = 60;

export type SearchableBoard = {
  id: string;
  name: string;
  tags?: readonly string[];
};

export type BoardSearchSnippet = {
  before: string;
  match: string;
  after: string;
};

export type BoardSearchMatch = {
  source: "name" | "tag" | "content";
  snippet?: BoardSearchSnippet;
};

export type BoardSearchResult<T extends SearchableBoard = SearchableBoard> = {
  board: T;
  match: BoardSearchMatch | null;
};

type IndexedBoardEntry = {
  source: "live" | "index" | "raw";
  liveElements?: readonly ExcalidrawElement[];
  liveVersion?: number;
  rawIndex?: string;
  rawElements?: string | null;
  lines: string[];
  normalizedLines: string[];
  normalizedFlat: string;
};

export const normalizeSearchText = (value: string): string =>
  NON_ASCII_RE.test(value)
    ? value.normalize("NFD").replace(DIACRITICS_RE, "").toLowerCase()
    : value.toLowerCase();

const cleanSearchPiece = (value: string): string =>
  value.trim().replace(WHITESPACE_RUN_RE, " ");

const pushCleanedLine = (lines: string[], value: unknown): void => {
  if (typeof value !== "string" || !value) {
    return;
  }
  const cleaned = cleanSearchPiece(value);
  if (cleaned) {
    lines.push(cleaned);
  }
};

const getSlideNotes = (element: ExcalidrawElement): unknown => {
  const presentation = element.customData?.presentation;
  if (
    !presentation ||
    typeof presentation !== "object" ||
    Array.isArray(presentation)
  ) {
    return undefined;
  }
  return (presentation as { notes?: unknown }).notes;
};

export const extractBoardSearchText = (
  elements: readonly ExcalidrawElement[],
): string => {
  const lines: string[] = [];
  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    if (!element || element.isDeleted) {
      continue;
    }
    if (element.type === "text") {
      pushCleanedLine(lines, element.originalText || element.text);
    } else if (element.type === "frame" || element.type === "magicframe") {
      pushCleanedLine(lines, element.name);
      pushCleanedLine(lines, getSlideNotes(element));
    }
  }
  return lines.join("\n");
};

export const extractBoardSearchTextFromRaw = (raw: string): string => {
  if (
    !raw ||
    (!raw.includes('"text"') &&
      !raw.includes('"frame"') &&
      !raw.includes('"magicframe"'))
  ) {
    return "";
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? extractBoardSearchText(parsed) : "";
  } catch {
    return "";
  }
};

export const writeBoardSearchText = (
  storage: Storage,
  boardId: string,
  text: string,
): void => {
  try {
    storage.setItem(boardKey(BOARD_SEARCH_TEXT_KEY, boardId), text);
  } catch {}
};

export const removeBoardSearchText = (
  storage: Storage,
  boardId: string,
): void => {
  try {
    storage.removeItem(boardKey(BOARD_SEARCH_TEXT_KEY, boardId));
  } catch {}
};

export const copyBoardSearchText = (
  storage: Storage,
  sourceId: string,
  targetId: string,
): void => {
  try {
    const value = storage.getItem(boardKey(BOARD_SEARCH_TEXT_KEY, sourceId));
    if (value !== null) {
      storage.setItem(boardKey(BOARD_SEARCH_TEXT_KEY, targetId), value);
    }
  } catch {}
};

const buildIndexedEntry = (
  source: IndexedBoardEntry["source"],
  text: string,
  meta: {
    liveElements?: readonly ExcalidrawElement[];
    liveVersion?: number;
    rawIndex?: string;
    rawElements?: string | null;
  },
): IndexedBoardEntry => {
  const lines: string[] = [];
  const normalizedLines: string[] = [];
  if (text) {
    const rawLines = text.split("\n");
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (line) {
        lines.push(line);
        normalizedLines.push(normalizeSearchText(line));
      }
    }
  }
  return {
    source,
    ...meta,
    lines,
    normalizedLines,
    normalizedFlat: normalizedLines.join("\u0000"),
  };
};

const tokenizeQuery = (normalizedQuery: string): string[] =>
  normalizedQuery.split(WHITESPACE_RUN_RE);

const matchesAnyTag = (
  normalizedTags: readonly string[],
  token: string,
): boolean => {
  for (let i = 0; i < normalizedTags.length; i++) {
    if (normalizedTags[i].includes(token)) {
      return true;
    }
  }
  return false;
};

const hasAllRequiredTags = (
  normalizedTags: readonly string[],
  requiredTags: ReadonlySet<string>,
): boolean => {
  if (normalizedTags.length < requiredTags.size) {
    return false;
  }
  for (const required of requiredTags) {
    if (!normalizedTags.includes(required)) {
      return false;
    }
  }
  return true;
};

const mapNormalizedRange = (
  original: string,
  normStart: number,
  normEnd: number,
): [number, number] => {
  if (!NON_ASCII_RE.test(original)) {
    return [normStart, normEnd];
  }
  let normPos = 0;
  let origStart = -1;
  let origEnd = original.length;
  let i = 0;
  while (i < original.length) {
    const code = original.charCodeAt(i);
    const step =
      code >= 0xd800 && code <= 0xdbff && i + 1 < original.length ? 2 : 1;
    const normalizedPiece = normalizeSearchText(original.slice(i, i + step));
    const nextNormPos = normPos + normalizedPiece.length;

    if (origStart === -1 && nextNormPos > normStart) {
      origStart = i;
    }
    if (origStart !== -1 && nextNormPos >= normEnd) {
      origEnd = i + step;
      while (origEnd < original.length) {
        const nextCode = original.charCodeAt(origEnd);
        const nextStep =
          nextCode >= 0xd800 &&
          nextCode <= 0xdbff &&
          origEnd + 1 < original.length
            ? 2
            : 1;
        if (
          normalizeSearchText(original.slice(origEnd, origEnd + nextStep))
            .length === 0
        ) {
          origEnd += nextStep;
        } else {
          break;
        }
      }
      break;
    }

    normPos = nextNormPos;
    i += step;
  }
  if (origStart === -1) {
    return [0, 0];
  }
  return [origStart, origEnd];
};

const buildSnippet = (
  entry: IndexedBoardEntry,
  token: string,
): BoardSearchSnippet | undefined => {
  for (let i = 0; i < entry.normalizedLines.length; i++) {
    const normalizedLine = entry.normalizedLines[i];
    const matchIndex = normalizedLine.indexOf(token);
    if (matchIndex === -1) {
      continue;
    }
    const originalLine = entry.lines[i];
    const [matchStart, matchEnd] = mapNormalizedRange(
      originalLine,
      matchIndex,
      matchIndex + token.length,
    );
    const match = originalLine.slice(matchStart, matchEnd);
    const contextBudget = Math.max(0, SNIPPET_MAX_LENGTH - match.length);
    const halfBudget = Math.floor(contextBudget / 2);

    let windowStart = Math.max(0, matchStart - halfBudget);
    const windowEnd = Math.min(
      originalLine.length,
      matchEnd + (contextBudget - (matchStart - windowStart)),
    );
    if (windowEnd - windowStart < SNIPPET_MAX_LENGTH) {
      windowStart = Math.max(0, windowEnd - SNIPPET_MAX_LENGTH);
    }

    const beforeRaw = originalLine.slice(windowStart, matchStart);
    const afterRaw = originalLine.slice(matchEnd, windowEnd);

    return {
      before: windowStart > 0 ? `…${beforeRaw}` : beforeRaw,
      match,
      after: windowEnd < originalLine.length ? `${afterRaw}…` : afterRaw,
    };
  }
  return undefined;
};

export class BoardSearchIndex {
  private entries = new Map<string, IndexedBoardEntry>();

  setBoardElements(
    boardId: string,
    elements: readonly ExcalidrawElement[],
  ): void {
    const liveVersion = getSceneVersion(elements);
    const existing = this.entries.get(boardId);
    if (
      existing?.source === "live" &&
      existing.liveElements === elements &&
      existing.liveVersion === liveVersion
    ) {
      return;
    }
    const text = extractBoardSearchText(elements);
    this.entries.set(
      boardId,
      buildIndexedEntry("live", text, { liveElements: elements, liveVersion }),
    );
  }

  setBoardText(boardId: string, text: string): void {
    const existing = this.entries.get(boardId);
    if (existing?.source === "index" && existing.rawIndex === text) {
      return;
    }
    this.entries.set(
      boardId,
      buildIndexedEntry("index", text, { rawIndex: text }),
    );
  }

  invalidate(boardId?: string): void {
    if (boardId === undefined) {
      this.entries.clear();
    } else {
      this.entries.delete(boardId);
    }
  }

  syncBoards(
    storage: Storage,
    boardIds: readonly string[],
    options?: {
      activeBoard?: { id: string; elements: readonly ExcalidrawElement[] };
      backfill?: boolean;
    },
  ): void {
    const boardIdSet = new Set(boardIds);
    for (const id of this.entries.keys()) {
      if (!boardIdSet.has(id)) {
        this.entries.delete(id);
      }
    }

    const activeBoard = options?.activeBoard;
    if (activeBoard) {
      this.setBoardElements(activeBoard.id, activeBoard.elements);
    }

    const shouldBackfill = options?.backfill !== false;
    for (let i = 0; i < boardIds.length; i++) {
      const boardId = boardIds[i];
      if (activeBoard && boardId === activeBoard.id) {
        continue;
      }
      const persisted = storage.getItem(
        boardKey(BOARD_SEARCH_TEXT_KEY, boardId),
      );
      const existing = this.entries.get(boardId);
      if (persisted !== null) {
        if (existing?.source === "index" && existing.rawIndex === persisted) {
          continue;
        }
        this.setBoardText(boardId, persisted);
        continue;
      }

      const raw = storage.getItem(
        boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId),
      );
      if (existing?.source === "raw" && existing.rawElements === raw) {
        continue;
      }
      const text = extractBoardSearchTextFromRaw(raw ?? "");
      if (shouldBackfill && raw !== null) {
        writeBoardSearchText(storage, boardId, text);
        this.entries.set(
          boardId,
          buildIndexedEntry("index", text, { rawIndex: text }),
        );
      } else {
        this.entries.set(
          boardId,
          buildIndexedEntry("raw", text, { rawElements: raw }),
        );
      }
    }
  }

  search<T extends SearchableBoard>(
    boards: readonly T[],
    query: string,
    selectedTags?: readonly string[],
  ): BoardSearchResult<T>[] {
    const requiredTags = new Set<string>();
    if (selectedTags?.length) {
      for (let i = 0; i < selectedTags.length; i++) {
        const normalized = selectedTags[i]
          .trim()
          .replace(/^#+\s*/, "")
          .toLocaleLowerCase();
        if (normalized) {
          requiredTags.add(normalized);
        }
      }
    }

    const normalizedQuery = normalizeSearchText(query.trim());
    if (!normalizedQuery) {
      const results: BoardSearchResult<T>[] = [];
      for (let i = 0; i < boards.length; i++) {
        const board = boards[i];
        if (requiredTags.size > 0) {
          const exactTags = (board.tags ?? []).map((tag) =>
            tag.toLocaleLowerCase(),
          );
          if (!hasAllRequiredTags(exactTags, requiredTags)) {
            continue;
          }
        }
        results.push({ board, match: null });
      }
      return results;
    }

    const tokens = tokenizeQuery(normalizedQuery);
    const nameMatches: BoardSearchResult<T>[] = [];
    const tagMatches: BoardSearchResult<T>[] = [];
    const contentMatches: BoardSearchResult<T>[] = [];

    for (let i = 0; i < boards.length; i++) {
      const board = boards[i];
      if (requiredTags.size > 0) {
        const exactTags = (board.tags ?? []).map((tag) =>
          tag.toLocaleLowerCase(),
        );
        if (!hasAllRequiredTags(exactTags, requiredTags)) {
          continue;
        }
      }
      const normalizedTags = board.tags?.length
        ? board.tags.map(normalizeSearchText)
        : [];

      const normalizedName = normalizeSearchText(board.name);
      const entry = this.entries.get(board.id);
      const normalizedFlat = entry?.normalizedFlat ?? "";

      let allInName = true;
      let allInNameOrTags = true;
      let firstContentToken: string | undefined;
      let matchedAll = true;

      for (let t = 0; t < tokens.length; t++) {
        const token = tokens[t];
        if (normalizedName.includes(token)) {
          continue;
        }
        allInName = false;
        const tagToken = token.startsWith("#") ? token.slice(1) : token;
        if (tagToken.length > 0 && matchesAnyTag(normalizedTags, tagToken)) {
          continue;
        }
        allInNameOrTags = false;
        if (normalizedFlat && normalizedFlat.includes(token)) {
          if (firstContentToken === undefined) {
            firstContentToken = token;
          }
          continue;
        }
        matchedAll = false;
        break;
      }

      if (!matchedAll) {
        continue;
      }

      if (allInName) {
        nameMatches.push({ board, match: { source: "name" } });
      } else if (allInNameOrTags) {
        tagMatches.push({ board, match: { source: "tag" } });
      } else if (entry && firstContentToken !== undefined) {
        contentMatches.push({
          board,
          match: {
            source: "content",
            snippet: buildSnippet(entry, firstContentToken),
          },
        });
      }
    }

    return [...nameMatches, ...tagMatches, ...contentMatches];
  }
}

export const boardSearchIndex = new BoardSearchIndex();
