import {
  DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT,
  DEFAULT_CODE_BLOCK_HEADER_HEIGHT,
  DEFAULT_CODE_BLOCK_MIN_WIDTH,
  DEFAULT_CODE_BLOCK_PADDING_X,
  DEFAULT_CODE_BLOCK_PADDING_Y,
  DEFAULT_CODE_BLOCK_TAB_SIZE,
  getFontString,
  type FontString,
} from "@excalidraw/common";

import { updateBoundElements } from "./binding";
import {
  normalizeCodeLanguage,
  normalizeCodeString,
  tokenizeCodeSync,
} from "./codeHighlight";
import { isNonDeletedElement } from "./sceneElements";
import { getLineHeightInPx, getLineWidth } from "./textMeasurements";

import type { Scene } from "./Scene";
import type { CodeToken, CodeTokenLine, CodeTokenType } from "./codeHighlight";
import type { RenderEnvironment } from "./renderEnvironment";
import type { CodeLanguage, ExcalidrawCodeElement, Theme } from "./types";

export { normalizeCodeString } from "./codeHighlight";

export type CodeBlockPalette = Readonly<{
  background: string;
  border: string;
  headerDivider: string;
  headerText: string;
  gutterDivider: string;
  lineNumber: string;
  placeholder: string;
  tokens: Record<CodeTokenType, string>;
}>;

const palettes: Record<Theme, CodeBlockPalette> = {
  light: {
    background: "#f9f9fc",
    border: "#dcdce6",
    headerDivider: "#e6e6ef",
    headerText: "#626277",
    gutterDivider: "#e2e2ed",
    lineNumber: "#808095",
    placeholder: "#9191a3",
    tokens: {
      plain: "#1e1e1e",
      keyword: "#5b4bd5",
      string: "#19704b",
      comment: "#707084",
      number: "#ad4816",
      function: "#175da8",
      type: "#006b76",
      variable: "#8c3c70",
      operator: "#514b72",
      meta: "#85542e",
      addition: "#19704b",
      deletion: "#bf363e",
    },
  },
  dark: {
    background: "#1e1e20",
    border: "#404047",
    headerDivider: "#36363e",
    headerText: "#b1b1c3",
    gutterDivider: "#393940",
    lineNumber: "#9191a3",
    placeholder: "#868699",
    tokens: {
      plain: "#e6e6eb",
      keyword: "#a8a5ff",
      string: "#90d9a8",
      comment: "#9797aa",
      number: "#ffb580",
      function: "#89c0ff",
      type: "#70d7dc",
      variable: "#efa8d3",
      operator: "#cdc7ed",
      meta: "#e2bd8b",
      addition: "#90d9a8",
      deletion: "#ff9096",
    },
  },
};

export const getCodeBlockPalette = (theme: Theme): CodeBlockPalette =>
  palettes[theme];

export const resolveCodeBlockTheme = (
  element: Pick<ExcalidrawCodeElement, "codeTheme">,
  canvasTheme: Theme,
): Theme => (element.codeTheme === "auto" ? canvasTheme : element.codeTheme);

export const expandCodeTabs = (
  text: string,
  tabSize = DEFAULT_CODE_BLOCK_TAB_SIZE,
) => text.replace(/\t/g, " ".repeat(tabSize));

export const parseFencedCodeBlock = (
  text: string,
): { code: string; language: CodeLanguage } | null => {
  const lines = normalizeCodeString(text).trim().split("\n");
  const opening = /^(`{3,}|~{3,})[ \t]*([^\s`~]*)[ \t]*$/.exec(lines[0]);
  if (!opening || lines.length < 2) {
    return null;
  }
  const fence = opening[1];
  const closingIndex = lines.findIndex((line, index) => {
    const marker = line.trim();
    return (
      index > 0 &&
      marker.startsWith(fence) &&
      marker === fence[0].repeat(marker.length)
    );
  });
  if (closingIndex !== lines.length - 1) {
    return null;
  }
  return {
    code: lines.slice(1, -1).join("\n"),
    language: normalizeCodeLanguage(opening[2]),
  };
};

export type VisualCodeLine = Readonly<{
  logicalLineNumber: number | null;
  tokens: CodeTokenLine;
}>;

export type CodeBlockLayout = Readonly<{
  width: number;
  height: number;
  headerHeight: number;
  paddingX: number;
  paddingY: number;
  gutterWidth: number;
  contentX: number;
  contentY: number;
  contentWidth: number;
  lineHeightPx: number;
  fontString: FontString;
  visualLines: readonly VisualCodeLine[];
  logicalLineCount: number;
  effectiveTheme?: Theme;
}>;

type LayoutInput = Pick<
  ExcalidrawCodeElement,
  | "code"
  | "language"
  | "fontSize"
  | "fontFamily"
  | "lineHeight"
  | "showLineNumbers"
  | "wordWrap"
  | "width"
