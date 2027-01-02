import {
  BOUND_TEXT_PADDING,
  DEFAULT_FONT_SIZE,
  DEFAULT_FONT_FAMILY,
  TEXT_RENDERING,
  getFontString,
  isTestEnv,
  normalizeEOL,
} from "@excalidraw/common";

import { getRenderEnvironment } from "./renderEnvironment";

import type { RenderEnvironment } from "./renderEnvironment";

import type { FontString, ExcalidrawTextElement } from "./types";

export const measureText = (
  text: string,
  font: FontString,
  lineHeight: ExcalidrawTextElement["lineHeight"],
  env?: RenderEnvironment,
) => {
  const _text = text
    .split("\n")
    // replace empty lines with single space because leading/trailing empty
    // lines would be stripped from computation
    .map((x) => x || " ")
    .join("\n");
  const fontSize = parseFloat(font);
  const height = getTextHeight(_text, fontSize, lineHeight);
  const width = getTextWidth(_text, font, env);
  return { width, height };
};

const DUMMY_TEXT = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".toLocaleUpperCase();

// FIXME rename to getApproxMinContainerWidth
export const getApproxMinLineWidth = (
  font: FontString,
  lineHeight: ExcalidrawTextElement["lineHeight"],
  env?: RenderEnvironment,
) => {
  const maxCharWidth = getMaxCharWidth(font, env);
  if (maxCharWidth === 0) {
    return (
      measureText(DUMMY_TEXT.split("").join("\n"), font, lineHeight, env)
        .width +
      BOUND_TEXT_PADDING * 2
    );
  }
  return maxCharWidth + BOUND_TEXT_PADDING * 2;
};

export const getMinTextElementWidth = (
  font: FontString,
  lineHeight: ExcalidrawTextElement["lineHeight"],
  env?: RenderEnvironment,
) => {
  return measureText("", font, lineHeight, env).width + BOUND_TEXT_PADDING * 2;
};

export const isMeasureTextSupported = () => {
  const width = getTextWidth(
    DUMMY_TEXT,
    getFontString({
      fontSize: DEFAULT_FONT_SIZE,
      fontFamily: DEFAULT_FONT_FAMILY,
    }),
  );
  return width > 0;
};

export const normalizeText = (text: string) => {
  return (
    normalizeEOL(text)
      // replace tabs with spaces so they render and measure correctly
      .replace(/\t/g, "        ")
  );
};

const splitIntoLines = (text: string) => {
  return normalizeText(text).split("\n");
};

/**
 * To get unitless line-height (if unknown) we can calculate it by dividing
 * height-per-line by fontSize.
 */
export const detectLineHeight = (textElement: ExcalidrawTextElement) => {
  const lineCount = splitIntoLines(textElement.text).length;
  return (textElement.height /
    lineCount /
    textElement.fontSize) as ExcalidrawTextElement["lineHeight"];
};

/**
 * We calculate the line height from the font size and the unitless line height,
 * aligning with the W3C spec.
 */
export const getLineHeightInPx = (
  fontSize: ExcalidrawTextElement["fontSize"],
  lineHeight: ExcalidrawTextElement["lineHeight"],
) => {
  return fontSize * lineHeight;
};

// FIXME rename to getApproxMinContainerHeight
export const getApproxMinLineHeight = (
  fontSize: ExcalidrawTextElement["fontSize"],
  lineHeight: ExcalidrawTextElement["lineHeight"],
) => {
  return getLineHeightInPx(fontSize, lineHeight) + BOUND_TEXT_PADDING * 2;
};

let customTextMetricsProvider: TextMetricsProvider | undefined;
/**
 * The lazily-built canvas-backed default provider per environment -- each
 * environment (e.g. each editor's owner window) measures on a canvas of its
 * own. A custom provider (the environment's `textMetrics`, or the global one
 * set with `setCustomTextMetricsProvider`) replaces it.
 */
const defaultTextMetricsProviders = new WeakMap<
  RenderEnvironment,
  TextMetricsProvider
>();

/**
 * Set a custom text metrics provider, for all text measured in an environment
 * without its own (`RenderEnvironment["textMetrics"]`) -- e.g. elements
 * created outside the editor, on a server. Pass `undefined` to go back to
 * measuring on a canvas.
 *
 * Useful for overriding the width calculation algorithm where canvas API is not available / desired.
 */
export const setCustomTextMetricsProvider = (
  provider: TextMetricsProvider | undefined,
) => {
  customTextMetricsProvider = provider;
};

export interface TextMetricsProvider {
  getLineWidth(text: string, fontString: FontString): number;
}

