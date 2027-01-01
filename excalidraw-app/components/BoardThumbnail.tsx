import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  getInitializedImageElements,
  getNonDeletedElements,
} from "@excalidraw/element";
import {
  useApp,
  useExcalidrawAppState,
  useExcalidrawElements,
} from "@excalidraw/excalidraw/components/App.context";
import { ImageIcon } from "@excalidraw/excalidraw/components/icons";
import { createExportPreview } from "@excalidraw/excalidraw/scene/export";

import { readLocalFiles } from "../data/LocalData";
import { importFromLocalStorage } from "../data/localStorage";

let renderQueue = Promise.resolve();

export const BoardThumbnail = ({
  boardId,
  active,
}: {
  boardId: string;
  active: boolean;
}) => {
  const app = useApp();
  const { theme, viewBackgroundColor } = useExcalidrawAppState();
  const scene = useExcalidrawElements();
  const liveElements = active ? scene : null;
  const liveBackground = active ? viewBackgroundColor : null;
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [src, setSrc] = useState<string>();

  useEffect(() => {
    const { IntersectionObserver } = app.ownerWindow;
    if (!IntersectionObserver) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      setVisible(entries[entries.length - 1].isIntersecting);
    });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, [app]);

  useLayoutEffect(() => {
    setSrc(undefined);
    if (!visible) {
      return;
    }

    const { ownerWindow } = app;
    const controller = new ownerWindow.AbortController();
    const { signal } = controller;
    const render = async () => {
      if (signal.aborted) {
        return;
      }
      const saved = liveElements ? null : importFromLocalStorage(boardId);
      const elements = liveElements ?? getNonDeletedElements(saved!.elements);
      if (!elements.length) {
        return;
      }

      const files = liveElements
        ? app.files
        : await readLocalFiles([
            ...new Set(
              getInitializedImageElements(elements).map((el) => el.fileId),
            ),
          ]);
      if (signal.aborted) {
        return;
      }

      const preview = createExportPreview(
        {
          elements,
          files,
          appState: {
            viewBackgroundColor:
              liveBackground ??
              saved?.appState?.viewBackgroundColor ??
              "#ffffff",
          },
        },
        { theme, padding: 8, environment: app.renderEnvironment },
      );
      const canvas = await preview.render({
        ownerWindow,
        signal,
        maxWidthOrHeight: 252,
        withBackground: true,
      });
      if (canvas && !signal.aborted) {
        setSrc(canvas.toDataURL());
      }
    };

    renderQueue = renderQueue.then(render).catch(() => {});
    return () => controller.abort();
  }, [app, boardId, liveElements, liveBackground, theme, visible]);

  return (
    <span ref={host} className="board-thumbnail" aria-hidden="true">
      {src ? <img alt="" src={src} /> : ImageIcon}
    </span>
  );
};
