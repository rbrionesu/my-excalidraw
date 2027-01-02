import {
  mutateElement,
  newElement,
  newFrameElement,
  newMagicFrameElement,
  newTextElement,
} from "@excalidraw/element";
import { vi } from "vitest";

import type {
  ExcalidrawElement,
  ExcalidrawTextElement,
} from "@excalidraw/element/types";

import { STORAGE_KEYS } from "../app_constants";
import {
  BOARD_SEARCH_TEXT_KEY,
  BoardSearchIndex,
  copyBoardSearchText,
  extractBoardSearchText,
  extractBoardSearchTextFromRaw,
  normalizeSearchText,
  removeBoardSearchText,
  writeBoardSearchText,
} from "../data/boardSearch";
import { boardKey } from "../data/boards";

import type { SearchableBoard } from "../data/boardSearch";

const makeText = (
  text: string,
  extra?: Partial<ExcalidrawTextElement>,
): ExcalidrawTextElement => ({
  ...newTextElement({ x: 0, y: 0, text }),
  ...extra,
});

const makeFrame = (
  name?: string,
  notes?: string,
  magic = false,
): ExcalidrawElement => {
  const base = magic
    ? newMagicFrameElement({ x: 0, y: 0, width: 400, height: 300, name })
    : newFrameElement({ x: 0, y: 0, width: 400, height: 300, name });
  if (notes === undefined) {
    return base;
  }
  return {
    ...base,
    customData: {
      presentation: {
        version: 1,
        order: 0,
        hidden: false,
        notes,
      },
    },
  };
};

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("extractBoardSearchText", () => {
  it("extracts standalone text, bound text, frames, magicframes, and slide notes", () => {
    const rect = newElement({ type: "rectangle", x: 0, y: 0 });
    const standalone = makeText("Wrapped\nlabel", {
      originalText: "  Standalone   text\nwith   spaces  ",
    });
    const fallbackText = makeText("Fallback text", { originalText: "" });
    const bound = makeText("Bound label", { containerId: rect.id });
    const frame = makeFrame("Architecture Frame", "Discuss   latency\nbudget");
    const magicFrame = makeFrame("Generated Layout", "Speaker note", true);
    const deleted = makeText("Should be ignored", { isDeleted: true });
    const deletedFrame = {
      ...makeFrame("Deleted Frame", "Deleted notes"),
      isDeleted: true,
    };

    const result = extractBoardSearchText([
      rect,
      standalone,
      fallbackText,
      bound,
      frame,
      magicFrame,
      deleted,
      deletedFrame,
    ]);

    expect(result).toBe(
      [
        "Standalone text with spaces",
        "Fallback text",
        "Bound label",
        "Architecture Frame",
        "Discuss latency budget",
        "Generated Layout",
        "Speaker note",
      ].join("\n"),
    );
  });

  it("handles malformed JSON and skips JSON.parse when no searchable element types exist", () => {
    const parseSpy = vi.spyOn(JSON, "parse");
    const shapesOnly = JSON.stringify([
      newElement({ type: "rectangle", x: 0, y: 0 }),
      newElement({ type: "ellipse", x: 10, y: 10 }),
    ]);

    expect(extractBoardSearchTextFromRaw("")).toBe("");
    expect(extractBoardSearchTextFromRaw(shapesOnly)).toBe("");
    expect(parseSpy).not.toHaveBeenCalled();

    expect(extractBoardSearchTextFromRaw('[{"type":"text"')).toBe("");
    expect(extractBoardSearchTextFromRaw('{"type":"text"}')).toBe("");
    expect(parseSpy).toHaveBeenCalledTimes(2);
  });
});

describe("normalizeSearchText", () => {
  it("normalizes ASCII case and strips diacritics", () => {
    expect(normalizeSearchText("System Architecture")).toBe(
      "system architecture",
    );
    expect(normalizeSearchText("Diseño Técnico")).toBe("diseno tecnico");
    expect(normalizeSearchText("Café Résumé")).toBe("cafe resume");
  });
});

