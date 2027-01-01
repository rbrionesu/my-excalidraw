import { useApp } from "@excalidraw/excalidraw/components/App.context";
import {
  chevronLeftIcon,
  chevronRight,
  CloseIcon,
  fullscreenIcon,
  laserPointerToolIcon,
} from "@excalidraw/excalidraw/components/icons";
import { useI18n } from "@excalidraw/excalidraw/i18n";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { SlidePreview } from "./SlidePreview";
import styles from "./PresentationPlayer.scss?inline";

import type { Slide } from "./slides";

type PlayerProps = {
  api: ExcalidrawImperativeAPI;
  slides: readonly Slide[];
  startId: string;
  presenterWindow: Window | null;
  onClose: () => void;
};

const CONTROLS_TIMEOUT = 2400;

const formatElapsedTime = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .slice(seconds >= 3600 ? 0 : 1)
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

const SlideNavigation = ({
  index,
  total,
  onNavigate,
}: {
  index: number;
  total: number;
  onNavigate: (index: number) => void;
}) => {
  const { t } = useI18n();

  return (
    <>
      <button
        type="button"
        aria-label={t("presentation.previousSlide")}
        title={t("presentation.previousSlide")}
        disabled={index === 0}
        onClick={() => onNavigate(index - 1)}
      >
        {chevronLeftIcon}
      </button>
      <output className="presentation-player__count" aria-live="polite">
        {t("presentation.slideCount", { current: index + 1, total })}
      </output>
      <button
        type="button"
        aria-label={t("presentation.nextSlide")}
        title={t("presentation.nextSlide")}
        disabled={index === total - 1}
        onClick={() => onNavigate(index + 1)}
      >
        {chevronRight}
      </button>
    </>
  );
};

const PresenterTimer = () => {
  const { t } = useI18n();
  const timer = useRef<HTMLTimeElement>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const ownerWindow = timer.current?.ownerDocument.defaultView;
    if (!ownerWindow) {
      return;
    }

    const start = ownerWindow.performance.now();
    const interval = ownerWindow.setInterval(() => {
      setElapsedSeconds(
        Math.floor((ownerWindow.performance.now() - start) / 1000),
      );
    }, 250);

    return () => ownerWindow.clearInterval(interval);
  }, []);

  return (
    <div className="presentation-presenter__timer">
      <span>{t("presentation.elapsedTime")}</span>
      <time ref={timer} dateTime={`PT${elapsedSeconds}S`}>
        {formatElapsedTime(elapsedSeconds)}
      </time>
    </div>
  );
};

const PresenterView = ({
  api,
  slides,
  index,
  onNavigate,
  onClose,
}: {
  api: ExcalidrawImperativeAPI;
  slides: readonly Slide[];
  index: number;
  onNavigate: (index: number) => void;
  onClose: () => void;
}) => {
  const { t } = useI18n();
  const slide = slides[index];
  const next = slides[index + 1];

  return (
    <main className="presentation-presenter">
      <header className="presentation-presenter__header">
        <h1>{t("presentation.presenterView")}</h1>
        <PresenterTimer />
      </header>
      <div className="presentation-presenter__previews">
        <section>
          <h2>{t("presentation.currentSlide")}</h2>
          <div className="presentation-presenter__preview">
            <SlidePreview api={api} slide={slide} quality="thumbnail" />
          </div>
        </section>
        <section>
          <h2>{t("presentation.nextSlide")}</h2>
          <div className="presentation-presenter__preview">
            {next ? (
              <SlidePreview api={api} slide={next} quality="thumbnail" />
            ) : (
              <p>{t("presentation.noNextSlide")}</p>
            )}
          </div>
        </section>
      </div>
      <section
        className="presentation-presenter__notes"
        key={slide.frame.id}
        tabIndex={0}
        aria-label={t("presentation.slideNotes")}
      >
        <h2>{t("presentation.slideNotes")}</h2>
        {slide.notes.trim() ? (
          <p>{slide.notes}</p>
        ) : (
          <p className="presentation-presenter__empty-notes">
            {t("presentation.noSpeakerNotes")}
          </p>
        )}
      </section>
      <footer className="presentation-presenter__footer">
        <div className="presentation-player__buttons">
          <SlideNavigation
            index={index}
            total={slides.length}
            onNavigate={onNavigate}
          />
        </div>
        <button
          className="presentation-presenter__exit"
          type="button"
          onClick={onClose}
        >
          {t("presentation.exitSlideshow")}
        </button>
      </footer>
    </main>
  );
};