class CanvasTextMetricsProvider implements TextMetricsProvider {
  private canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D | null = null;
  private lastFont: string | null = null;

  constructor(env: RenderEnvironment) {
    this.canvas = getRenderEnvironment(env).createCanvas();
  }

  public getLineWidth(text: string, fontString: FontString): number {
    if (!this.context) {
      this.context = this.canvas.getContext("2d")!;
      this.context.textRendering = TEXT_RENDERING;
    }
    if (this.lastFont !== fontString) {
      this.context.font = fontString;
      this.lastFont = fontString;
    }
    const metrics = this.context.measureText(text);
    const advanceWidth = metrics.width;

    if (isTestEnv()) {
      return advanceWidth * 10;
    }

    return advanceWidth;
  }
}

const getDefaultTextMetricsProvider = (
  env: RenderEnvironment | undefined,
): TextMetricsProvider => {
  const resolvedEnv = getRenderEnvironment(env);
  let provider = defaultTextMetricsProviders.get(resolvedEnv);
  if (!provider) {
    provider = new CanvasTextMetricsProvider(resolvedEnv);
    defaultTextMetricsProviders.set(resolvedEnv, provider);
  }
  return provider;
};

export const getLineWidth = (
  text: string,
  font: FontString,
  env?: RenderEnvironment,
) => {
  const resolvedEnv = getRenderEnvironment(env);
  const provider =
    resolvedEnv.textMetrics ??
    customTextMetricsProvider ??
    getDefaultTextMetricsProvider(resolvedEnv);
  return provider.getLineWidth(text, font);
};

export const getTextWidth = (
  text: string,
  font: FontString,
  env?: RenderEnvironment,
) => {
  const lines = splitIntoLines(text);
  let width = 0;
  lines.forEach((line) => {
    width = Math.max(width, getLineWidth(line, font, env));
  });

  return width;
};

export const getTextHeight = (
  text: string,
  fontSize: number,
  lineHeight: ExcalidrawTextElement["lineHeight"],
) => {
  const lineCount = splitIntoLines(text).length;
  return getLineHeightInPx(fontSize, lineHeight) * lineCount;
};

export const charWidth = (() => {
  let cachedEnv: WeakRef<RenderEnvironment> | undefined;
  let cachedCharWidth: { [key: FontString]: Array<number> } = {};
  let cachedExtremes: { [key: FontString]: { min: number; max: number } } = {};

  const isCachedEnv = (resolvedEnv: RenderEnvironment) =>
    cachedEnv?.deref() === resolvedEnv;

  const selectEnv = (env: RenderEnvironment | undefined) => {
    const resolvedEnv = getRenderEnvironment(env);
    if (!isCachedEnv(resolvedEnv)) {
      cachedEnv = new WeakRef(resolvedEnv);
      cachedCharWidth = {};
      cachedExtremes = {};
    }
  };

  const calculate = (
    char: string,
    font: FontString,
    env?: RenderEnvironment,
  ) => {
    selectEnv(env);
    const unicode = char.charCodeAt(0);
    let widths = cachedCharWidth[font];
    if (!widths) {
      widths = [];
      cachedCharWidth[font] = widths;
    }
    let width = widths[unicode];
    if (width === undefined) {
      width = getLineWidth(char, font, env);
      widths[unicode] = width;
      const ext = cachedExtremes[font];
      if (!ext) {
        cachedExtremes[font] = { min: width, max: width };
      } else {
        if (width < ext.min) {
          ext.min = width;
        }
        if (width > ext.max) {
          ext.max = width;
        }
      }
    }
    return width;
  };

  const getCache = (font: FontString, env?: RenderEnvironment) =>
    isCachedEnv(getRenderEnvironment(env)) ? cachedCharWidth[font] : undefined;

  const getExtremes = (font: FontString, env?: RenderEnvironment) =>
    isCachedEnv(getRenderEnvironment(env)) ? cachedExtremes[font] : undefined;

  const clearCache = (font: FontString) => {
    delete cachedCharWidth[font];
    delete cachedExtremes[font];
  };

  return {
    calculate,
    getCache,
    getExtremes,
    clearCache,
  };
})();

export const getMinCharWidth = (font: FontString, env?: RenderEnvironment) => {
  const extremes = charWidth.getExtremes(font, env);
  return extremes ? extremes.min : 0;
};

export const getMaxCharWidth = (font: FontString, env?: RenderEnvironment) => {
  const extremes = charWidth.getExtremes(font, env);
  return extremes ? extremes.max : 0;
};
