import { hashElementsVersion } from "@excalidraw/element";
import { useApp } from "@excalidraw/excalidraw/components/App.context";
import { useStableCallback } from "@excalidraw/excalidraw/hooks/useStableCallback";
import { t } from "@excalidraw/excalidraw/i18n";
import { createExportPreview } from "@excalidraw/excalidraw/scene/export";
import { memo, useEffect, useRef, useState } from "react";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import type { Slide } from "./slides";

let thumbnailRenderQueue = Promise.resolve();

export const SlidePreview = memo(
  ({
    api,
    slide: { frame, elements },
    quality,
  }: {
    api: ExcalidrawImperativeAPI;
    slide: Slide;
    quality: "thumbnail" | "full";
  }) => {
    const app = useApp();
    const host = useRef<HTMLSpanElement>(null);
    const [visible, setVisible] = useState(quality === "full");
    const { viewBackgroundColor, theme } = api.getAppState();
    const files = api.getFiles();

    useEffect(() => {
      const node = host.current;
      const Observer = node?.ownerDocument.defaultView?.IntersectionObserver;
      if (!node || !Observer || quality === "full") {
        setVisible(true);
        return;
      }
      const observer = new Observer(([entry]) =>
        setVisible(entry.isIntersecting),
      );
      observer.observe(node);
      return () => observer.disconnect();
    }, [quality, frame.id]);

    const revision = visible ? hashElementsVersion(elements) : null;
    const getElements = useStableCallback(() => elements);

    useEffect(() => {
      const node = host.current;
      if (!node || revision === null) {
        return;
      }
      const { ownerWindow } = app;
      const controller = new ownerWindow.AbortController();
      const { signal } = controller;
      const render = async () => {
        if (signal.aborted) {
          return;
        }
        const preview = createExportPreview(
          { elements: getElements(), files, appState: { viewBackgroundColor } },
          { exportingFrame: frame, theme, environment: app.renderEnvironment },
        );
        const canvas = await preview.render({
          ownerWindow,
          signal,
          maxWidthOrHeight: quality === "full" ? 2560 : 480,
          withBackground: true,
        });
        if (canvas && !signal.aborted) {
          canvas.style.cssText =
            "display:block;width:100%;height:100%;object-fit:contain";
          node.replaceChildren(canvas);
        }
      };
      const runRender = () => {
        const task =
          quality === "thumbnail"
            ? (thumbnailRenderQueue = thumbnailRenderQueue.then(render, render))
            : render();
        task.catch(() => {
          if (!signal.aborted) {
            node.textContent = t("presentation.previewFailed");
          }
        });
      };
      const timeout = ownerWindow.setTimeout(
        runRender,
        quality === "full" ? 0 : 100,
      );
      return () => {
        ownerWindow.clearTimeout(timeout);
        controller.abort();
      };
    }, [
      app,
      files,
      frame,
      getElements,
      quality,
      revision,
      theme,
      viewBackgroundColor,
    ]);

    return (
      <span
        key={frame.id}
        ref={host}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
    );
  },
);