export const PresentationPlayer = ({
  api,
  slides,
  startId,
  presenterWindow,
  onClose,
}: PlayerProps) => {
  const { t, langCode } = useI18n();
  const { ownerDocument, ownerWindow } = useApp();
  const root = useRef<HTMLDivElement>(null);
  const laserDot = useRef<HTMLDivElement>(null);
  const controlsTimeout = useRef<number>(undefined);
  const [presenterDocument, setPresenterDocument] = useState<Document>();
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      slides.findIndex((slide) => slide.frame.id === startId),
    ),
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [laser, setLaser] = useState(false);
  const [showControls, setShowControls] = useState(true);

  const currentIndex = Math.min(index, slides.length - 1);
  const slide = slides[currentIndex];
  const revealControls = useCallback(() => {
    setShowControls(true);
    ownerWindow.clearTimeout(controlsTimeout.current);
    controlsTimeout.current = ownerWindow.setTimeout(
      () => setShowControls(false),
      CONTROLS_TIMEOUT,
    );
  }, [ownerWindow]);

  useEffect(() => {
    const popupDocument = presenterWindow?.document;
    if (!presenterWindow || presenterWindow.closed || !popupDocument) {
      return;
    }

    const onPageHide = () => setPresenterDocument(undefined);
    presenterWindow.addEventListener("pagehide", onPageHide);
    setPresenterDocument(popupDocument);

    return () => {
      presenterWindow.removeEventListener("pagehide", onPageHide);
    };
  }, [presenterWindow]);

  useEffect(() => {
    if (!presenterDocument) {
      return;
    }

    presenterDocument.title = t("presentation.presenterView");
    presenterDocument.documentElement.lang = langCode;
    presenterDocument.documentElement.dir = ownerDocument.documentElement.dir;
    const viewport = presenterDocument.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    presenterDocument.head.append(viewport);

    return () => viewport.remove();
  }, [presenterDocument, ownerDocument, langCode, t]);

  useLayoutEffect(() => {
    const player = root.current;
    if (!player) {
      return;
    }

    const focused = ownerDocument.activeElement;
    const bodyOverflow = ownerDocument.body.style.overflow;
    const background = Array.from(ownerDocument.body.children).filter(
      (element): element is HTMLElement =>
        element instanceof ownerWindow.HTMLElement &&
        element !== player &&
        !element.hasAttribute("inert"),
    );
    for (const element of background) {
      element.setAttribute("inert", "");
    }
    ownerDocument.body.style.overflow = "hidden";
    player.focus({ preventScroll: true });
    revealControls();

    const onFullscreenChange = () => {
      setFullscreen(ownerDocument.fullscreenElement === player);
      revealControls();
    };
    const onPageHide = () => presenterWindow?.close();
    ownerDocument.addEventListener("fullscreenchange", onFullscreenChange);
    ownerWindow.addEventListener("pagehide", onPageHide);
    return () => {
      ownerWindow.removeEventListener("pagehide", onPageHide);
      ownerDocument.removeEventListener("fullscreenchange", onFullscreenChange);
      ownerDocument.body.style.overflow = bodyOverflow;
      for (const element of background) {
        element.removeAttribute("inert");
      }
      if (ownerDocument.fullscreenElement === player) {
        void ownerDocument.exitFullscreen?.().catch(() => {});
      }
      if (focused instanceof ownerWindow.HTMLElement && focused.isConnected) {
        focused.focus({ preventScroll: true });
      }
      ownerWindow.clearTimeout(controlsTimeout.current);
    };
  }, [ownerDocument, ownerWindow, presenterWindow, revealControls]);

  useEffect(() => {
    if (!slide) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent, isAudience: boolean) => {
      if (isAudience) {
        event.stopImmediatePropagation();
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) {
        return;
      }
      if (
        !isAudience &&
        (event.target as Element | null)?.closest?.(
          ".presentation-presenter__notes",
        ) &&
        [" ", "PageUp", "PageDown", "Home", "End"].includes(event.key)
      ) {
        return;
      }

      const consume = () => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };

      const navigate = (target: number) => {
        consume();
        setIndex(Math.min(slides.length - 1, Math.max(0, target)));
        if (isAudience) {
          revealControls();
        }
      };

      switch (event.key) {
        case "ArrowLeft":
        case "PageUp":
          navigate(currentIndex - 1);
          break;
        case "ArrowRight":
        case "PageDown":
          navigate(currentIndex + 1);
          break;
        case " ":
          if (!(event.target as Element | null)?.matches?.("button")) {
            navigate(currentIndex + (event.shiftKey ? -1 : 1));
          }
          break;
        case "Home":
          navigate(0);
          break;
        case "End":
          navigate(slides.length - 1);
          break;
        case "Escape":
          consume();
          if (isAudience && fullscreen) {
            void ownerDocument.exitFullscreen?.().catch(() => {});
          } else {
            onClose();
          }
          break;
        case "l":
        case "L":
          if (isAudience && !event.repeat) {
            consume();
            setLaser((enabled) => !enabled);
          }
          break;
        case "Tab":
          if (isAudience && root.current) {
            const buttons =
              root.current.querySelectorAll<HTMLButtonElement>(
                "button:enabled",
              );
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            const edge = event.shiftKey ? first : last;
            if (
              event.target === edge ||
              event.target === root.current ||
              !root.current.contains(event.target as Node | null)
            ) {
              consume();
              (event.shiftKey ? last : first)?.focus();
            }
          }
          break;
      }
    };

    const onAudienceKeyDown = (event: KeyboardEvent) => onKeyDown(event, true);
    const onPresenterKeyDown = (event: KeyboardEvent) =>
      onKeyDown(event, false);
    const blockEditorEvent = (event: Event) => {
      event.stopImmediatePropagation();
      if (event.type !== "keyup") {
        event.preventDefault();
      }
    };
    const editorEvents = ["keyup", "copy", "cut", "paste"];
    const popupWindow = presenterDocument?.defaultView;
    ownerWindow.addEventListener("keydown", onAudienceKeyDown, true);
    for (const type of editorEvents) {
      ownerWindow.addEventListener(type, blockEditorEvent, true);
    }
    popupWindow?.addEventListener("keydown", onPresenterKeyDown, true);
    return () => {
      ownerWindow.removeEventListener("keydown", onAudienceKeyDown, true);
      for (const type of editorEvents) {
        ownerWindow.removeEventListener(type, blockEditorEvent, true);
      }
      popupWindow?.removeEventListener("keydown", onPresenterKeyDown, true);
    };
  }, [
    currentIndex,
    fullscreen,
    onClose,
    ownerDocument,
    ownerWindow,
    presenterDocument,
    revealControls,
    slide,
    slides.length,
  ]);

  const toggleFullscreen = async () => {
    try {
      if (fullscreen) {
        await ownerDocument.exitFullscreen?.();
      } else {
        await root.current?.requestFullscreen?.();
      }
    } catch {
      setFullscreen(false);
    }
  };

  if (!slide) {
    return null;
  }

  return (
    <>
      {createPortal(
        <div
          className="presentation-player"
          role="dialog"
          aria-modal="true"
          aria-label={t("presentation.slideshow")}
          ref={root}
          tabIndex={-1}
          onPointerDown={revealControls}
          onPointerMove={revealControls}
        >
          <style>{styles}</style>
          <div
            className="presentation-player__stage"
            role="group"
            aria-label={slide.frame.name || t("presentation.untitledSlide")}
            data-laser={laser}
            onPointerMove={(event) => {
              if (laserDot.current) {
                const bounds = event.currentTarget.getBoundingClientRect();
                laserDot.current.style.translate = `${
                  event.clientX - bounds.left
                }px ${event.clientY - bounds.top}px`;
                laserDot.current.hidden = false;
              }
            }}
            onPointerLeave={() => {
              if (laserDot.current) {
                laserDot.current.hidden = true;
              }
            }}
          >
            <SlidePreview api={api} slide={slide} quality="full" />
            {laser && (
              <div
                aria-hidden="true"
                className="presentation-player__laser"
                ref={laserDot}
                hidden
              />
            )}
          </div>
          <div
            className="presentation-player__controls"
            data-visible={showControls}
          >
            <div className="presentation-player__buttons">
              <SlideNavigation
                index={currentIndex}
                total={slides.length}
                onNavigate={setIndex}
              />
              <span
                className="presentation-player__separator"
                aria-hidden="true"
              />
              <button
                type="button"
                aria-label={t("presentation.laserPointer")}
                title={t("presentation.laserPointer")}
                aria-pressed={laser}
                onClick={() => setLaser(!laser)}
              >
                {laserPointerToolIcon}
              </button>
              {ownerDocument.fullscreenEnabled && (
                <button
                  type="button"
                  aria-label={t(
                    fullscreen
                      ? "presentation.exitFullscreen"
                      : "presentation.enterFullscreen",
                  )}
                  title={t(
                    fullscreen
                      ? "presentation.exitFullscreen"
                      : "presentation.enterFullscreen",
                  )}
                  onClick={toggleFullscreen}
                >
                  {fullscreenIcon}
                </button>
              )}
              <button
                type="button"
                aria-label={t("presentation.exitSlideshow")}
                title={t("presentation.exitSlideshow")}
                onClick={onClose}
              >
                {CloseIcon}
              </button>
            </div>
          </div>
        </div>,
        ownerDocument.body,
      )}
      {presenterDocument?.body &&
        createPortal(
          <>
            <style>{styles}</style>
            <PresenterView
              api={api}
              slides={slides}
              index={currentIndex}
              onNavigate={setIndex}
              onClose={onClose}
            />
          </>,
          presenterDocument.body,
        )}
    </>
  );
};
