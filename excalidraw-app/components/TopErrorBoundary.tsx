import Trans from "@excalidraw/excalidraw/components/Trans";
import { t } from "@excalidraw/excalidraw/i18n";
import React from "react";

import { STORAGE_KEYS } from "../app_constants";
import { boardKey, clearBoard } from "../data/boards";
import { LocalData } from "../data/LocalData";

const showSavedScene = (node: HTMLTextAreaElement | null, boardId: string) => {
  if (!node) {
    return;
  }

  try {
    const storage = node.ownerDocument.defaultView?.localStorage;
    node.value =
      storage?.getItem(
        boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId),
      ) ?? "";
  } catch (error) {
    console.error(error);
  }
};

const clearCanvas = (
  event: React.MouseEvent<HTMLButtonElement>,
  boardId: string,
) => {
  const view = event.currentTarget.ownerDocument.defaultView;
  try {
    if (view) {
      LocalData.cancelSave();
      clearBoard(view.localStorage, boardId);
      view.location.reload();
    }
  } catch (error) {
    console.error(error);
  }
};

export class TopErrorBoundary extends React.Component<
  React.PropsWithChildren<{ boardId: string }>,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="ErrorSplash excalidraw">
        <div className="ErrorSplash-messageContainer">
          <div className="ErrorSplash-paragraph bigger align-center">
            <Trans
              i18nKey="errorSplash.headingMain"
              button={(el) => (
                <button
                  onClick={(event) =>
                    event.currentTarget.ownerDocument.defaultView?.location.reload()
                  }
                >
                  {el}
                </button>
              )}
            />
          </div>
          <div className="ErrorSplash-paragraph align-center">
            <Trans
              i18nKey="errorSplash.clearCanvasMessage"
              button={(el) => (
                <button
                  onClick={(event) => clearCanvas(event, this.props.boardId)}
                >
                  {el}
                </button>
              )}
            />
            <div className="smaller">{t("errorSplash.clearCanvasCaveat")}</div>
          </div>
          <div className="ErrorSplash-paragraph">
            <label className="ErrorSplash-details">
              {t("errorSplash.sceneContent")}
              <textarea
                ref={(node) => showSavedScene(node, this.props.boardId)}
                rows={5}
                onFocus={(event) => event.currentTarget.select()}
                readOnly
              />
            </label>
          </div>
        </div>
      </div>
    );
  }
}
