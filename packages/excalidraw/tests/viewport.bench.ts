import { Scene } from "@excalidraw/element";
import { bench } from "vitest";

import { getDefaultAppState } from "../appState";
import { Renderer } from "../scene/Renderer";

import { API } from "./helpers/api";

const elements = Array.from({ length: 10000 }, (_, index) =>
  API.createElement({
    id: `rect-${index}`,
    type: "rectangle",
    x: (index % 100) * 100,
    y: Math.floor(index / 100) * 100,
    width: 60,
    height: 60,
  }),
);
const renderer = new Renderer(new Scene(elements, { skipValidation: true }));
const viewport = {
  ...getDefaultAppState(),
  width: 1440,
  height: 900,
  offsetLeft: 0,
  offsetTop: 0,
  selectedElements: [],
};

bench(
  "Cull 10,000 rectangles during a 60-step diagonal pan",
  () => {
    for (let step = 0; step < 60; step++) {
      renderer.getRenderableElements({
        ...viewport,
        scrollX: -step * 100,
        scrollY: -step * 100,
      });
    }
  },
  { iterations: 30, time: 0, warmupIterations: 5, warmupTime: 0 },
);
