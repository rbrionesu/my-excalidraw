import { useEffect, useState } from "react";

import {
  DEFAULT_CODE_BLOCK_HEADER_HEIGHT,
  sceneCoordsToViewportCoords,
} from "@excalidraw/common";
import {
  getCodeBlockPalette,
  resolveCodeBlockTheme,
  updateCodeBlockLayout,
} from "@excalidraw/element";

import type {
  ExcalidrawCodeElement,
  NonDeleted,
} from "@excalidraw/element/types";

import { copyTextToSystemClipboard } from "../clipboard";
import { t } from "../i18n";

import { checkIcon, copyIcon, codeWrapIcon } from "./icons";

import "./CodeBlockOverlay.scss";

import type App from "./App";
import type { AppState } from "../types";

export const getCodeBlockStyle = (
  state: AppState,
  element: ExcalidrawCodeElement,
): React.CSSProperties => {
  const { x, y } = sceneCoordsToViewportCoords(
    {
      sceneX: element.x + element.width / 2,
      sceneY: element.y + element.height / 2,
    },
    state,
  );
  return {
    left: x - state.offsetLeft - element.width / 2,
    top: y - state.offsetTop - element.height / 2,
    width: element.width,
    height: element.height,
    transform: `rotate(${element.angle}rad) scale(${state.zoom.value})`,
  };
};

export const CodeBlockOverlay = ({
  app,
  element,
}: {
  app: App;
  element: NonDeleted<ExcalidrawCodeElement>;
}) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (copied) {
      const timer = app.ownerWindow.setTimeout(() => setCopied(false), 1500);
      return () => app.ownerWindow.clearTimeout(timer);
    }
  }, [copied, app]);
  if (app.state.zoom.value < 0.6) {
    return null;
  }
  const palette = getCodeBlockPalette(
    resolveCodeBlockTheme(element, app.state.theme),
  );
  const copy = async () => {
    try {
      await copyTextToSystemClipboard(element.code);
      setCopied(true);
    } catch {
      app.setToast({ message: t("alerts.couldNotCopyToClipboard") });
    }
  };
  const copyLabel = copied ? t("codeBlock.copied") : t("codeBlock.copy");
  return (
    <div
      style={getCodeBlockStyle(app.state, element)}
      className="CodeBlockOverlay"
    >
      <div
        style={{
          height: DEFAULT_CODE_BLOCK_HEADER_HEIGHT,
          color: palette.headerText,
        }}
        className="CodeBlockOverlay__actions"
        onPointerDown={(event) => event.preventDefault()}
      >
        {!app.state.viewModeEnabled && !element.locked && (
          <button
            type="button"
            title={t("codeBlock.wordWrap")}
            aria-label={t("codeBlock.wordWrap")}
            aria-pressed={element.wordWrap}
            onClick={() => {
              const wordWrap = !element.wordWrap;
              app.store.scheduleCapture();
              updateCodeBlockLayout(
                element,
                app.scene,
                { wordWrap },
                app.renderEnvironment,
              );
              app.setState({ currentItemCodeWordWrap: wordWrap });
            }}
          >
            {codeWrapIcon}
          </button>
        )}
        <button
          type="button"
          aria-label={copyLabel}
          title={copyLabel}
          onClick={copy}
        >
          {copied ? checkIcon : copyIcon}
        </button>
      </div>
    </div>
  );
};
