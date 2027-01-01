import { createElement } from "react";
import { vi } from "vitest";

import { pointFrom } from "@excalidraw/math";
import {
  isArrowElement,
  newElementWith,
  newFrameElement,
  validateFractionalIndices,
} from "@excalidraw/element";
import {
  CaptureUpdateAction,
  Excalidraw,
  restoreElements,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import { Keyboard } from "@excalidraw/excalidraw/tests/helpers/ui";
import { act, render } from "@excalidraw/excalidraw/tests/test-utils";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import {
  convertToSlide,
  createSlide,
  deleteSlide,
  duplicateSlide,
  getSlides,
  moveSlide,
  renameSlide,
  updateSlide,
} from "./slides";

const taggedFrame = (order: number) =>
  newFrameElement({
    x: 0,
    y: 0,
    width: 1600,
    height: 900,
    customData: {
      presentation: { version: 1, order, hidden: false, notes: "" },
    },
  });

const renderEditor = async () => {
  await render(createElement(Excalidraw, { handleKeyboardGlobally: true }));
  return window.h.app.api;
};

const slideIds = (api: ExcalidrawImperativeAPI) =>
  getSlides(api.getSceneElements()).map(({ frame }) => frame.id);

describe("slides", () => {
  it("recognizes explicit live slide frames and keeps scene order for tied orders", () => {
    const first = taggedFrame(0);
    const tied = taggedFrame(0);
    const later = taggedFrame(2);
    const ordinary = API.createElement({ type: "frame" });
    const nonFrame = newElementWith(API.createElement({ type: "magicframe" }), {
      customData: first.customData,
    });
    const invalid = taggedFrame(Infinity);
    const oldVersion = newElementWith(taggedFrame(1), {
      customData: {
        presentation: { version: 2, order: 1, hidden: false, notes: "" },
      },
    });
    const deleted = { ...taggedFrame(1), isDeleted: true };
    expect(
      getSlides([
        later,
        first,
        ordinary,
        invalid,
        tied,
        nonFrame,
        oldVersion,
        deleted,
      ]).map(({ frame }) => frame.id),
    ).toEqual([first.id, tied.id, later.id]);
  });

  it("creates nonoverlapping frames and converts ordinary frames in place", async () => {
    const api = await renderEditor();
    act(() => {
      createSlide(api);
    });
    expect(getSlides(api.getSceneElements())[0].frame).toMatchObject({
      x: 0,
      y: 0,
      width: 1600,
      height: 900,
      name: null,
    });

    const ordinary = newFrameElement({
      x: 1900,
      y: -50,
      width: 200,
      height: 100,
      name: "Existing",
      customData: { unrelated: "value" },
    });
    const tombstone = API.createElement({ isDeleted: true, x: 10000 });
    API.setElements([...api.getSceneElements(), ordinary, tombstone]);
    act(() => {
      convertToSlide(api, ordinary.id);
      createSlide(api);
    });
    const [, converted, created] = getSlides(api.getSceneElements());
    expect(converted).toMatchObject({
      order: 1,
      frame: {
        id: ordinary.id,
        x: 1900,
        y: -50,
        name: "Existing",
        customData: { unrelated: "value" },
      },
    });
    expect(created.frame).toMatchObject({ x: 2200, y: -50 });
    expect(
      api
        .getSceneElementsIncludingDeleted()
        .find(({ id }) => id === tombstone.id)?.isDeleted,
    ).toBe(true);
  });

  it("moves slides by final position without changing scene stacking and persists edits through restore", async () => {
    const api = await renderEditor();
    const first = taggedFrame(10);
    const middle = newElementWith(taggedFrame(20), { name: "Introduction" });
    const last = taggedFrame(30);
    API.setElements([last, first, middle]);
    act(() => {
      moveSlide(api, first.id, 2);
      updateSlide(api, middle.id, {
        hidden: true,
        notes: "Welcome\nBegin",
      });
    });
    expect(slideIds(api)).toEqual([middle.id, last.id, first.id]);
    expect(api.getSceneElements().map(({ id }) => id)).toEqual([
      last.id,
      first.id,
      middle.id,
    ]);
    const json = serializeAsJSON(
      api.getSceneElements(),
      api.getAppState(),
      {},
      "local",
    );
    const [restored] = getSlides(
      restoreElements(JSON.parse(json).elements, null),
    );
    expect(restored).toMatchObject({
      frame: { id: middle.id, name: "Introduction" },
      order: 0,
      hidden: true,
      notes: "Welcome\nBegin",
    });
  });

  it("duplicates slide contents with new group and binding IDs while reusing image files", async () => {
    const api = await renderEditor();
    const first = taggedFrame(4);
    const last = taggedFrame(10);
    const arrowId = "original-arrow";
    const textId = "original-label";
    const shape = API.createElement({
      x: 20,
      y: 30,
      frameId: first.id,
      groupIds: ["group"],
      boundElements: [
        { id: arrowId, type: "arrow" },
        { id: textId, type: "text" },
      ],
    });
    const label = API.createElement({
      type: "text",
      id: textId,
      text: "Label",
      containerId: shape.id,
    });
    const image = API.createElement({
      type: "image",
      x: 250,
      y: 30,
      frameId: first.id,
      groupIds: ["group"],
      fileId: "existing-file",
    });
    const arrow = API.createElement({
      type: "arrow",
      id: arrowId,
      x: 120,
      y: 80,
      frameId: first.id,
      points: [pointFrom(0, 0), pointFrom(130, 0)],
      startBinding: {
        elementId: shape.id,
        fixedPoint: [1, 0.5],
        mode: "orbit",
      },
    });
    API.setElements([shape, label, image, arrow, first, last]);
    let duplicateId: string | null = null;
    act(() => {
      duplicateId = duplicateSlide(api, first.id);
    });
    const slides = getSlides(api.getSceneElements());
    expect(slides.map(({ frame }) => frame.id)).toEqual([
      first.id,
      duplicateId,
      last.id,
    ]);
    const duplicate = slides[1];
    expect(duplicate.frame.x).toBeGreaterThan(first.x + first.width);
    const children = duplicate.elements;
    const copyShape = children.find((element) => element.type === "rectangle")!;
    const copyImage = children.find((element) => element.type === "image")!;
    const copyText = children.find((element) => element.type === "text")!;
    const copyArrow = children.find(isArrowElement)!;
    expect(copyShape.groupIds).toEqual(copyImage.groupIds);
    expect(copyShape.groupIds).not.toEqual(shape.groupIds);
    expect(copyImage.fileId).toBe(image.fileId);
    expect(copyText.containerId).toBe(copyShape.id);
    expect(copyArrow.startBinding?.elementId).toBe(copyShape.id);
    expect(copyShape.boundElements?.map(({ id }) => id)).toEqual([
      copyArrow.id,
      copyText.id,
    ]);
    expect(() =>
      validateFractionalIndices(api.getSceneElementsIncludingDeleted(), {
        shouldThrow: true,
        includeBoundTextValidation: true,
      }),
    ).not.toThrow();
  });

  it("deletes a slide and its contents, clears external bindings and restores them with undo", async () => {
    const api = await renderEditor();
    const slide = taggedFrame(0);
    const shape = API.createElement({
      x: 50,
      y: 50,
      frameId: slide.id,
      boundElements: [
        { id: "external-arrow", type: "arrow" },
        { id: "label", type: "text" },
      ],
    });
    const label = API.createElement({
      type: "text",
      id: "label",
      text: "Label",
      containerId: shape.id,
    });
    const arrow = API.createElement({
      type: "arrow",
      id: "external-arrow",
      x: 150,
      y: 100,
      points: [pointFrom(0, 0), pointFrom(1650, 0)],
      startBinding: {
        elementId: shape.id,
        fixedPoint: [1, 0.5],
        mode: "orbit",
      },
    });
    API.updateScene({
      elements: [shape, label, arrow, slide],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    act(() => {
      deleteSlide(api, slide.id);
    });
    expect(slideIds(api)).toEqual([]);
    expect(api.getSceneElements()).toMatchObject([
      { id: arrow.id, startBinding: null },
    ]);
    expect(
      api
        .getSceneElementsIncludingDeleted()
        .filter(({ isDeleted }) => isDeleted)
        .map(({ id }) => id),
    ).toEqual([shape.id, label.id, slide.id]);
    expect(arrow.startBinding?.elementId).toBe(shape.id);
    expect(API.getUndoStack()).toHaveLength(1);
    Keyboard.undo();
    expect(slideIds(api)).toEqual([slide.id]);
    expect(
      api.getSceneElements().find(({ id }) => id === arrow.id),
    ).toMatchObject({
      startBinding: { elementId: shape.id },
    });
  });

  it("renames and clears slide names while ignoring unchanged, ordinary, locked, and view-only frames", async () => {
    const api = await renderEditor();
    const slide = taggedFrame(0);
    const locked = newElementWith(taggedFrame(1), {
      name: "Locked",
      locked: true,
    });
    const ordinary = newFrameElement({
      x: 0,
      y: 1000,
      width: 200,
      height: 100,
      name: "Ordinary",
    });
    API.updateScene({
      elements: [slide, locked, ordinary],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    const updateScene = vi.spyOn(api, "updateScene");

    act(() => {
      renameSlide(api, slide.id, "Overview");
    });
    expect(getSlides(api.getSceneElements())[0].frame.name).toBe("Overview");
    expect(updateScene).toHaveBeenCalledTimes(1);

    act(() => {
      renameSlide(api, slide.id, "Overview");
      renameSlide(api, ordinary.id, "Renamed ordinary");
      renameSlide(api, locked.id, "Renamed locked");
    });
    expect(updateScene).toHaveBeenCalledTimes(1);
    expect(
      api.getSceneElements().find(({ id }) => id === ordinary.id),
    ).toMatchObject({ name: "Ordinary" });
    expect(getSlides(api.getSceneElements())[1].frame.name).toBe("Locked");

    act(() => {
      renameSlide(api, slide.id, null);
    });
    expect(getSlides(api.getSceneElements())[0].frame.name).toBeNull();
    expect(updateScene).toHaveBeenCalledTimes(2);

    act(() => {
      api.updateScene({
        appState: { viewModeEnabled: true },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    });
    updateScene.mockClear();

    act(() => {
      renameSlide(api, slide.id, "Blocked");
    });
    expect(updateScene).not.toHaveBeenCalled();
    expect(getSlides(api.getSceneElements())[0].frame.name).toBeNull();
  });
});
