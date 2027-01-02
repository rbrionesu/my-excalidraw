import {
  DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT,
  DEFAULT_CODE_BLOCK_MIN_WIDTH,
  DEFAULT_ZOOM,
  FONT_FAMILY,
  arrayToMap,
} from "@excalidraw/common";
import { rough } from "@excalidraw/sloppy";
import { vi } from "vitest";

import { Scene } from "../Scene";
import { getBoundTextElementId } from "../boundText";
import {
  computeCodeBlockLayout,
  expandCodeTabs,
  getCodeBlockDimensions,
  getCodeBlockPalette,
  normalizeCodeString,
  parseFencedCodeBlock,
  resolveCodeBlockTheme,
  updateCodeBlockLayout,
} from "../codeBlock";
import {
  CODE_LANGUAGES,
  ensureCodeLanguagesLoaded,
  getCodeLanguageLabel,
  isCodeLanguageLoaded,
  loadCodeLanguage,
  normalizeCodeLanguage,
  subscribeCodeLanguageLoaded,
  tokenizeCodeSync,
} from "../codeHighlight";
import { isOpaqueForBinding, shouldTestInside } from "../collision";
import { addNewNodes } from "../flowchart";
import { newCodeElement } from "../newElement";
import { elementWithCanvasCache } from "../renderCache";
import { invalidateCodeElementsCache, renderElement } from "../renderElement";
import { getRenderEnvironment } from "../renderEnvironment";
import { resizeSingleElement } from "../resizeElements";
import { ShapeCache } from "../shape";
import { convertToExcalidrawElements } from "../transform";
import { getTransformHandles } from "../transformHandles";
import {
  hasBoundTextElement,
  isBindableElement,
  isCodeElement,
  isExcalidrawElement,
  isRectanguloidElement,
  isTextBindableContainer,
} from "../typeChecks";

import type { CodeTokenLine } from "../codeHighlight";
import type { ExcalidrawCodeElement, RenderableElementsMap } from "../types";

const renderEnvironment = {
  ...getRenderEnvironment(),
  textMetrics: { getLineWidth: (text: string) => Array.from(text).length * 10 },
};

const create = (props: Partial<ExcalidrawCodeElement> = {}) =>
  newCodeElement({ x: 10, y: 20, ...props, renderEnvironment });

const layout = (props: Partial<ExcalidrawCodeElement>) =>
  computeCodeBlockLayout(create(props), renderEnvironment);

const lineText = (line: CodeTokenLine) => line.map(({ text }) => text).join("");

describe("code elements", () => {
  it("creates a clean monospace card with a single empty row", () => {
    const element = create();
    expect(element).toMatchObject({
      type: "code",
      code: "",
      language: "plaintext",
      codeTheme: "auto",
      showLineNumbers: false,
      wordWrap: false,
      roughness: 0,
      strokeWidth: 1,
      roundness: null,
      fontFamily: FONT_FAMILY.Cascadia,
      fontSize: 16,
      lineHeight: 1.5,
      width: 280,
      height: 84,
    });
    expect(isCodeElement(element)).toBe(true);
    expect(isCodeElement(null)).toBe(false);
    expect(isExcalidrawElement(element)).toBe(true);
    expect(isRectanguloidElement(element)).toBe(true);
    expect(isBindableElement(element)).toBe(true);
    expect(isBindableElement(create({ locked: true }), false)).toBe(false);
    expect(shouldTestInside(element)).toBe(true);
    expect(isOpaqueForBinding(element)).toBe(true);
    expect(ShapeCache.generateElementShape(element, null)).toBeNull();
  });

  it("ignores stale bound labels and supports code skeletons", () => {
    const [element] = convertToExcalidrawElements(
      [
        {
          type: "code",
          x: 10,
          y: 20,
          id: "block",
          code: "a\r\nb",
          boundElements: [{ type: "text", id: "label" }],
        },
      ],
      { renderEnvironment, regenerateIds: false },
    );
    expect(element).toMatchObject({
      id: "block",
      type: "code",
      code: "a\nb",
      height: 108,
    });
    expect(isTextBindableContainer(element)).toBe(false);
    expect(hasBoundTextElement(element)).toBe(false);
    expect(getBoundTextElementId(element)).toBeNull();
  });

  it("binds arrows to existing and new code blocks without converting them to rectangles", () => {
    const elements = convertToExcalidrawElements(
      [
        { id: "start", type: "code", x: 0, y: 0, code: "x" },
        {
          type: "arrow",
          x: 285,
          y: 42,
          width: 100,
          height: 0,
          start: { id: "start" },
          end: { type: "code" },
        },
      ],
      { regenerateIds: false, renderEnvironment },
    );
    const blocks = elements.filter(isCodeElement);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].code).toBe("x");
    expect(elements.find(({ type }) => type === "arrow")).toMatchObject({
      startBinding: { elementId: blocks[0].id },
      endBinding: { elementId: blocks[1].id },
    });
  });

  it("creates a connected flowchart node with matching code and formatting", () => {
    const element = create({
      code: "x\ny",
      codeTheme: "dark",
      wordWrap: true,
      width: 300,
    });
    const {
      nodes: [next, arrow],
    } = addNewNodes(
      element,
      { currentItemEndArrowhead: "arrow", zoom: DEFAULT_ZOOM },
      "right",
      new Scene([element]),
      1,
    );
    expect(next).toMatchObject({
      type: "code",
      code: element.code,
      codeTheme: "dark",
      wordWrap: true,
      width: 300,
    });
    expect(next.id).not.toBe(element.id);
    expect(arrow).toMatchObject({
      startBinding: { elementId: element.id },
      endBinding: { elementId: next.id },
    });
  });

  it("applies explicit themes independently of the canvas", () => {
    expect(resolveCodeBlockTheme({ codeTheme: "auto" }, "dark")).toBe("dark");
    expect(resolveCodeBlockTheme({ codeTheme: "auto" }, "light")).toBe("light");
    expect(resolveCodeBlockTheme({ codeTheme: "dark" }, "light")).toBe("dark");
    expect(resolveCodeBlockTheme({ codeTheme: "light" }, "dark")).toBe("light");
    expect(getCodeBlockPalette("light").tokens).toMatchObject({
      plain: "#1e1e1e",
      keyword: "#5b4bd5",
    });
    expect(getCodeBlockPalette("dark")).toMatchObject({
      background: "#1e1e20",
      tokens: { plain: "#e6e6eb", keyword: "#a8a5ff" },
    });
  });
});

