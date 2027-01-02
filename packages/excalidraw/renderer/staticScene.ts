import {
  applyDarkModeFilter,
  COLOR_WHITE,
  FRAME_STYLE,
  THEME,
  throttleRAF,
} from "@excalidraw/common";
import { isElementLink } from "@excalidraw/element";
import { createPlaceholderEmbeddableLabel } from "@excalidraw/element";
import { getBoundTextElement } from "@excalidraw/element";
import {
  isEmbeddableElement,
  isIframeLikeElement,
  isTextElement,
} from "@excalidraw/element";
import {
  elementOverlapsWithFrame,
  getTargetFrame,
  isFrameClippable,
  shouldApplyFrameClip,
} from "@excalidraw/element";

import {
  getRenderElementWithPositionOverride,
  resolveElementRenderState,
  renderElement,
  withSavedContext,
} from "@excalidraw/element";

import { getRenderEnvironment } from "@excalidraw/element/renderEnvironment";

import { getElementAbsoluteCoords } from "@excalidraw/element";

import type { RenderEnvironment } from "@excalidraw/element/renderEnvironment";

import type { ElementRenderState } from "@excalidraw/element";

import type {
  ElementsMap,
  ExcalidrawElement,
  ExcalidrawFrameLikeElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import {
  getExternalLinkImg,
  getElementLinkImg,
  getLinkHandleFromCoords,
} from "../components/hyperlink/helpers";
import { frameTime, withShownElements } from "../remoteTransforms";
import { addElementRenderOffsets } from "../renderOverrides";

import {
  bootstrapCanvas,
  getNormalizedCanvasDimensions,
  snapScrollToDevicePixels,
} from "./helpers";

import type {
  StaticCanvasRenderConfig,
  StaticSceneRenderConfig,
} from "../scene/types";
import type { StaticCanvasAppState, Zoom } from "../types";

/**
 * A render failure is per-element on purpose, on export too: one bad element
 * must not blank the canvas or fail the export, the rest of the scene
 * survives it.
 */
const logElementRenderError = (
  error: unknown,
  element: NonDeletedExcalidrawElement,
) => {
  console.error(
    error,
    element.id,
    element.x,
    element.y,
    element.width,
    element.height,
  );
};

const GridLineColor = {
  [THEME.LIGHT]: {
    bold: "#dddddd",
    regular: "#e5e5e5",
  },
  [THEME.DARK]: {
    bold: applyDarkModeFilter("#dddddd"),
    regular: applyDarkModeFilter("#e5e5e5"),
  },
} as const;

const strokeGrid = (
  context: CanvasRenderingContext2D,
  /** grid cell pixel size */
  gridSize: number,
  /** setting to 1 will disble bold lines */
  gridStep: number,
  scrollX: number,
  scrollY: number,
  zoom: Zoom,
  theme: StaticCanvasRenderConfig["theme"],
  width: number,
  height: number,
  scale: number,
) => {
  const offsetX = (scrollX % gridSize) - gridSize;
  const offsetY = (scrollY % gridSize) - gridSize;

  const actualGridSize = gridSize * zoom.value;

  const spaceWidth = 1 / zoom.value;

  // scene units → device pixels
  const devicePixels = zoom.value * scale;

  const snapWidth = (maxWidthInCssPixels: number) => {
    const widthInDevicePixels = Math.min(
      scale,
      maxWidthInCssPixels * devicePixels,
    );
    if (widthInDevicePixels < 1) {
      return {
        lineWidth: widthInDevicePixels / devicePixels,
        center: null as number | null,
      };
    }
    const wholeWidth = Math.round(widthInDevicePixels);
    return {
      lineWidth: wholeWidth / devicePixels,
      center: wholeWidth % 2 ? 0.5 : 0,
    };
  };

  const snapPos = (position: number, center: number | null) =>
    center === null
      ? position
      : (Math.round(position * devicePixels - center) + center) / devicePixels;

  const regularStyle = snapWidth(1);
  const boldStyle = snapWidth(4);
  const drawRegular = actualGridSize >= 10;
  const maxX = offsetX + width + gridSize * 2;
  const maxY = offsetY + height + gridSize * 2;
  const vStart = offsetY - gridSize;
  const vEnd = Math.ceil(maxY);
  const hStart = offsetX - gridSize;
  const hEnd = Math.ceil(maxX);
  const boldStep = gridStep * gridSize;

  context.save();

  if (drawRegular) {
    const lineWidth = regularStyle.lineWidth;
    context.lineWidth = lineWidth;
    context.setLineDash([lineWidth * 3, spaceWidth + (lineWidth + spaceWidth)]);
    context.strokeStyle = GridLineColor[theme].regular;
    context.beginPath();
    for (let x = offsetX; x < maxX; x += gridSize) {
      const isBold = gridStep > 1 && Math.round(x - scrollX) % boldStep === 0;
      if (!isBold) {
        const position = snapPos(x, regularStyle.center);
        context.moveTo(position, vStart);
        context.lineTo(position, vEnd);
      }
    }
    for (let y = offsetY; y < maxY; y += gridSize) {
      const isBold = gridStep > 1 && Math.round(y - scrollY) % boldStep === 0;
      if (!isBold) {
        const position = snapPos(y, regularStyle.center);
        context.moveTo(hStart, position);
        context.lineTo(hEnd, position);
      }
    }
    context.stroke();
  }

  if (gridStep > 1) {
    context.lineWidth = boldStyle.lineWidth;
    context.setLineDash([]);
    context.strokeStyle = GridLineColor[theme].bold;
    context.beginPath();
    for (let x = offsetX; x < maxX; x += gridSize) {
      if (Math.round(x - scrollX) % boldStep === 0) {
        const position = snapPos(x, boldStyle.center);
        context.moveTo(position, vStart);
        context.lineTo(position, vEnd);
      }
    }
    for (let y = offsetY; y < maxY; y += gridSize) {
      if (Math.round(y - scrollY) % boldStep === 0) {
        const position = snapPos(y, boldStyle.center);
        context.moveTo(hStart, position);
        context.lineTo(hEnd, position);
      }
    }
    context.stroke();
  }

  context.restore();
};

export const frameClip = (
  frame: ExcalidrawFrameLikeElement,
  context: CanvasRenderingContext2D,
  renderConfig: StaticCanvasRenderConfig,
  appState: StaticCanvasAppState,
) => {
  context.translate(frame.x + appState.scrollX, frame.y + appState.scrollY);
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(
      0,
      0,
      frame.width,
      frame.height,
      FRAME_STYLE.radius / appState.zoom.value,
    );
  } else {
    context.rect(0, 0, frame.width, frame.height);
  }
  context.clip();
  context.translate(
    -(frame.x + appState.scrollX),
    -(frame.y + appState.scrollY),
  );
};

