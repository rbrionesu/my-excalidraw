import { getInitializedImageElements } from "@excalidraw/element";
import { saveAsJSON } from "@excalidraw/excalidraw/data/json";
import { t } from "@excalidraw/excalidraw/i18n";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

export const saveWithoutNotes = async (api: ExcalidrawImperativeAPI) => {
  const elements = api.getSceneElements();
  const files = api.getFiles();
  if (
    getInitializedImageElements(elements).some(({ fileId }) => !files[fileId])
  ) {
    api.setToast({ message: t("presentation.missingImages") });
    return;
  }
  try {
    await saveAsJSON({
      data: {
        elements: elements.map((element) => {
          const presentation = element.customData?.presentation;
          if (
            element.type !== "frame" ||
            typeof presentation?.notes !== "string"
          ) {
            return element;
          }
          return {
            ...element,
            customData: {
              ...element.customData,
              presentation: { ...presentation, notes: "" },
            },
          };
        }),
        files,
        appState: api.getAppState(),
      },
      filename: `${api.getName()}-without-notes`,
      fileHandle: null,
    });
  } catch (error: any) {
    if (error?.name !== "AbortError") {
      api.setToast({ message: t("errors.saveFileError") });
    }
  }
};
