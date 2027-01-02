import {
  newArrowElement,
  newElement,
  newFrameElement,
  newTextElement,
} from "@excalidraw/element";
import { bench } from "vitest";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { STORAGE_KEYS } from "../app_constants";
import {
  BoardSearchIndex,
  extractBoardSearchText,
  extractBoardSearchTextFromRaw,
  normalizeSearchText,
  writeBoardSearchText,
} from "../data/boardSearch";
import { boardKey } from "../data/boards";

import type { SearchableBoard } from "../data/boardSearch";

const BOARD_COUNT = 50;
const ELEMENTS_PER_BOARD = 500;

const createBoardElements = (boardIndex: number): ExcalidrawElement[] => {
  const elements: ExcalidrawElement[] = [];
  for (let i = 0; i < ELEMENTS_PER_BOARD; i++) {
    const kind = i % 10;
    if (kind === 0) {
      elements.push(
        newTextElement({
          x: (i % 25) * 120,
          y: Math.floor(i / 25) * 80,
          text:
            boardIndex === 37 && i === 250
              ? "Quarterly architecture telemetry review"
              : `Board ${boardIndex} note item ${i} workflow diagram`,
        }),
      );
    } else if (kind === 1) {
      elements.push(
        newFrameElement({
          x: (i % 10) * 500,
          y: Math.floor(i / 10) * 400,
          width: 400,
          height: 300,
          name: `Section ${boardIndex}-${i}`,
        }),
      );
    } else if (kind === 2 || kind === 3) {
      elements.push(
        newArrowElement({
          type: "arrow",
          x: i * 10,
          y: i * 5,
        }),
      );
    } else {
      elements.push(
        newElement({
          type: "rectangle",
          x: (i % 50) * 100,
          y: Math.floor(i / 50) * 100,
          width: 80,
          height: 60,
        }),
      );
    }
  }
  return elements;
};

const boards: SearchableBoard[] = [];
const boardIds: string[] = [];

localStorage.clear();
for (let b = 0; b < BOARD_COUNT; b++) {
  const id = b === 0 ? "default" : `board-${b}`;
  const elements = createBoardElements(b);
  boards.push({
    id,
    name: `Workspace ${b}`,
    tags: b % 2 === 0 ? ["Architecture", "Q4"] : ["Product"],
  });
  boardIds.push(id);
  localStorage.setItem(
    boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, id),
    JSON.stringify(elements),
  );
  writeBoardSearchText(localStorage, id, extractBoardSearchText(elements));
}

const warmIndex = new BoardSearchIndex();
warmIndex.syncBoards(localStorage, boardIds);

const query = "telemetry";
const normalizedQuery = normalizeSearchText(query);

const options = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
};

bench(
  "Baseline: unindexed JSON.parse search across 50 boards x 500 elements",
  () => {
    const matches: SearchableBoard[] = [];
    for (let i = 0; i < boards.length; i++) {
      const board = boards[i];
      if (normalizeSearchText(board.name).includes(normalizedQuery)) {
        matches.push(board);
        continue;
      }
      const raw =
        localStorage.getItem(
          boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, board.id),
        ) ?? "";
      const text = normalizeSearchText(extractBoardSearchTextFromRaw(raw));
      if (text.includes(normalizedQuery)) {
        matches.push(board);
      }
    }
  },
  options,
);

bench(
  "Indexed: cold sync from persisted search text (50 boards x 500 elements)",
  () => {
    const coldIndex = new BoardSearchIndex();
    coldIndex.syncBoards(localStorage, boardIds);
    coldIndex.search(boards, query);
  },
  options,
);

bench(
  "Indexed: warm keystroke search across 50 boards x 500 elements",
  () => {
    warmIndex.search(boards, query);
  },
  options,
);
