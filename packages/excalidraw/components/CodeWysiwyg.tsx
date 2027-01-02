import { Fragment, useLayoutEffect, useRef } from "react";

import {
  DEFAULT_CODE_BLOCK_TAB_SIZE,
  DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT,
  DEFAULT_CODE_BLOCK_RADIUS,
  KEYS,
} from "@excalidraw/common";
import {
  computeCodeBlockLayout,
  expandCodeTabs,
  getCodeBlockPalette,
  resolveCodeBlockTheme,
  tokenizeCodeSync,
  updateCodeBlockLayout,
} from "@excalidraw/element";

import type {
  ExcalidrawCodeElement,
  NonDeleted,
} from "@excalidraw/element/types";

import { t } from "../i18n";

import { getCodeBlockStyle } from "./CodeBlockOverlay";

import "./CodeWysiwyg.scss";

import type App from "./App";

const indent = expandCodeTabs("\t");

const editIndent = (input: HTMLTextAreaElement, unindent: boolean) => {
  const { value, selectionStart: start, selectionEnd: end } = input;
  if (!unindent && start === end) {
    input.setRangeText(indent, start, end, "end");
    return;
  }
  const from = value.slice(0, start).lastIndexOf("\n") + 1;
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const newline = value.indexOf("\n", last);
  const to = newline === -1 ? value.length : newline;
  const lines = value.slice(from, to).split("\n");
  const updated = lines.map((line) =>
    unindent ? line.replace(/^(?: {1,2}|\t)/, "") : indent + line,
  );
  const replacement = updated.join("\n");
  const nextStart = Math.max(from, start + updated[0].length - lines[0].length);
  const nextEnd =
    from +
    replacement.length -
    Math.min(to - end, updated[updated.length - 1].length);
  input.setRangeText(replacement, from, to);
  input.setSelectionRange(nextStart, nextEnd);
};

export const CodeWysiwyg = ({
  app,
  element,
}: {
  app: App;
  element: NonDeleted<ExcalidrawCodeElement>;
}) => {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLPreElement>(null);
  const palette = getCodeBlockPalette(
    resolveCodeBlockTheme(element, app.state.theme),
  );
  const layout = computeCodeBlockLayout(element, app.renderEnvironment);
  const lines = tokenizeCodeSync(element.code, element.language);
  const update = (input: HTMLTextAreaElement) => {
    updateCodeBlockLayout(
      element,
      app.scene,
      { code: input.value },
      app.renderEnvironment,
    );
  };

  useLayoutEffect(() => {
    const input = textarea.current!;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof app.ownerWindow.Element &&
        !target.closest(".CodeWysiwyg, .CodeBlockOverlay")
      ) {
        app.finishCodeEditing();
      }
    };
    app.ownerDocument.addEventListener("pointerdown", outside, true);
    return () =>
      app.ownerDocument.removeEventListener("pointerdown", outside, true);
  }, [app]);

  useLayoutEffect(() => {
    if (textarea.current) {
      textarea.current.scrollTop = 0;
      textarea.current.scrollLeft = 0;
    }
    if (mirror.current) {
      mirror.current.scrollTop = 0;
      mirror.current.scrollLeft = 0;
    }
  }, [layout.width, layout.height]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) {
      return;
    }
    const input = event.currentTarget;
    if (
      event.key === KEYS.ESCAPE ||
      (event.key === KEYS.ENTER && (event.ctrlKey || event.metaKey))
    ) {
      event.preventDefault();
      app.finishCodeEditing();
      app.focusContainer();
      return;
    }
    if (event.key === KEYS.TAB) {
      event.preventDefault();
      editIndent(input, event.shiftKey);
    } else if (event.key === KEYS.ENTER) {
      event.preventDefault();
      const { value, selectionStart: start, selectionEnd: end } = input;
      const prefix = value.slice(0, start);
      const whitespace =
        prefix.slice(prefix.lastIndexOf("\n") + 1).match(/^[ \t]*/)?.[0] ?? "";
      input.setRangeText(`\n${whitespace}`, start, end, "end");
    } else {
      return;
    }
    update(input);
  };

  return (
    <div
      className="CodeWysiwyg"
      style={getCodeBlockStyle(app.state, element)}
      dir="ltr"
    >
      <div
        className="CodeWysiwyg__body"
        onPointerDown={(event) => {
          if (event.target !== textarea.current) {
            event.preventDefault();
            textarea.current?.focus({ preventScroll: true });
          }
        }}
        style={{
          top: layout.headerHeight,
          background: palette.background,
          borderRadius: `0 0 ${DEFAULT_CODE_BLOCK_RADIUS}px ${DEFAULT_CODE_BLOCK_RADIUS}px`,
          font: layout.fontString,
          lineHeight: `${layout.lineHeightPx}px`,
          tabSize: DEFAULT_CODE_BLOCK_TAB_SIZE,
        }}
      >
        {element.showLineNumbers && (
          <div
            aria-hidden="true"
            className="CodeWysiwyg__numbers"
            style={{
              top: layout.paddingY,
              color: palette.lineNumber,
              width:
                layout.contentX -
                DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT / 2 -
                1,
              paddingRight: DEFAULT_CODE_BLOCK_GUTTER_PADDING_RIGHT / 2,
              borderRight: `1px solid ${palette.gutterDivider}`,
            }}
          >
            {layout.visualLines.map((line, i) => (
              <div key={i} style={{ height: layout.lineHeightPx }}>
                {line.logicalLineNumber}
              </div>
            ))}
          </div>
        )}
        <div
          className="CodeWysiwyg__content"
          style={{
            left: layout.contentX - 1,
            top: layout.paddingY,
            width: layout.contentWidth,
            height: layout.lineHeightPx * layout.visualLines.length,
            whiteSpace: element.wordWrap ? "pre-wrap" : "pre",
            overflowWrap: element.wordWrap ? "anywhere" : "normal",
          }}
        >
          <pre ref={mirror} aria-hidden="true">
            {element.code === "" ? (
              <span style={{ color: palette.placeholder }}>
                {t("codeBlock.placeholder")}
              </span>
            ) : (
              lines.map((tokens, index) => (
                <Fragment key={index}>
                  {index > 0 && "\n"}
                  {tokens.map((token, i) => (
                    <span key={i} style={{ color: palette.tokens[token.type] }}>
                      {token.text}
                    </span>
                  ))}
                </Fragment>
              ))
            )}
          </pre>
          <textarea
            ref={textarea}
            className="CodeWysiwyg__textarea"
            value={element.code}
            aria-label={t("element.code")}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap={element.wordWrap ? "soft" : "off"}
            style={{ caretColor: palette.tokens.plain }}
            onKeyDown={onKeyDown}
            onChange={(event) => update(event.currentTarget)}
            onScroll={(event) => {
              if (mirror.current) {
                mirror.current.scrollTop = event.currentTarget.scrollTop;
                mirror.current.scrollLeft = event.currentTarget.scrollLeft;
              }
            }}
          />
        </div>
      </div>
    </div>
  );
};
