import Trans from "@excalidraw/excalidraw/components/Trans";
import { t } from "@excalidraw/excalidraw/i18n";
import React from "react";

import { STORAGE_KEYS } from "../app_constants";

const showSavedScene = (node: HTMLTextAreaElement | null) => {
  if (!node) {
    return;
  }

  try {
    const storage = node.ownerDocument.defaultView?.localStorage;
    node.value = storage?.getItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS) ?? "";
  } catch (error) {
    console.error(error);
  }
};

const clearCanvas = (event: React.MouseEvent<HTMLButtonElement>) => {
  const view = event.currentTarget.ownerDocument.defaultView;
  try {
    view?.localStorage.removeItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS);
    view?.localStorage.removeItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE);
    view?.location.reload();
  } catch (error) {
    console.error(error);
  }
};

export class TopErrorBoundary extends React.Component<
  React.PropsWithChildren,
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
              button={(el) => <button onClick={clearCanvas}>{el}</button>}
            />
            <div className="smaller">{t("errorSplash.clearCanvasCaveat")}</div>
          </div>
          <div className="ErrorSplash-paragraph">
            <label className="ErrorSplash-details">
              {t("errorSplash.sceneContent")}
              <textarea
                ref={showSavedScene}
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
