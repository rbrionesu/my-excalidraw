import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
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

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { STORAGE_KEYS } from "../app_constants";
import { boardKey } from "../data/boards";
import { readLocalFiles } from "../data/LocalData";
import { importFromLocalStorage } from "../data/localStorage";

let renderQueue = Promise.resolve();

const MAX_THUMBNAIL_CACHE_ENTRIES = 64;
const thumbnailCacheByApp = new WeakMap<object, Map<string, string>>();

const getAppThumbnailCache = (app: object) => {
  let cache = thumbnailCacheByApp.get(app);
  if (!cache) {
    cache = new Map();
    thumbnailCacheByApp.set(app, cache);
  }
  return cache;
};

const getCachedThumbnail = (app: object, key: string) => {
  const cache = thumbnailCacheByApp.get(app);
  const cached = cache?.get(key);
  if (cached !== undefined && cache) {
    cache.delete(key);
    cache.set(key, cached);
  }
  return cached;
};

const setCachedThumbnail = (app: object, key: string, value: string) => {
  const cache = getAppThumbnailCache(app);
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_THUMBNAIL_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
};

const getInactiveBoardCacheKey = (boardId: string, theme: string) => {
  const version =
    localStorage.getItem(boardKey(STORAGE_KEYS.VERSION_DATA_STATE, boardId)) ??
    "";
  const rawElements = localStorage.getItem(
    boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, boardId),
  );
  const rawState = localStorage.getItem(
    boardKey(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE, boardId),
  );
  if (!rawElements) {
    return null;
  }
  return `${boardId}|${theme}|${version}|${rawElements.length}|${
    rawState?.length ?? 0
  }`;
};

const BoardThumbnailInner = ({
  boardId,
  liveElements,
  liveBackground,
}: {
  boardId: string;
  liveElements: readonly NonDeletedExcalidrawElement[] | null;
  liveBackground: string | null;
}) => {
  const app = useApp();
  const { theme } = useExcalidrawAppState();
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);

  const cacheKey = liveElements
    ? null
    : getInactiveBoardCacheKey(boardId, theme);
  const cachedSrc = cacheKey ? getCachedThumbnail(app, cacheKey) : undefined;
  const [src, setSrc] = useState<string | undefined>(cachedSrc);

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
    if (cachedSrc) {
      setSrc(cachedSrc);
      return;
    }
    setSrc(undefined);
    if (!visible || (!liveElements && !cacheKey)) {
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
        const dataUrl = canvas.toDataURL();
        if (cacheKey) {
          setCachedThumbnail(app, cacheKey, dataUrl);
        }
        setSrc(dataUrl);
      }
    };

    renderQueue = renderQueue.then(render).catch(() => {});
    return () => controller.abort();
  }, [
    app,
    boardId,
    cacheKey,
    cachedSrc,
    liveBackground,
    liveElements,
    theme,
    visible,
  ]);

  return (
    <span ref={host} className="board-thumbnail" aria-hidden="true">
      {src ? <img alt="" src={src} /> : ImageIcon}
    </span>
  );
};

const ActiveBoardThumbnail = ({ boardId }: { boardId: string }) => {
  const { viewBackgroundColor } = useExcalidrawAppState();
  const scene = useExcalidrawElements();
  return (
    <BoardThumbnailInner
      boardId={boardId}
      liveElements={scene}
      liveBackground={viewBackgroundColor}
    />
  );
};

export const BoardThumbnail = memo(
  ({ boardId, active }: { boardId: string; active: boolean }) =>
    active ? (
      <ActiveBoardThumbnail boardId={boardId} />
    ) : (
      <BoardThumbnailInner
        boardId={boardId}
        liveElements={null}
        liveBackground={null}
      />
    ),
);
