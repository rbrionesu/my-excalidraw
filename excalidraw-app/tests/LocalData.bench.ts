import { newElement, newElementWith } from "@excalidraw/element";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import { bench } from "vitest";

import { LocalData } from "../data/LocalData";

const elements = Array.from({ length: 2000 }, (_, i) =>
  newElement({
    type: "rectangle",
    x: (i % 50) * 100,
    y: Math.floor(i / 50) * 100,
    width: 60,
    height: 60,
  }),
);
const appState = {
  ...getDefaultAppState(),
  width: 1440,
  height: 900,
  offsetLeft: 0,
  offsetTop: 0,
};
const save = () => {
  LocalData.save(elements, appState, {}, () => {});
  LocalData.flushSave();
};
const options = {
  iterations: 100,
  time: 0,
  warmupIterations: 10,
  warmupTime: 0,
};

bench(
  "Autosave a pan across 2,000 rectangles",
  () => {
    appState.scrollX += 10;
    save();
  },
  options,
);

bench(
  "Autosave one edited rectangle among 2,000",
  () => {
    elements[0] = newElementWith(elements[0], { x: elements[0].x + 1 });
    save();
  },
  options,
);