describe("code languages", () => {
  it("normalizes every registered name and alias", () => {
    expect(CODE_LANGUAGES).toHaveLength(25);
    for (const { id, label, aliases } of CODE_LANGUAGES) {
      expect(getCodeLanguageLabel(id)).toBe(label);
      for (const name of [id, ...aliases]) {
        expect(normalizeCodeLanguage(` ${name.toUpperCase()} `)).toBe(id);
      }
    }
    expect(normalizeCodeLanguage("tsx")).toBe("typescript");
    expect(normalizeCodeLanguage("sh")).toBe("bash");
    expect(normalizeCodeLanguage("c++")).toBe("cpp");
    expect(normalizeCodeLanguage("unknown")).toBe("plaintext");
    expect(normalizeCodeLanguage(null)).toBe("plaintext");
    expect(normalizeCodeLanguage()).toBe("plaintext");
  });

  it("parses complete fences and preserves indentation and intentional blank lines", () => {
    expect(
      parseFencedCodeBlock("```ts\r\n  const a = 1;\r\n\r\n```\n"),
    ).toEqual({ code: "  const a = 1;\n", language: "typescript" });
    expect(parseFencedCodeBlock("```\n```")).toEqual({
      code: "",
      language: "plaintext",
    });
    expect(parseFencedCodeBlock("~~~py\na\n~~~")).toEqual({
      code: "a",
      language: "python",
    });
    expect(parseFencedCodeBlock("````md\n```\n````")).toEqual({
      code: "```",
      language: "markdown",
    });
    expect(parseFencedCodeBlock("```unknown\nx\n```")).toEqual({
      code: "x",
      language: "plaintext",
    });
  });

  it.each([
    "",
    "x",
    "```ts\nx",
    "````ts\nx\n```",
    "a\n```\nx\n```",
    "```\nx\n```\na",
    "```\na\n```\n```\nb\n```",
  ])("rejects incomplete or mixed input %j", (text) => {
    expect(parseFencedCodeBlock(text)).toBeNull();
  });

  it("returns plain lines immediately, shares the load, then notifies once and highlights", async () => {
    const notify = vi.fn();
    const unsubscribe = subscribeCodeLanguageLoaded(notify);
    const code = "const n = 7;\n";
    expect(isCodeLanguageLoaded("typescript")).toBe(false);
    expect(tokenizeCodeSync(code, "typescript")).toEqual([
      [{ type: "plain", text: "const n = 7;" }],
      [],
    ]);
    const pending = loadCodeLanguage("typescript");
    expect(loadCodeLanguage("typescript")).toBe(pending);
    expect(await pending).toBe(true);
    expect(isCodeLanguageLoaded("typescript")).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("typescript");
    unsubscribe();
    const lines = tokenizeCodeSync(code, "typescript");
    expect(lines[0]).toContainEqual({ type: "keyword", text: "const" });
    expect(lines[0]).toContainEqual({ type: "number", text: "7" });
    expect(lines[1]).toEqual([]);
    expect(tokenizeCodeSync(code.replace("\n", "\r\n"), "typescript")).toBe(
      lines,
    );
    await ensureCodeLanguagesLoaded([
      create({ language: "json" }),
      create({ language: "python" }),
    ]);
    expect(isCodeLanguageLoaded("python")).toBe(true);
    expect(isCodeLanguageLoaded("json")).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it.each(["typescript", "python", "json", "plaintext"] as const)(
    "preserves all explicit lines in %s",
    async (language) => {
      expect(await loadCodeLanguage(language)).toBe(true);
      expect(tokenizeCodeSync("", language)).toEqual([[]]);
      for (const code of [
        "\n",
        "a\n",
        "a\n\nb",
        "\r\n\rx\n",
        "a\r\n\r\n\t b\r",
      ]) {
        const lines = tokenizeCodeSync(code, language);
        expect(lines.map(lineText)).toEqual(
          normalizeCodeString(code).split("\n"),
        );
      }
    },
  );

  it("splits multiline comments and strings while keeping their colors", async () => {
    await Promise.all([
      loadCodeLanguage("typescript"),
      loadCodeLanguage("python"),
      loadCodeLanguage("json"),
    ]);
    const lines = tokenizeCodeSync(
      "/* one\n\nthree */\n`a\nb`\n",
      "typescript",
    );
    expect(lines).toEqual([
      [{ type: "comment", text: "/* one" }],
      [],
      [{ type: "comment", text: "three */" }],
      [{ type: "string", text: "`a" }],
      [{ type: "string", text: "b`" }],
      [],
    ]);
    expect(tokenizeCodeSync("def test():", "python")[0]).toContainEqual({
      type: "keyword",
      text: "def",
    });
    expect(tokenizeCodeSync('{"a": 23}', "json")[0]).toContainEqual({
      type: "number",
      text: "23",
    });
  });

  it("loads the complete local catalog including HTML and XML", async () => {
    for (const { id } of CODE_LANGUAGES) {
      expect(await loadCodeLanguage(id)).toBe(true);
      expect(tokenizeCodeSync("a\n\nb\n", id).map(lineText)).toEqual([
        "a",
        "",
        "b",
        "",
      ]);
    }
    for (const id of ["html", "xml"] as const) {
      expect(tokenizeCodeSync("<p>", id)[0]).toContainEqual({
        type: "keyword",
        text: "p",
      });
    }
  });
});

describe("code layout", () => {
  it.each(["", "\n", "a\n", "a\n\nb", "\r\n\r\nx\r"])(
    "counts logical and visual rows for %j",
    (code) => {
      const lines = normalizeCodeString(code).split("\n");
      for (const wordWrap of [true, false]) {
        const block = layout({ code, wordWrap });
        expect(block.logicalLineCount).toBe(lines.length);
        expect(block.visualLines.map(({ tokens }) => lineText(tokens))).toEqual(
          lines,
        );
        expect(block.height).toBe(60 + lines.length * 24);
      }
    },
  );

  it("expands tabs for both output and measurement and ignores stale auto widths", () => {
    const code = `\t${"x".repeat(30)}`;
    const block = layout({ code, width: 1000 });
    expect(expandCodeTabs("\t", 4)).toBe("    ");
    expect(lineText(block.visualLines[0].tokens)).toBe(`  ${"x".repeat(30)}`);
    expect(block.width).toBe(352);
    expect(block.gutterWidth).toBe(0);
    expect(block.contentWidth).toBe(320);
  });

  it("reserves room for the widest logical line number", () => {
    const block = layout({ code: "\n".repeat(9), showLineNumbers: true });
    expect(block.gutterWidth).toBe(
      20 + DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT,
    );
    expect(block.contentX).toBe(16 + block.gutterWidth);
    expect(block.contentWidth).toBe(block.width - 32 - block.gutterWidth);
  });

  it("preserves colored spans and whitespace across word and character wraps", async () => {
    await loadCodeLanguage("typescript");
    const code = `const x = ${"a".repeat(35)};\n\n`;
    const block = layout({
      language: "typescript",
      code,
      wordWrap: true,
      width: 280,
    });
    const rows = block.visualLines.map(({ tokens }) => lineText(tokens));
    expect(rows).toEqual([
      "const x = ",
      "a".repeat(24),
      `${"a".repeat(11)};`,
      "",
      "",
    ]);
    expect(block.visualLines[0].tokens[0]).toEqual({
      type: "keyword",
      text: "const",
    });
    expect(block.visualLines.map((line) => line.logicalLineNumber)).toEqual([
      1,
      null,
      null,
      2,
      3,
    ]);
    expect(block.height).toBe(180);
    expect(layout({ code, wordWrap: false }).height).toBe(132);
  });

  it("does not split surrogate pairs on long unbroken lines", () => {
    const block = layout({ code: "🟣".repeat(29), wordWrap: true });
    expect(block.visualLines.map(({ tokens }) => lineText(tokens))).toEqual([
      "🟣".repeat(24),
      "🟣".repeat(5),
    ]);
  });

  it("updates content and dimensions together and skips unchanged versions", () => {
    const element = create();
    const scene = new Scene([element]);
    const version = element.version;
    updateCodeBlockLayout(element, scene, { code: "a\r\n" }, renderEnvironment);
    expect(element).toMatchObject({
      version: version + 1,
      code: "a\n",
      height: 108,
    });
    updateCodeBlockLayout(element, scene, {}, renderEnvironment);
    expect(element.version).toBe(version + 1);
  });

  it.each(["e", "w"] as const)(
    "resizes from %s, clamps width, and reflows height",
    (handle) => {
      const element = create({ code: `${"x".repeat(60)}\n` });
      const scene = new Scene([element]);
      const original = { ...element };
      const map = arrayToMap([original]);
      const handles = getTransformHandles(element, DEFAULT_ZOOM, map);
      expect(
        Object.keys(handles)
          .filter((key) => handles[key as keyof typeof handles])
          .sort(),
      ).toEqual(["e", "rotation", "w"]);
      resizeSingleElement(100, 1, element, original, map, scene, handle, {
        renderEnvironment,
      });
      expect(element.wordWrap).toBe(true);
      expect(element.width).toBe(DEFAULT_CODE_BLOCK_MIN_WIDTH);
      expect(element.height).toBe(60 + 4 * 24);
      expect(element.y).toBe(original.y);
      expect(element.x).toBe(
        handle === "w"
          ? original.x + original.width - element.width
          : original.x,
      );
      resizeSingleElement(400, 999, element, original, map, scene, handle, {
        renderEnvironment,
      });
      expect(element).toMatchObject({ width: 400, height: 132 });
      expect(element).toMatchObject(
        getCodeBlockDimensions(element, renderEnvironment),
      );
    },
  );
});

it("renders only the language on an empty export and invalidates the cached card", () => {
  const element = create();
  const canvas = renderEnvironment.createCanvas();
  const context = canvas.getContext("2d")!;
  const fillText = vi.spyOn(context, "fillText");
  const scene = new Scene([element]);
  const elements = scene.getNonDeletedElementsMap();
  const render = (isExporting: boolean) =>
    renderElement(
      element,
      elements as unknown as RenderableElementsMap,
      elements,
      rough.canvas(canvas),
      context,
      {
        isExporting,
        scale: 1,
        renderEnvironment,
        imageCache: new Map(),
        renderGrid: false,
        canvasBackgroundColor: "#fff",
        embedsValidationStatus: new Map(),
        elementsPendingErasure: new Set(),
        pendingFlowchartNodes: null,
        theme: "light",
      },
      {
        croppingElementId: null,
        frameRendering: {
          enabled: false,
          name: false,
          outline: false,
          clip: false,
        },
        hoveredElementIds: {},
        openDialog: null,
        scrollX: 0,
        scrollY: 0,
        selectedElementIds: {},
        shouldCacheIgnoreZoom: false,
        theme: "light",
        zoom: DEFAULT_ZOOM,
      },
    );
  render(true);
  expect(fillText).toHaveBeenCalledTimes(1);
  expect(fillText).toHaveBeenCalledWith("Plain text", 16, 16);
  render(false);
  expect(elementWithCanvasCache.has(element)).toBe(true);
  invalidateCodeElementsCache([element]);
  expect(elementWithCanvasCache.has(element)).toBe(false);
  render(false);
  scene.mutateElement(element, { codeTheme: "dark" });
  expect(elementWithCanvasCache.has(element)).toBe(false);
  updateCodeBlockLayout(
    element,
    scene,
    { code: "a\n\nb", showLineNumbers: true },
    renderEnvironment,
  );
  fillText.mockClear();
  render(true);
  expect(fillText.mock.calls.map(([text]) => text)).toEqual([
    "Plain text",
    "1",
    "a",
    "2",
    "3",
    "b",
  ]);
});