describe("BoardSearchIndex", () => {
  it("matches case-insensitively, diacritic-insensitively, and across title, tags, and content", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "b1", name: "Roadmap Q3", tags: ["Diseño", "Frontend"] },
      { id: "b2", name: "API Gateway", tags: ["Backend"] },
    ];
    index.setBoardText("b1", "Onboarding flow\nMobile checkout");
    index.setBoardText("b2", "Diseño de microservicios\nRate limiting");

    expect(index.search(boards, "diseno")).toEqual([
      { board: boards[0], match: { source: "tag" } },
      {
        board: boards[1],
        match: {
          source: "content",
          snippet: {
            before: "",
            match: "Diseño",
            after: " de microservicios",
          },
        },
      },
    ]);

    expect(index.search(boards, "roadmap diseno checkout")).toEqual([
      {
        board: boards[0],
        match: {
          source: "content",
          snippet: {
            before: "Mobile ",
            match: "checkout",
            after: "",
          },
        },
      },
    ]);
  });

  it("does not match across separate line boundaries", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [{ id: "b1", name: "Notes" }];
    index.setBoardText("b1", "alpha\nbeta");

    expect(index.search(boards, "alphabeta")).toEqual([]);
    expect(index.search(boards, "alpha beta")).toHaveLength(1);
  });

  it("extracts concise snippets with ellipsis and accurate diacritic highlights", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "long", name: "Long" },
      { id: "decomposed", name: "Decomposed" },
    ];
    const longLine =
      "Introduction paragraph with extra padding before Diseño técnico appears in the middle of a very long sentence with trailing details";
    index.setBoardText("long", longLine);
    index.setBoardText("decomposed", "Revisar Disen\u0303o final");

    const [longResult] = index.search(boards, "diseno");
    expect(longResult.match?.source).toBe("content");
    expect(longResult.match?.snippet?.match).toBe("Diseño");
    expect(longResult.match?.snippet?.before.startsWith("…")).toBe(true);
    expect(longResult.match?.snippet?.after.endsWith("…")).toBe(true);
    const snippetLength =
      (longResult.match?.snippet?.before.replace(/^…/, "").length ?? 0) +
      (longResult.match?.snippet?.match.length ?? 0) +
      (longResult.match?.snippet?.after.replace(/…$/, "").length ?? 0);
    expect(snippetLength).toBeLessThanOrEqual(60);

    const [decomposedResult] = index.search([boards[1]], "disen");
    expect(decomposedResult.match?.snippet).toEqual({
      before: "Revisar ",
      match: "Disen\u0303",
      after: "o final",
    });
  });

  it("syncs persisted search text without JSON.parse and searches with zero storage or parse calls", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "default", name: "Main Board" },
      { id: "b2", name: "Secondary" },
    ];

    writeBoardSearchText(localStorage, "default", "Canvas overview");
    writeBoardSearchText(localStorage, "b2", "Billing architecture");

    const parseSpy = vi.spyOn(JSON, "parse");
    index.syncBoards(
      localStorage,
      boards.map((b) => b.id),
    );
    expect(parseSpy).not.toHaveBeenCalled();

    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
    const results = index.search(boards, "billing");

    expect(getItemSpy).not.toHaveBeenCalled();
    expect(parseSpy).not.toHaveBeenCalled();
    expect(results).toEqual([
      {
        board: boards[1],
        match: {
          source: "content",
          snippet: { before: "", match: "Billing", after: " architecture" },
        },
      },
    ]);
  });

  it("lazily extracts and backfills legacy boards without a persisted search index", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "legacy-1", name: "Legacy One" },
      { id: "legacy-2", name: "Legacy Two" },
    ];
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "legacy-1"),
      JSON.stringify([makeText("Migrated diagram")]),
    );
    localStorage.setItem(
      boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "legacy-2"),
      JSON.stringify([makeText("Readonly legacy")]),
    );

    index.syncBoards(localStorage, ["legacy-1"], { backfill: true });
    expect(
      localStorage.getItem(boardKey(BOARD_SEARCH_TEXT_KEY, "legacy-1")),
    ).toBe("Migrated diagram");
    expect(index.search([boards[0]], "migrated")).toHaveLength(1);

    index.syncBoards(localStorage, ["legacy-1", "legacy-2"], {
      backfill: false,
    });
    expect(
      localStorage.getItem(boardKey(BOARD_SEARCH_TEXT_KEY, "legacy-2")),
    ).toBeNull();
    expect(index.search([boards[1]], "readonly")).toHaveLength(1);
  });

  it("reflects unsaved live elements for the active board immediately", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [{ id: "active", name: "Draft" }];
    const initialElements = [makeText("Initial copy")];
    const updatedElements = [makeText("Unsaved live edit")];

    index.syncBoards(localStorage, ["active"], {
      activeBoard: { id: "active", elements: initialElements },
    });
    expect(index.search(boards, "initial")).toHaveLength(1);

    index.syncBoards(localStorage, ["active"], {
      activeBoard: { id: "active", elements: updatedElements },
    });
    expect(index.search(boards, "initial")).toHaveLength(0);
    expect(index.search(boards, "unsaved")).toHaveLength(1);

    mutateElement(updatedElements[0], new Map(), {
      text: "Mutated in place",
      originalText: "Mutated in place",
    });
    index.syncBoards(localStorage, ["active"], {
      activeBoard: { id: "active", elements: updatedElements },
    });
    expect(index.search(boards, "unsaved")).toHaveLength(0);
    expect(index.search(boards, "mutated")).toHaveLength(1);
  });

  it("refreshes entries after invalidate and prunes removed boards", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "b1", name: "First" },
      { id: "b2", name: "Second" },
    ];
    writeBoardSearchText(localStorage, "b1", "Alpha text");
    writeBoardSearchText(localStorage, "b2", "Beta text");

    index.syncBoards(localStorage, ["b1", "b2"]);
    expect(index.search(boards, "alpha")).toHaveLength(1);

    writeBoardSearchText(localStorage, "b1", "Gamma text");
    index.invalidate("b1");
    index.syncBoards(localStorage, ["b1"]);

    expect(index.search(boards, "alpha")).toHaveLength(0);
    expect(index.search(boards, "gamma")).toHaveLength(1);
    expect(index.search(boards, "beta")).toHaveLength(0);

    index.invalidate();
    expect(index.search(boards, "gamma")).toHaveLength(0);
  });

  it("combines tag filtering with ranking order (name > tag > content)", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "b1", name: "Sprint Notes", tags: ["Work"] },
      { id: "b2", name: "Archive", tags: ["Work", "Design"] },
      { id: "b3", name: "Design System", tags: ["Work"] },
      { id: "b4", name: "Design Draft", tags: ["Personal"] },
      { id: "b5", name: "UI Design", tags: ["Work"] },
    ];
    index.setBoardText("b1", "Design tokens checklist");
    index.setBoardText("b2", "Old assets");
    index.setBoardText("b3", "Buttons");
    index.setBoardText("b4", "Ideas");
    index.setBoardText("b5", "Typography");

    const results = index.search(boards, "design", ["work"]);
    expect(results.map((r) => [r.board.id, r.match?.source])).toEqual([
      ["b3", "name"],
      ["b5", "name"],
      ["b2", "tag"],
      ["b1", "content"],
    ]);

    const tagOnly = index.search(boards, "   ", ["WORK"]);
    expect(tagOnly.map((r) => [r.board.id, r.match])).toEqual([
      ["b1", null],
      ["b2", null],
      ["b3", null],
      ["b5", null],
    ]);

    const accentedBoards: SearchableBoard[] = [
      { id: "a1", name: "One", tags: ["Diseño"] },
      { id: "a2", name: "Two", tags: ["Diseno"] },
    ];
    expect(
      index.search(accentedBoards, "", ["diseño"]).map((r) => r.board.id),
    ).toEqual(["a1"]);
    expect(
      index.search(accentedBoards, "diseno").map((r) => r.board.id),
    ).toEqual(["a1", "a2"]);
  });

  it("supports #tag search queries and # prefixed selectedTags without matching bare # against tags", () => {
    const index = new BoardSearchIndex();
    const boards: SearchableBoard[] = [
      { id: "b1", name: "Deck", tags: ["slides", "work"] },
      { id: "b2", name: "Sprint #slides", tags: ["planning"] },
      { id: "b3", name: "Notes", tags: ["personal"] },
    ];
    index.setBoardText("b3", "Reference #slides in footer");

    expect(
      index.search(boards, "#slides").map((r) => [r.board.id, r.match?.source]),
    ).toEqual([
      ["b2", "name"],
      ["b1", "tag"],
      ["b3", "content"],
    ]);

    expect(
      index.search(boards, "#").map((r) => [r.board.id, r.match?.source]),
    ).toEqual([
      ["b2", "name"],
      ["b3", "content"],
    ]);

    expect(
      index.search(boards, "", ["#slides"]).map((r) => r.board.id),
    ).toEqual(["b1"]);
  });

  it("copies, removes, and safely handles storage quota errors in index helpers", () => {
    writeBoardSearchText(localStorage, "src", "Copied text");
    copyBoardSearchText(localStorage, "src", "dst");
    expect(localStorage.getItem(boardKey(BOARD_SEARCH_TEXT_KEY, "dst"))).toBe(
      "Copied text",
    );

    removeBoardSearchText(localStorage, "dst");
    expect(
      localStorage.getItem(boardKey(BOARD_SEARCH_TEXT_KEY, "dst")),
    ).toBeNull();

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    expect(() =>
      writeBoardSearchText(localStorage, "src", "Overflow"),
    ).not.toThrow();
    expect(() => copyBoardSearchText(localStorage, "src", "dst")).not.toThrow();
  });
});
