import React from "react";
import { onTestFinished, vi } from "vitest";

import { KEYS } from "@excalidraw/common";
import {
  getCodeBlockPalette,
  isCodeElement,
  isCodeLanguageLoaded,
  newCodeElement,
} from "@excalidraw/element";

import {
  cleanAppStateForExport,
  clearAppStateForLocalStorage,
} from "../appState";
import * as clipboard from "../clipboard";
import { restoreElements } from "../data/restore";
import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";

import { API } from "./helpers/api";
import { Keyboard, Pointer, UI } from "./helpers/ui";
import { act, fireEvent, GlobalTestState, render, waitFor } from "./test-utils";

const { h } = window;
const mouse = new Pointer("mouse");
const block = () =>
  h.elements.filter(isCodeElement).find((element) => !element.isDeleted)!;
const editor = () =>
  GlobalTestState.renderResult.getByRole("textbox", {
    name: "Code block",
  }) as HTMLTextAreaElement;
const byId = (id: string) => GlobalTestState.renderResult.getByTestId(id);
const create = () => {
  UI.clickTool("code");
  mouse.clickAt(420, 300);
  return editor();
};

describe("code block interactions", () => {
  beforeEach(async () => {
    mouse.reset();
    await render(<Excalidraw autoFocus handleKeyboardGlobally />);
    API.setAppState({ width: 1000, height: 800 });
  });

  it("places an editable block, preserves whitespace and commits as one edit", () => {
    const input = create();
    expect(h.state.activeTool.type).toBe("selection");
    expect(h.state.editingCodeElement?.id).toBe(block().id);
    expect(input.ownerDocument.activeElement).toBe(input);
    expect(cleanAppStateForExport(h.state)).not.toHaveProperty(
      "editingCodeElement",
    );
    expect(clearAppStateForLocalStorage(h.state)).not.toHaveProperty(
      "editingCodeElement",
    );
    const height = block().height;
    fireEvent.change(input, { target: { value: "  const x = 1;" } });
    fireEvent.keyDown(input, { key: KEYS.ENTER });
    expect(block().code).toBe("  const x = 1;\n  ");
    fireEvent.keyDown(input, { key: KEYS.TAB });
    expect(block().code).toBe("  const x = 1;\n    ");
    fireEvent.keyDown(input, { key: KEYS.TAB, shiftKey: true });
    expect(block().code).toBe("  const x = 1;\n  ");
    input.select();
    fireEvent.keyDown(input, { key: KEYS.TAB });
    expect(block().code).toBe("    const x = 1;\n    ");
    fireEvent.keyDown(input, { key: KEYS.TAB, shiftKey: true });
    expect(block().code).toBe("  const x = 1;\n  ");
    input.setSelectionRange(0, 0);
    fireEvent.keyDown(input, { key: KEYS.TAB, shiftKey: true });
    expect(block().code).toBe("const x = 1;\n  ");
    expect(input.selectionStart).toBe(0);
    fireEvent.change(input, { target: { value: "  x\n\n\n" } });
    expect(block().height).toBe(
      height + 3 * block().fontSize * block().lineHeight,
    );
    fireEvent.keyDown(input, { key: KEYS.ESCAPE });
    expect(block().code).toBe("  x\n\n\n");
    expect(h.state.editingCodeElement).toBeNull();
    Keyboard.undo();
    expect(block().code).toBe("");
    Keyboard.redo();
    expect(block().code).toBe("  x\n\n\n");
  });

  it("starts from the shortcut, keeps an empty block, and reopens with Enter", () => {
    Keyboard.keyPress(KEYS.C);
    expect(h.state.activeTool.type).toBe("code");
    mouse.downAt(300, 200);
    mouse.moveTo(500, 350);
    mouse.upAt(500, 350);
    fireEvent.keyDown(editor(), { key: KEYS.ENTER, ctrlKey: true });
    expect(h.state.editingCodeElement).toBeNull();
    expect(block().code).toBe("");
    Keyboard.keyPress(KEYS.ENTER);
    expect(editor().value).toBe("");
    mouse.clickAt(900, 700);
    expect(h.state.editingCodeElement).toBeNull();
  });

  it("keeps a locked tool active while suppressing canvas shortcuts in the editor", () => {
    act(() => h.app.setActiveTool({ type: "code", locked: true }));
    mouse.clickAt(350, 300);
    const input = editor();
    fireEvent.keyDown(input, { key: KEYS.R });
    fireEvent.keyDown(h.app.ownerDocument, { key: KEYS.DELETE });
    expect(block().isDeleted).toBe(false);
    fireEvent.keyDown(input, { key: KEYS.ENTER, metaKey: true });
    expect(h.state.activeTool).toMatchObject({ type: "code", locked: true });
  });

  it("opens a block on double click and closes when removed", () => {
    API.setElements([
      API.createElement({ type: "code", x: 300, y: 200, code: "value" }),
    ]);
    mouse.doubleClickAt(350, 220);
    expect(editor().value).toBe("value");
    API.setElements([]);
    expect(h.state.editingCodeElement).toBeNull();
  });

  it("previews a toolbar drag and edits the dropped block", () => {
    const pointer = {
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
    };
    fireEvent.pointerDown(GlobalTestState.renderResult.getByToolName("code"), {
      ...pointer,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(h.app.ownerWindow, {
      ...pointer,
      clientX: 350,
      clientY: 280,
    });
    expect(h.app.toolDrag.preview?.type).toBe("code");
    expect(h.elements).toHaveLength(0);
    fireEvent.pointerUp(GlobalTestState.interactiveCanvas, {
      ...pointer,
      clientX: 350,
      clientY: 280,
    });
    expect(h.app.toolDrag.preview).toBeNull();
    expect(block().x + block().width / 2).toBe(350);
    expect(h.state.editingCodeElement?.id).toBe(block().id);
    fireEvent.keyDown(editor(), { key: KEYS.ESCAPE });
    Keyboard.undo();
    expect(block()).toBeUndefined();
  });

  it("applies the code properties and uses them for subsequent blocks", async () => {
    const input = create();
    fireEvent.keyDown(input, { key: KEYS.ESCAPE });
    fireEvent.change(byId("code-language"), {
      target: { value: "typescript" },
    });
    await waitFor(() => expect(isCodeLanguageLoaded("typescript")).toBe(true));
    for (const theme of ["light", "dark", "auto", "dark"]) {
      fireEvent.click(byId(`code-codeTheme-${theme}`));
      expect(block().codeTheme).toBe(theme);
    }
    for (const size of [14, 16, 20, 24]) {
      fireEvent.click(byId(`code-fontSize-${size}`));
      expect(block().fontSize).toBe(size);
    }
    fireEvent.click(byId("code-showLineNumbers-true"));
    fireEvent.click(byId("code-wordWrap-true"));
    const properties = {
      language: "typescript",
      codeTheme: "dark",
      fontSize: 24,
      showLineNumbers: true,
      wordWrap: true,
    };
    expect(block()).toMatchObject(properties);
    expect(h.state).toMatchObject({
      currentItemCodeLanguage: "typescript",
      currentItemCodeTheme: "dark",
      currentItemCodeFontSize: 24,
      currentItemCodeShowLineNumbers: true,
      currentItemCodeWordWrap: true,
    });
    UI.clickTool("code");
    mouse.clickAt(500, 500);
    expect(h.state.editingCodeElement).toMatchObject(properties);
  });

  it("pastes a fenced TypeScript snippet as a selected block", async () => {
    const doc = h.app.ownerDocument;
    const original = doc.elementFromPoint;
    doc.elementFromPoint = () => GlobalTestState.canvas;
    try {
      await act(async () => {
        doc.dispatchEvent(
          clipboard.createPasteEvent({
            types: { "text/plain": "```ts\nconst x = 1;\n```" },
          }),
        );
      });
      await waitFor(() => expect(block()).toBeDefined());
      expect(API.getSelectedElement()).toMatchObject({
        type: "code",
        code: "const x = 1;",
        language: "typescript",
      });
      expect(h.state.editingCodeElement).toBeNull();
      Keyboard.undo();
      expect(block()).toBeUndefined();
    } finally {
      doc.elementFromPoint = original;
    }
  });

  it("copies raw code on hover in view mode, without a wrap control", async () => {
    const copy = vi
      .spyOn(clipboard, "copyTextToSystemClipboard")
      .mockResolvedValue();
    try {
      const code = "\tindented\n\n";
      API.setElements([
        API.createElement({ type: "code", x: 300, y: 200, code }),
      ]);
      API.setAppState({ viewModeEnabled: true });
      mouse.moveTo(355, 220);
      const view = GlobalTestState.renderResult;
      expect(view.queryByRole("button", { name: "Word wrap" })).toBeNull();
      fireEvent.click(view.getByRole("button", { name: "Copy code" }));
      expect(copy).toHaveBeenCalledWith(code);
      await view.findByRole("button", { name: "Code copied" });
    } finally {
      copy.mockRestore();
    }
  });

  it("toggles wrapping from the header and records it in history", () => {
    fireEvent.keyDown(create(), { key: KEYS.ESCAPE });
    fireEvent.click(
      GlobalTestState.renderResult.getByRole("button", { name: "Word wrap" }),
    );
    expect(block().wordWrap).toBe(true);
    Keyboard.undo();
    expect(block().wordWrap).toBe(false);
  });
});

it.each(["tablet", "phone"] as const)(
  "configures blocks from the %s toolbar and properties popover",
  async (formFactor) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const { container } = await render(
      <Excalidraw UIOptions={{ getFormFactor: () => formFactor }} />,
    );
    fireEvent.resize(h.app.ownerWindow);
    await waitFor(() =>
      expect(h.app.editorInterface.formFactor).toBe(formFactor),
    );
    if (formFactor === "phone") {
      fireEvent.click(
        container.querySelector(".App-toolbar__extra-tools-trigger")!,
      );
      await GlobalTestState.renderResult.findByTestId("toolbar-code");
    }
    UI.clickTool("code");
    expect(h.state.activeTool.type).toBe("code");
    const trigger = container.querySelector(
      ".properties-trigger[title='Code block']",
    );
    expect(trigger).not.toBeNull();
    fireEvent.click(trigger!);
    fireEvent.click(
      await GlobalTestState.renderResult.findByTestId(
        "code-showLineNumbers-true",
      ),
    );
    expect(h.state.currentItemCodeShowLineNumbers).toBe(true);
  },
);

it("round trips code properties, tabs and trailing blank lines", () => {
  const element = newCodeElement({
    x: 30,
    y: 45,
    code: "\tprint(1)\n\n",
    language: "python",
    codeTheme: "dark",
    showLineNumbers: true,
    wordWrap: true,
    width: 425,
    fontSize: 20,
  });
  const [restored] = restoreElements(
    JSON.parse(JSON.stringify([element])),
    null,
  );
  expect(restored).toMatchObject({
    type: "code",
    code: element.code,
    language: element.language,
    codeTheme: element.codeTheme,
    wordWrap: true,
    showLineNumbers: true,
    fontSize: 20,
    fontFamily: element.fontFamily,
    lineHeight: element.lineHeight,
    width: element.width,
    height: element.height,
    roughness: 0,
    roundness: null,
  });
});

it("normalizes invalid code fields and recomputes dimensions", () => {
  const source = newCodeElement({ x: 0, y: 0 });
  const [restored] = restoreElements(
    JSON.parse(
      JSON.stringify([
        {
          ...source,
          code: "a\r\nb\r",
          language: " TS ",
          codeTheme: "unknown",
          fontSize: -2,
          lineHeight: 0,
          width: null,
          height: null,
          wordWrap: "false",
          roughness: 2,
          showLineNumbers: 1,
        },
      ]),
    ),
    null,
    { deleteInvisibleElements: true },
  );
  expect(restored).toMatchObject({
    code: "a\nb\n",
    language: "typescript",
    codeTheme: "auto",
    fontSize: source.fontSize,
    lineHeight: source.lineHeight,
    wordWrap: false,
    showLineNumbers: false,
    isDeleted: false,
    width: source.width,
    roughness: 0,
  });
  expect(restored.height).toBe(
    source.height + 2 * source.fontSize * source.lineHeight,
  );
});

it("waits for syntax highlighting when rendering the PNG source canvas", async () => {
  const element = newCodeElement({
    x: 0,
    y: 0,
    code: "SELECT 1;",
    language: "sql",
  });
  const canvas = await exportScene({
    type: "canvas",
    data: { elements: [element] },
  });
  expect(isCodeLanguageLoaded("sql")).toBe(true);
  expect(canvas.width).toBeGreaterThanOrEqual(element.width);
});

it("loads the grammar before exporting a clipped SVG with preserved spaces", async () => {
  const element = newCodeElement({
    x: 0,
    y: 0,
    code: "  const x = 1;\n\n",
    language: "javascript",
    showLineNumbers: true,
    codeTheme: "dark",
  });
  const svg = await exportScene({
    type: "svg",
    data: { elements: [element], files: {} },
    config: { skipInliningFonts: true },
  });
  expect(isCodeLanguageLoaded("javascript")).toBe(true);
  expect(svg.querySelector("clipPath rect")).not.toBeNull();
  const lines = Array.from(svg.querySelectorAll("text")).filter(
    (text) => text.getAttribute("xml:space") === "preserve",
  );
  expect(lines).toHaveLength(3);
  expect(lines[0].textContent).toBe("  const x = 1;");
  const keyword = lines[0].querySelector(
    `tspan[fill="${getCodeBlockPalette("dark").tokens.keyword}"]`,
  );
  expect(keyword?.textContent).toBe("const");
  expect(svg.textContent).not.toContain("Copy code");
});