type LinkIconCanvasCacheType = "regularLink" | "elementLink";

const linkIconCanvasCache = new WeakMap<
  RenderEnvironment,
  Map<string, HTMLCanvasElement>
>();
const LINK_ICON_CACHE_MAX_ENTRIES = 8;

const getLinkIconCacheKey = (
  type: LinkIconCanvasCacheType,
  canvasWidth: number,
  canvasHeight: number,
  backgroundColor: string,
) => `${type}:${canvasWidth}x${canvasHeight}:${backgroundColor}`;

const renderLinkIcon = (
  element: NonDeletedExcalidrawElement,
  context: CanvasRenderingContext2D,
  appState: StaticCanvasAppState,
  elementsMap: ElementsMap,
  renderState: ElementRenderState,
  /** backing-store scale, see StaticCanvasRenderConfig["scale"] */
  scale: number,
  renderEnvironment: RenderEnvironment,
) => {
  if (element.link && !appState.selectedElementIds[element.id]) {
    const [x1, y1, x2, y2] = getElementAbsoluteCoords(element, elementsMap);
    const [x, y, width, height] = getLinkHandleFromCoords(
      [
        x1 + renderState.offset.x,
        y1 + renderState.offset.y,
        x2 + renderState.offset.x,
        y2 + renderState.offset.y,
      ],
      element.angle,
      appState,
    );
    const centerX = x + width / 2;
    const centerY = y + height / 2;
    context.save();
    context.translate(appState.scrollX + centerX, appState.scrollY + centerY);
    context.rotate(element.angle);

    const canvasKey: LinkIconCanvasCacheType = isElementLink(element.link)
      ? "elementLink"
      : "regularLink";

    const linkImg =
      canvasKey === "elementLink"
        ? getElementLinkImg(renderEnvironment)
        : getExternalLinkImg(renderEnvironment);

    if (linkImg.status !== "decoded") {
      context.restore();
      return;
    }

    const canvasWidth = Math.max(
      1,
      Math.floor(width * scale * appState.zoom.value),
    );
    const canvasHeight = Math.max(
      1,
      Math.floor(height * scale * appState.zoom.value),
    );
    const backgroundColor = appState.viewBackgroundColor || COLOR_WHITE;
    const cacheKey = getLinkIconCacheKey(
      canvasKey,
      canvasWidth,
      canvasHeight,
      backgroundColor,
    );

    let cache = linkIconCanvasCache.get(renderEnvironment);
    if (!cache) {
      cache = new Map();
      linkIconCanvasCache.set(renderEnvironment, cache);
    }

    let linkCanvas = cache.get(cacheKey);

    if (linkCanvas) {
      cache.delete(cacheKey);
      cache.set(cacheKey, linkCanvas);
    } else {
      linkCanvas = renderEnvironment.createCanvas();
      linkCanvas.width = canvasWidth;
      linkCanvas.height = canvasHeight;
      cache.set(cacheKey, linkCanvas);
      if (cache.size > LINK_ICON_CACHE_MAX_ENTRIES) {
        const lruKey = cache.keys().next().value;
        if (lruKey !== undefined) {
          cache.delete(lruKey);
        }
      }

      const linkCanvasCacheContext = linkCanvas.getContext("2d")!;
      linkCanvasCacheContext.scale(
        scale * appState.zoom.value,
        scale * appState.zoom.value,
      );

      // Seed a sane default so a corrupted color (silently rejected by the
      // canvas) falls back to white instead of a stale fillStyle.
      linkCanvasCacheContext.fillStyle = COLOR_WHITE;
      linkCanvasCacheContext.fillStyle = backgroundColor;

      linkCanvasCacheContext.fillRect(0, 0, width, height);

      linkCanvasCacheContext.drawImage(linkImg.img, 0, 0, width, height);

      linkCanvasCacheContext.restore();
    }
    context.globalAlpha = renderState.opacity;
    context.drawImage(linkCanvas, x - centerX, y - centerY, width, height);
    context.restore();
  }
};