>;

const wrapCodeLine = (
  text: string,
  tokens: CodeTokenLine,
  availableWidth: number,
  measure: (text: string) => number,
): CodeTokenLine[] => {
  const rows: CodeTokenLine[] = [];
  let tokenIndex = 0;
  let tokenOffset = 0;
  let start = 0;
  while (start < text.length) {
    let end = start;
    let breakAt = start;
    let width = 0;
    while (end < text.length) {
      const char = String.fromCodePoint(text.codePointAt(end)!);
      width += measure(char);
      if (width > availableWidth && end > start) {
        if (breakAt > start) {
          end = breakAt;
        }
        break;
      }
      end += char.length;
      if (/[\s,;./)]/.test(char)) {
        breakAt = end;
      }
    }
    const row: CodeToken[] = [];
    while (start < end) {
      const token = tokens[tokenIndex];
      const part = token.text.slice(tokenOffset, tokenOffset + end - start);
      row.push({ text: part, type: token.type });
      start += part.length;
      tokenOffset += part.length;
      if (tokenOffset === token.text.length) {
        tokenIndex++;
        tokenOffset = 0;
      }
    }
    rows.push(row);
  }
  return rows;
};

export const computeCodeBlockLayout = (
  element: LayoutInput,
  renderEnvironment?: RenderEnvironment,
): CodeBlockLayout => {
  const paddingX = DEFAULT_CODE_BLOCK_PADDING_X;
  const paddingY = DEFAULT_CODE_BLOCK_PADDING_Y;
  const headerHeight = DEFAULT_CODE_BLOCK_HEADER_HEIGHT;
  const lineHeightPx = getLineHeightInPx(element.fontSize, element.lineHeight);
  const fontString = getFontString(element);
  const measure = (text: string) =>
    getLineWidth(text, fontString, renderEnvironment);
  const lines = tokenizeCodeSync(
    expandCodeTabs(element.code),
    element.language,
  );
  const logicalLineCount = lines.length;
  const gutterWidth = element.showLineNumbers
    ? measure(String(logicalLineCount)) +
      DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT
    : 0;
  const inset = paddingX * 2 + gutterWidth;
  let width = Math.max(DEFAULT_CODE_BLOCK_MIN_WIDTH, element.width);
  const availableWidth = Math.max(40, width - inset);
  const visualLines: VisualCodeLine[] = [];
  let maxLineWidth = 0;
  const charWidths = new Map<string, number>();
  const measureChar = (char: string) => {
    let size = charWidths.get(char);
    if (size === undefined) {
      size = measure(char);
      charWidths.set(char, size);
    }
    return size;
  };
  for (const [index, tokens] of lines.entries()) {
    const text = tokens.map((token) => token.text).join("");
    const lineWidth = text ? measure(text) : 0;
    maxLineWidth = Math.max(maxLineWidth, lineWidth);
    const rows =
      element.wordWrap && lineWidth > availableWidth
        ? wrapCodeLine(text, tokens, availableWidth, measureChar)
        : [tokens];
    for (const [row, tokens] of rows.entries()) {
      visualLines.push({
        logicalLineNumber: row === 0 ? index + 1 : null,
        tokens,
      });
    }
  }
  if (!element.wordWrap) {
    width = Math.max(
      DEFAULT_CODE_BLOCK_MIN_WIDTH,
      Math.ceil(inset + maxLineWidth),
    );
  }
  return {
    width,
    height: headerHeight + paddingY * 2 + visualLines.length * lineHeightPx,
    headerHeight,
    paddingX,
    paddingY,
    gutterWidth,
    contentX: paddingX + gutterWidth,
    contentY: headerHeight + paddingY,
    contentWidth: Math.max(40, width - inset),
    lineHeightPx,
    fontString,
    visualLines,
    logicalLineCount,
  };
};

export const getCodeBlockDimensions = (
  element: LayoutInput,
  renderEnvironment?: RenderEnvironment,
) => {
  const { width, height } = computeCodeBlockLayout(element, renderEnvironment);
  return { width, height };
};

export const updateCodeBlockLayout = (
  element: ExcalidrawCodeElement,
  scene: Scene,
  updates: Partial<LayoutInput & Pick<ExcalidrawCodeElement, "codeTheme">> = {},
  renderEnvironment?: RenderEnvironment,
) => {
  const code = normalizeCodeString(updates.code ?? element.code);
  const dimensions = getCodeBlockDimensions(
    { ...element, ...updates, code },
    renderEnvironment,
  );
  const resized =
    element.width !== dimensions.width || element.height !== dimensions.height;
  scene.mutateElement(element, { ...updates, code, ...dimensions });
  if (resized && isNonDeletedElement(element)) {
    updateBoundElements(element, scene, { renderEnvironment });
  }
  return element;
};
