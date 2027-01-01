import { arrayToMap } from "@excalidraw/common";
import {
  BindableElement,
  BoundElement,
  duplicateElements,
  getCommonBounds,
  isBoundToContainer,
  isNonDeletedElement,
  newElementWith,
  newFrameElement,
  syncMovedIndices,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";

import type {
  ExcalidrawElement,
  ExcalidrawFrameElement,
  NonDeleted,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

type PresentationData = {
  version: 1;
  order: number;
  hidden: boolean;
  notes: string;
};

export type Slide = {
  frame: NonDeleted<ExcalidrawFrameElement>;
  elements: NonDeletedExcalidrawElement[];
  order: number;
  hidden: boolean;
  notes: string;
};

const SLIDE_WIDTH = 1600;
const SLIDE_HEIGHT = 900;
export const SLIDE_SIZE = `${SLIDE_WIDTH} × ${SLIDE_HEIGHT}`;
const SLIDE_GAP = 100;

const isPresentationData = (value: unknown): value is PresentationData => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const { version, order, hidden, notes } = value as Partial<PresentationData>;
  return (
    version === 1 &&
    Number.isFinite(order) &&
    typeof hidden === "boolean" &&
    typeof notes === "string"
  );
};

export const isSlideFrame = (
  element: ExcalidrawElement,
): element is Slide["frame"] & {
  customData: { presentation: PresentationData };
} =>
  element.type === "frame" &&
  isNonDeletedElement(element) &&
  isPresentationData(element.customData?.presentation);

export const getSlides = (elements: readonly ExcalidrawElement[]): Slide[] => {
  const slides = new Map<string, Slide>();
  for (const frame of elements) {
    if (!isSlideFrame(frame)) {
      continue;
    }
    const { order, hidden, notes } = frame.customData.presentation;
    slides.set(frame.id, { frame, order, hidden, notes, elements: [] });
  }
  if (!slides.size) {
    return [];
  }
  const byId = arrayToMap(elements);
  for (const element of elements) {
    if (!isNonDeletedElement(element)) {
      continue;
    }
    const frameId =
      element.type === "frame"
        ? element.id
        : element.frameId ??
          (isBoundToContainer(element)
            ? byId.get(element.containerId)?.frameId
            : null);
    if (frameId) {
      slides.get(frameId)?.elements.push(element);
    }
  }
  return Array.from(slides.values()).sort((a, b) => a.order - b.order);
};

const newPresentationData = (order: number): PresentationData => ({
  version: 1,
  order,
  hidden: false,
  notes: "",
});

const updateElements = (
  api: ExcalidrawImperativeAPI,
  elements: readonly ExcalidrawElement[],
) => {
  api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
};

const setSlideOrder = (
  elements: readonly ExcalidrawElement[],
  slides: readonly Slide[],
) => {
  const replacements = new Map<string, ExcalidrawFrameElement>();
  slides.forEach(({ frame, order }, index) => {
    if (order !== index) {
      replacements.set(
        frame.id,
        newElementWith(frame, {
          customData: {
            ...frame.customData,
            presentation: { ...frame.customData?.presentation, order: index },
          },
        }),
      );
    }
  });
  return elements.map((element) => replacements.get(element.id) ?? element);
};

export const focusSlide = (api: ExcalidrawImperativeAPI, id: string) => {
  if (api.getAppState().activeTool.type !== "selection") {
    api.setActiveTool({ type: "selection" });
  }
  api.selection.select(id, {
    deep: true,
    includeLocked: true,
    captureUpdate: CaptureUpdateAction.NEVER,
  });
  api.setViewport({
    target: id,
    fit: "scale-down",
    offsets: { ui: { reserve: { stylesPanel: true } } },
  });
};

export const createSlide = (api: ExcalidrawImperativeAPI): string => {
  const elements = api.getSceneElementsIncludingDeleted();
  const active = api.getSceneElements();
  const [, minY, maxX] = getCommonBounds(active);
  const slides = getSlides(active);
  const frame = newFrameElement({
    x: active.length ? maxX + SLIDE_GAP : 0,
    y: minY,
    width: SLIDE_WIDTH,
    height: SLIDE_HEIGHT,
    customData: { presentation: newPresentationData(slides.length) },
  });
  updateElements(
    api,
    syncMovedIndices(
      [...setSlideOrder(elements, slides), frame],
      arrayToMap([frame]),
    ),
  );
  return frame.id;
};

export const convertToSlide = (
  api: ExcalidrawImperativeAPI,
  frameId: string,
): void => {
  const elements = api.getSceneElementsIncludingDeleted();
  const frame = elements.find((element) => element.id === frameId);
  if (!frame || frame.type !== "frame" || frame.isDeleted) {
    return;
  }
  const slides = getSlides(elements);
  if (slides.some((slide) => slide.frame.id === frameId)) {
    return;
  }
  const nextFrame = newElementWith(frame, {
    customData: {
      ...frame.customData,
      presentation: newPresentationData(slides.length),
    },
  });
  updateElements(
    api,
    setSlideOrder(elements, slides).map((element) =>
      element.id === frameId ? nextFrame : element,
    ),
  );
};

export const duplicateSlide = (
  api: ExcalidrawImperativeAPI,
  id: string,
): string | null => {
  const elements = api.getSceneElementsIncludingDeleted();
  const active = api.getSceneElements();
  const slides = getSlides(active);
  const index = slides.findIndex((slide) => slide.frame.id === id);
  if (index < 0) {
    return null;
  }
  const source = slides[index];
  const sourceElements = source.elements;
  const [, , maxX] = getCommonBounds(active);
  const [minX] = getCommonBounds(sourceElements);
  const offset = maxX + SLIDE_GAP - minX;
  const { duplicatedElements, origIdToDuplicateId } = duplicateElements({
    type: "everything",
    elements: sourceElements,
    preserveFrameChildrenOrder: true,
    overrides: ({ duplicateElement }) => ({ x: duplicateElement.x + offset }),
  });
  const frameId = origIdToDuplicateId.get(id);
  const duplicate = getSlides(duplicatedElements).find(
    (slide) => slide.frame.id === frameId,
  );
  if (!duplicate) {
    return null;
  }
  slides.splice(index + 1, 0, duplicate);
  updateElements(
    api,
    syncMovedIndices(
      setSlideOrder([...elements, ...duplicatedElements], slides),
      arrayToMap(duplicatedElements),
    ),
  );
  return duplicate.frame.id;
};

export const deleteSlide = (api: ExcalidrawImperativeAPI, id: string): void => {
  const elements = api.getSceneElementsIncludingDeleted();
  const active = api.getSceneElements();
  const slide = getSlides(active).find(({ frame }) => frame.id === id);
  if (!slide) {
    return;
  }
  const deleted = slide.elements;
  const next = arrayToMap<ExcalidrawElement>(elements);
  for (const element of deleted) {
    next.set(
      element.id,
      newElementWith<ExcalidrawElement>(element, { isDeleted: true }),
    );
  }
  for (const element of deleted) {
    BoundElement.unbindAffected(next, element, (affected, updates) => {
      next.set(affected.id, newElementWith(affected, updates));
    });
    BindableElement.unbindAffected(next, element, (affected, updates) => {
      const current = next.get(affected.id) ?? affected;
      next.set(affected.id, newElementWith(current, updates));
    });
  }
  const { selectedElementIds, selectedLinearElement } = api.getAppState();
  const selected = Object.fromEntries(
    Object.entries(selectedElementIds).filter(
      ([id]) => !next.get(id)?.isDeleted,
    ),
  );
  api.updateScene({
    elements: Array.from(next.values()),
    appState: {
      selectedElementIds: selected,
      selectedLinearElement:
        selectedLinearElement &&
        next.get(selectedLinearElement.elementId)?.isDeleted
          ? null
          : selectedLinearElement,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};

export const updateSlide = (
  api: ExcalidrawImperativeAPI,
  id: string,
  patch: { notes?: string; hidden?: boolean },
): void => {
  const elements = api.getSceneElementsIncludingDeleted();
  const slide = getSlides(elements).find(({ frame }) => frame.id === id);
  if (!slide) {
    return;
  }
  const { notes = slide.notes, hidden = slide.hidden } = patch;
  if (notes === slide.notes && hidden === slide.hidden) {
    return;
  }
  const frame = newElementWith(slide.frame, {
    customData: {
      ...slide.frame.customData,
      presentation: { ...slide.frame.customData?.presentation, notes, hidden },
    },
  });
  updateElements(
    api,
    elements.map((element) => (element.id === id ? frame : element)),
  );
};

export const renameSlide = (
  api: ExcalidrawImperativeAPI,
  id: string,
  name: string | null,
): void => {
  if (api.isDestroyed || api.getAppState().viewModeEnabled) {
    return;
  }
  const frame = api.getSceneElementsMapIncludingDeleted().get(id);
  if (!frame || !isSlideFrame(frame) || frame.locked || frame.name === name) {
    return;
  }
  const renamed = newElementWith(frame, { name });
  updateElements(
    api,
    api
      .getSceneElementsIncludingDeleted()
      .map((element) => (element.id === id ? renamed : element)),
  );
};

export const moveSlide = (
  api: ExcalidrawImperativeAPI,
  id: string,
  toIndex: number,
): void => {
  const elements = api.getSceneElementsIncludingDeleted();
  const slides = getSlides(elements);
  const fromIndex = slides.findIndex(({ frame }) => frame.id === id);
  const target = Math.max(0, Math.min(slides.length - 1, toIndex));
  if (!Number.isInteger(toIndex) || fromIndex < 0 || fromIndex === target) {
    return;
  }
  const [slide] = slides.splice(fromIndex, 1);
  slides.splice(target, 0, slide);
  updateElements(api, setSlideOrder(elements, slides));
};