type StaticSceneLayer = {
  elements: readonly NonDeletedExcalidrawElement[];
  draw: (element: NonDeletedExcalidrawElement) => void;
};

// Keep one canvas, clip and set of binding maps for the entire draw. The
// preview can pause between elements without changing their paint order.
const prepareStaticScene = ({
  canvas,
  rc,
  elementsMap: givenElementsMap,
  allElementsMap: givenAllElementsMap,
  visibleElements: givenVisibleElements,
  renderer,
  scale,
  appState: unsnappedAppState,
  renderConfig: givenRenderConfig,
}: StaticSceneRenderConfig): StaticSceneLayer[] => {
  if (canvas === null) {
    return [];
  }

  // What glides is drawn as it is shown in this frame. Asked for here and not
  // by the caller: a throttled draw runs a frame after it was asked for. And
  // for the elements drawn here, which can be from before the newest step.
  const glides = givenRenderConfig.remoteTransforms?.show(
    frameTime(canvas.ownerDocument),
    givenElementsMap,
  );
  const renderConfig = glides?.offsets.size
    ? {
        ...givenRenderConfig,
        elementRenderOverrides: addElementRenderOffsets(
          givenRenderConfig.elementRenderOverrides,
          glides.offsets,
        ),
      }
    : givenRenderConfig;
  // an element on its way to another size or shape is drawn as another one,
  // and is that one to everything drawn with it: its label, what it clips
  const reshaped = glides?.elements.size ? glides.elements : null;
  const elementsMap = reshaped
    ? withShownElements(givenElementsMap, reshaped)
    : givenElementsMap;
  const allElementsMap = reshaped
    ? withShownElements(givenAllElementsMap, reshaped)
    : givenAllElementsMap;
  // The destination may be off screen while the element is still in view.
  // Recheck only the gliding elements, in their current shape and position,
  // keeping scene order and the host's own render offsets.
  let visibleElements = givenVisibleElements;
  if (renderer && glides && (glides.offsets.size || reshaped)) {
    const offsets = new Map<string, { x: number; y: number }>();
    for (const changed of [glides.offsets, glides.elements]) {
      for (const id of changed.keys()) {
        offsets.set(
          id,
          renderConfig.elementRenderOverrides?.get(id)?.offset ?? {
            x: 0,
            y: 0,
          },
        );
      }
    }
    visibleElements = renderer.getVisibleElementsWithRenderOffsets(
      givenVisibleElements,
      givenElementsMap,
      unsnappedAppState,
      offsets,
      elementsMap,
    );
  }
  if (reshaped) {
    visibleElements = visibleElements.map(
      (element) =>
        (reshaped.get(element.id) as typeof element | undefined) ?? element,
    );
  }

  const { renderGrid = true, isExporting } = renderConfig;
  // export draws vectors, not cached bitmaps — nothing to keep on the grid
  const appState = isExporting
    ? unsnappedAppState
    : snapScrollToDevicePixels(unsnappedAppState, scale);

  const [normalizedWidth, normalizedHeight] = getNormalizedCanvasDimensions(
    canvas,
    scale,
  );

  const context = bootstrapCanvas({
    canvas,
    scale,
    normalizedWidth,
    normalizedHeight,
    theme: appState.theme,
    isExporting,
    viewBackgroundColor: appState.viewBackgroundColor,
  });

  // Apply zoom
  context.scale(appState.zoom.value, appState.zoom.value);

  // Grid
  if (renderGrid) {
    strokeGrid(
      context,
      appState.gridSize,
      appState.gridStep,
      appState.scrollX,
      appState.scrollY,
      appState.zoom,
      renderConfig.theme,
      normalizedWidth / appState.zoom.value,
      normalizedHeight / appState.zoom.value,
      scale,
    );
  }

  if (renderConfig.clipToFrame) {
    const frame = renderConfig.clipToFrame;
    context.beginPath();
    context.rect(
      frame.x + appState.scrollX,
      frame.y + appState.scrollY,
      frame.width,
      frame.height,
    );
    context.clip();
  }

  const baseTransform =
    typeof context.getTransform === "function"
      ? context.getTransform()
      : undefined;
  const effectiveRenderConfig =
    baseTransform && typeof baseTransform.a === "number"
      ? { ...renderConfig, baseTransform }
      : renderConfig;

  const groupsToBeAddedToFrame = new Set<string>();

  if (appState.frameToHighlight) {
    visibleElements.forEach((element) => {
      if (
        element.groupIds.length > 0 &&
        appState.frameToHighlight &&
        appState.selectedElementIds[element.id] &&
        (elementOverlapsWithFrame(
          element,
          appState.frameToHighlight,
          elementsMap,
        ) ||
          element.groupIds.find((groupId) =>
            groupsToBeAddedToFrame.has(groupId),
          ))
      ) {
        element.groupIds.forEach((groupId) =>
          groupsToBeAddedToFrame.add(groupId),
        );
      }
    });
  }

  const inFrameGroupsMap = new Map<string, boolean>();

  const getRenderState = (element: ExcalidrawElement) =>
    resolveElementRenderState(
      element,
      elementsMap,
      effectiveRenderConfig,
      allElementsMap,
    );

  const clipElementToFrame = (
    element: NonDeletedExcalidrawElement,
    renderState: ElementRenderState,
  ) => {
    if (
      !(element.frameId || appState.frameToHighlight?.id) ||
      !appState.frameRendering.enabled ||
      !appState.frameRendering.clip ||
      !isFrameClippable(element, elementsMap)
    ) {
      return;
    }
    const targetFrame = getTargetFrame(element, elementsMap, appState);
    if (!targetFrame) {
      return;
    }
    const frameState = getRenderState(targetFrame);
    const frame = getRenderElementWithPositionOverride(
      targetFrame,
      frameState.offset,
    );
    const isTranslated = (state: ElementRenderState) =>
      state.offset.x !== 0 || state.offset.y !== 0;
    if (
      (element.frameId === frame.id &&
        (isTranslated(renderState) || isTranslated(frameState))) ||
      shouldApplyFrameClip(
        getRenderElementWithPositionOverride(element, renderState.offset),
        frame,
        appState,
        elementsMap,
        inFrameGroupsMap,
      )
    ) {
      frameClip(frame, context, effectiveRenderConfig, appState);
    }
  };

  let hasIframeLikeElements = false;
  for (let i = 0; i < visibleElements.length; i++) {
    if (isIframeLikeElement(visibleElements[i])) {
      hasIframeLikeElements = true;
      break;
    }
  }

  const contentElements = hasIframeLikeElements
    ? visibleElements.filter((el) => !isIframeLikeElement(el))
    : visibleElements;

  const content: StaticSceneLayer = {
    elements: contentElements,
    draw: (element) => {
      try {
        if (
          isTextElement(element) &&
          element.containerId &&
          elementsMap.has(element.containerId)
        ) {
          return;
        }

        const boundTextElement = element.boundElements?.length
          ? getBoundTextElement(element, elementsMap)
          : null;

        const renderState = getRenderState(element);
        const mayClipToFrame =
          (element.frameId !== null || !!appState.frameToHighlight?.id) &&
          appState.frameRendering.enabled &&
          appState.frameRendering.clip;

        if (mayClipToFrame) {
          context.save();
          try {
            clipElementToFrame(element, renderState);
            renderElement(
              element,
              elementsMap,
              allElementsMap,
              rc,
              context,
              effectiveRenderConfig,
              appState,
              renderState,
            );

            if (boundTextElement) {
              renderElement(
                boundTextElement,
                elementsMap,
                allElementsMap,
                rc,
                context,
                effectiveRenderConfig,
                appState,
              );
            }
          } finally {
            context.restore();
          }
        } else {
          renderElement(
            element,
            elementsMap,
            allElementsMap,
            rc,
            context,
            effectiveRenderConfig,
            appState,
            renderState,
          );

          if (boundTextElement) {
            renderElement(
              boundTextElement,
              elementsMap,
              allElementsMap,
              rc,
              context,
              effectiveRenderConfig,
              appState,
            );
          }
        }

        if (
          element.link &&
          !isExporting &&
          renderConfig.renderLinks !== false
        ) {
          renderLinkIcon(
            element,
            context,
            appState,
            elementsMap,
            renderState,
            scale,
            getRenderEnvironment(renderConfig.renderEnvironment),
          );
        }
      } catch (error: any) {
        if (baseTransform) {
          context.setTransform(
            baseTransform.a,
            baseTransform.b,
            baseTransform.c,
            baseTransform.d,
            baseTransform.e,
            baseTransform.f,
          );
        }
        logElementRenderError(error, element);
      }
    },
  };

  const embeds: StaticSceneLayer = {
    elements: hasIframeLikeElements
      ? visibleElements.filter(isIframeLikeElement)
      : [],
    draw: (element) => {
      try {
        const renderState = getRenderState(element);
        withSavedContext(context, () => {
          clipElementToFrame(element, renderState);
          renderElement(
            element,
            elementsMap,
            allElementsMap,
            rc,
            context,
            renderConfig,
            appState,
            renderState,
          );

          if (
            isIframeLikeElement(element) &&
            (isExporting ||
              (isEmbeddableElement(element) &&
                renderConfig.embedsValidationStatus.get(element.id) !==
                  true)) &&
            element.width &&
            element.height
          ) {
            const label = {
              ...createPlaceholderEmbeddableLabel(
                element,
                renderConfig.renderEnvironment,
              ),
              // Synthetic visual: resolve overrides and frame opacity through
              // its owner, without creating another animation target.
              id: element.id,
              frameId: element.frameId,
            };
            renderElement(
              label,
              elementsMap,
              allElementsMap,
              rc,
              context,
              renderConfig,
              appState,
            );
          }
          if (!isExporting && renderConfig.renderLinks !== false) {
            renderLinkIcon(
              element,
              context,
              appState,
              elementsMap,
              renderState,
              scale,
              getRenderEnvironment(renderConfig.renderEnvironment),
            );
          }
        });
      } catch (error: any) {
        logElementRenderError(error, element);
      }
    },
  };

  const pending: StaticSceneLayer = {
    elements: renderConfig.pendingFlowchartNodes ?? [],
    draw: (element) => {
      try {
        renderElement(
          element,
          elementsMap,
          allElementsMap,
          rc,
          context,
          renderConfig,
          appState,
        );
      } catch (error) {
        logElementRenderError(error, element);
      }
    },
  };
  return [content, embeds, pending];
};

