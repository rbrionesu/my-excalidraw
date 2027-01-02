// Ported from hachure-fill@0.5.2 (src/hachure.ts): https://github.com/pshihn/hachure-fill/blob/80e47ba/src/hachure.ts
// MIT License, Copyright (c) 2023 Preet Shihn. See LICENSE.

export type Point = [number, number];
export type Line = [Point, Point];
export type Polygon = Point[];

interface EdgeEntry {
  ymin: number;
  ymax: number;
  x: number;
  islope: number;
}

function rotatePoints(points: Point[], center: Point, degrees: number): void {
  if (points && points.length) {
    const [cx, cy] = center;
    const angle = (Math.PI / 180) * degrees;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      p[0] = dx * cos - dy * sin + cx;
      p[1] = dx * sin + dy * cos + cy;
    }
  }
}

function rotateLines(lines: Line[], center: Point, degrees: number): void {
  if (!lines.length) {
    return;
  }
  const [cx, cy] = center;
  const angle = (Math.PI / 180) * degrees;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const p0 = line[0];
    const dx0 = p0[0] - cx;
    const dy0 = p0[1] - cy;
    p0[0] = dx0 * cos - dy0 * sin + cx;
    p0[1] = dx0 * sin + dy0 * cos + cy;
    const p1 = line[1];
    const dx1 = p1[0] - cx;
    const dy1 = p1[1] - cy;
    p1[0] = dx1 * cos - dy1 * sin + cx;
    p1[1] = dx1 * sin + dy1 * cos + cy;
  }
}

function sortActiveEdgesByX(activeEdges: EdgeEntry[]): void {
  const len = activeEdges.length;
  if (len <= 1) {
    return;
  }
  if (len === 2) {
    if (activeEdges[0].x > activeEdges[1].x) {
      const tmp = activeEdges[0];
      activeEdges[0] = activeEdges[1];
      activeEdges[1] = tmp;
    }
    return;
  }
  for (let i = 1; i < len; i++) {
    const current = activeEdges[i];
    const x = current.x;
    let j = i - 1;
    while (j >= 0 && activeEdges[j].x > x) {
      activeEdges[j + 1] = activeEdges[j];
      j--;
    }
    activeEdges[j + 1] = current;
  }
}

function compactActiveEdges(activeEdges: EdgeEntry[], y: number): void {
  let write = 0;
  for (let i = 0; i < activeEdges.length; i++) {
    const edge = activeEdges[i];
    if (edge.ymax > y) {
      activeEdges[write++] = edge;
    }
  }
  activeEdges.length = write;
}

function appendScanlineSegments(
  lines: Line[],
  activeEdges: EdgeEntry[],
  y: number,
): void {
  const len = activeEdges.length;
  if (len <= 1) {
    return;
  }
  sortActiveEdgesByX(activeEdges);
  for (let i = 0; i + 1 < len; i += 2) {
    lines.push([
      [Math.round(activeEdges[i].x), y],
      [Math.round(activeEdges[i + 1].x), y],
    ]);
  }
}

export function hachureLines(
  polygons: Polygon | Polygon[],
  hachureGap: number,
  hachureAngle: number,
  hachureStepOffset = 1,
): Line[] {
  const angle = hachureAngle;
  const gap = Math.max(hachureGap, 0.1);
  const polygonList =
    polygons[0] && polygons[0][0] && typeof polygons[0][0] === "number"
      ? [polygons as Polygon]
      : (polygons as Polygon[]);

  const rotationCenter: Point = [0, 0];
  if (angle) {
    for (let i = 0; i < polygonList.length; i++) {
      rotatePoints(polygonList[i], rotationCenter, angle);
    }
  }
  const lines = straightHachureLines(polygonList, gap, hachureStepOffset);
  if (angle) {
    for (let i = 0; i < polygonList.length; i++) {
      rotatePoints(polygonList[i], rotationCenter, -angle);
    }
    rotateLines(lines, rotationCenter, -angle);
  }
  return lines;
}

function straightHachureLines(
  polygons: Polygon[],
  gap: number,
  hachureStepOffset: number,
): Line[] {
  const lines: Line[] = [];
  gap = Math.max(gap, 0.1);

  const edges: EdgeEntry[] = [];

  for (let p = 0; p < polygons.length; p++) {
    const polygon = polygons[p];
    const len = polygon.length;
    if (len < 2) {
      continue;
    }
    const first = polygon[0];
    const last = polygon[len - 1];
    const closed = first[0] === last[0] && first[1] === last[1];
    const edgeCount = closed ? len - 1 : len;
    if (edgeCount < 2) {
      continue;
    }
    for (let i = 0; i < edgeCount; i++) {
      const p1 = polygon[i];
      const p2 = i + 1 < len ? polygon[i + 1] : first;
      if (p1[1] !== p2[1]) {
        const ymin = p1[1] < p2[1] ? p1[1] : p2[1];
        const ymax = p1[1] < p2[1] ? p2[1] : p1[1];
        edges.push({
          ymin,
          ymax,
          x: ymin === p1[1] ? p1[0] : p2[0],
          islope: (p2[0] - p1[0]) / (p2[1] - p1[1]),
        });
      }
    }
  }

  if (!edges.length) {
    return lines;
  }

  edges.sort((e1, e2) => {
    if (e1.ymin !== e2.ymin) {
      return e1.ymin - e2.ymin;
    }
    if (e1.x !== e2.x) {
      return e1.x - e2.x;
    }
    return e1.ymax - e2.ymax;
  });

  const activeEdges: EdgeEntry[] = [];
  let y = edges[0].ymin;
  let edgeIndex = 0;
  const totalEdges = edges.length;
  let iteration = 0;
  const isUnitStep = hachureStepOffset === 1;

  while (activeEdges.length > 0 || edgeIndex < totalEdges) {
    if (activeEdges.length === 0 && edgeIndex < totalEdges) {
      const nextMin = edges[edgeIndex].ymin;
      if (nextMin > y && isUnitStep) {
        const skip = Math.floor(nextMin - y);
        if (skip > 0) {
          y += skip;
          iteration += skip;
        }
      }
    }
    while (edgeIndex < totalEdges && edges[edgeIndex].ymin <= y) {
      const edge = edges[edgeIndex++];
      if (edge.ymax > y) {
        activeEdges.push(edge);
      }
    }
    compactActiveEdges(activeEdges, y);
    if (!isUnitStep || iteration % gap === 0) {
      appendScanlineSegments(lines, activeEdges, y);
    }
    y += hachureStepOffset;
    for (let i = 0; i < activeEdges.length; i++) {
      activeEdges[i].x += hachureStepOffset * activeEdges[i].islope;
    }
    iteration++;
  }
  return lines;
}