const _renderStaticScene = (config: StaticSceneRenderConfig) => {
  for (const { elements, draw } of prepareStaticScene(config)) {
    elements.forEach(draw);
  }
};

export const renderStaticSceneInBatches = async (
  config: StaticSceneRenderConfig,
  ownerWindow: Window,
  signal: AbortSignal,
) => {
  const { performance } = ownerWindow;
  // Leave time in each frame for input, layout and paint.
  const budget = 10;
  let start = performance.now();
  for (const { elements, draw } of prepareStaticScene(config)) {
    for (const element of elements) {
      if (performance.now() - start >= budget) {
        await new Promise((resolve) => ownerWindow.setTimeout(resolve, 0));
        if (signal.aborted) {
          return;
        }
        start = performance.now();
      }
      draw(element);
    }
  }
};

type StaticSceneThrottle = ReturnType<typeof throttleRAF>;

const staticSceneThrottles = new WeakMap<
  HTMLCanvasElement,
  { throttle: StaticSceneThrottle; ownerWindow: Window }
>();

const getStaticSceneThrottle = (canvas: HTMLCanvasElement) => {
  const ownerWindow = canvas.ownerDocument.defaultView ?? window;
  let entry = staticSceneThrottles.get(canvas);
  // the owner window is captured when the throttle is built, so a canvas
  // adopted into another document (moved rather than remounted) would keep
  // scheduling on the old window's rAF -- which never fires once that window
  // is closed. rebuild whenever the owner window no longer matches.
  if (entry && entry.ownerWindow !== ownerWindow) {
    entry.throttle.cancel();
    entry = undefined;
  }
  if (!entry) {
    entry = {
      throttle: throttleRAF((config: StaticSceneRenderConfig) => {
        _renderStaticScene(config);
      }, ownerWindow),
      ownerWindow,
    };
    staticSceneThrottles.set(canvas, entry);
  }
  return entry.throttle;
};

/**
 * Throttled to animation framerate, one throttle per canvas. A shared
 * throttle drops all but the last caller's pending frame when multiple
 * editors render in the same frame, and a module-realm scheduler would run
 * popout renders on the main window's rAF, which freezes while that window
 * is hidden.
 */
export const renderStaticSceneThrottled = (config: StaticSceneRenderConfig) => {
  getStaticSceneThrottle(config.canvas)(config);
};

/** Drops the canvas' pending frame; the throttle itself is dropped with the
 * canvas. */
export const cancelStaticSceneThrottle = (canvas: HTMLCanvasElement) => {
  staticSceneThrottles.get(canvas)?.throttle.cancel();
};

/**
 * Static scene is the non-ui canvas where we render elements.
 */
export const renderStaticScene = (
  renderConfig: StaticSceneRenderConfig,
  throttle?: boolean,
) => {
  if (throttle) {
    renderStaticSceneThrottled(renderConfig);
    return;
  }

  // An immediate draw supersedes any queued frame for the same canvas.
  cancelStaticSceneThrottle(renderConfig.canvas);
  _renderStaticScene(renderConfig);
};
