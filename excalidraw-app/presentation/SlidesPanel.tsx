import { flushSync } from "react-dom";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { KEYS } from "@excalidraw/common";
import { Sidebar, useI18n } from "@excalidraw/excalidraw";
import { useApp } from "@excalidraw/excalidraw/components/App.context";
import { Dialog } from "@excalidraw/excalidraw/components/Dialog";
import DialogActionButton from "@excalidraw/excalidraw/components/DialogActionButton";
import {
  DeviceDesktopIcon,
  DotsIcon,
  DuplicateIcon,
  PlusIcon,
  TrashIcon,
  collapseDownIcon,
  collapseUpIcon,
  downloadIcon,
  eyeClosedIcon,
  eyeIcon,
  frameToolIcon,
  playerPlayIcon,
} from "@excalidraw/excalidraw/components/icons";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { saveWithoutNotes } from "./saveWithoutNotes";
import { SlidePreview } from "./SlidePreview";
import {
  convertToSlide,
  createSlide,
  deleteSlide,
  duplicateSlide,
  focusSlide,
  getSlides,
  moveSlide,
  renameSlide,
  SLIDE_SIZE,
  updateSlide,
} from "./slides";

import "./SlidesPanel.scss";

import type { ReactNode } from "react";

import type { Slide } from "./slides";

type SlidesPanelProps = {
  api: ExcalidrawImperativeAPI;
  onPresent: (slideId: string, presenter: boolean) => void;
};

export const SlidesPanel = (props: SlidesPanelProps) => (
  <Sidebar name="presentation" className="slides-panel" docked>
    <SlidesPanelContent {...props} />
  </Sidebar>
);

const readScene = (api: ExcalidrawImperativeAPI) => {
  const { selectedElementIds, theme, viewBackgroundColor, viewModeEnabled } =
    api.getAppState();
  return {
    elements: api.getSceneElements(),
    files: api.getFiles(),
    selectedIds: selectedElementIds,
    theme,
    viewBackgroundColor,
    viewModeEnabled,
  };
};

const usePanelScene = (api: ExcalidrawImperativeAPI) => {
  const [scene, setScene] = useState(() => readScene(api));

  useEffect(() => {
    const sync = () => {
      const next = readScene(api);
      setScene((previous) =>
        previous.elements === next.elements &&
        previous.files === next.files &&
        previous.selectedIds === next.selectedIds &&
        previous.theme === next.theme &&
        previous.viewBackgroundColor === next.viewBackgroundColor &&
        previous.viewModeEnabled === next.viewModeEnabled
          ? previous
          : next,
      );
    };
    const unsubscribe = api.onChange(sync);
    const unsubscribeIncrements = api.onIncrement((event) => {
      if (Object.keys(event.change.elements).length > 0) {
        setScene(readScene(api));
      }
    });
    sync();
    return () => {
      unsubscribe();
      unsubscribeIncrements();
    };
  }, [api]);

  return scene;
};

const PanelButton = ({
  label,
  detail,
  icon,
  text,
  className,
  disabled,
  onClick,
}: {
  label: string;
  detail?: string;
  icon: ReactNode;
  text?: boolean;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className={[
      "slides-panel__button",
      !text && "slides-panel__button--icon",
      className,
    ]
      .filter(Boolean)
      .join(" ")}
    title={label}
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
  >
    {icon}
    {text && <span>{label}</span>}
    {detail && <small dir="ltr">{detail}</small>}
  </button>
);

const SlideTitle = ({
  name,
  untitledLabel,
  renameLabel,
  renameDescriptionId,
  onRename,
}: {
  name: string | null;
  untitledLabel: string;
  renameLabel: string;
  renameDescriptionId: string;
  onRename: (name: string | null) => void;
}) => {
  const [initialName, setInitialName] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const settled = useRef(false);

  useLayoutEffect(() => {
    if (initialName !== null) {
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      button.current?.focus({ preventScroll: true });
    }
  }, [initialName]);

  const commit = (value: string) => {
    if (settled.current) {
      return;
    }
    settled.current = true;
    const nextName = value.trim();
    if (initialName !== null && nextName !== initialName.trim()) {
      onRename(nextName || null);
    }
    setInitialName(null);
  };

  return initialName === null ? (
    <button
      ref={button}
      type="button"
      className="slides-panel__row-name"
      dir="auto"
      title={renameLabel}
      aria-describedby={renameDescriptionId}
      onClick={() => {
        settled.current = false;
        setInitialName(name ?? "");
      }}
      onKeyDown={(event) => {
        if (event.key === KEYS.ENTER || event.key === KEYS.SPACE) {
          event.stopPropagation();
        }
      }}
    >
      {name || untitledLabel}
    </button>
  ) : (
    <input
      ref={input}
      className="slides-panel__row-name"
      aria-label={renameLabel}
      defaultValue={initialName}
      placeholder={untitledLabel}
      dir="auto"
      enterKeyHint="done"
      onBlur={(event) => commit(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key !== KEYS.ENTER && event.key !== KEYS.ESCAPE) {
          return;
        }
        event.stopPropagation();
        if (event.nativeEvent.isComposing) {
          return;
        }
        event.preventDefault();
        restoreFocus.current = true;
        if (event.key === KEYS.ENTER) {
          commit(event.currentTarget.value);
        } else {
          settled.current = true;
          setInitialName(null);
        }
      }}
    />
  );
};

const SlideNotes = ({
  api,
  slide,
  registerCommit,
}: {
  api: ExcalidrawImperativeAPI;
  slide: Slide;
  registerCommit: (commit: (() => void) | null) => void;
}) => {
  const { t } = useI18n();
  const { ownerWindow } = useApp();
  const [draft, setDraft] = useState<string>();
  const draftRef = useRef(draft);
  const slideId = slide.frame.id;

  const save = useCallback(() => {
    const notes = draftRef.current;
    draftRef.current = undefined;
    if (!api.isDestroyed && notes !== undefined) {
      updateSlide(api, slideId, { notes });
    }
  }, [api, slideId]);

  const commit = useCallback(() => {
    save();
    setDraft(undefined);
  }, [save]);

  useLayoutEffect(() => {
    registerCommit(commit);
    return () => {
      registerCommit(null);
      save();
    };
  }, [commit, registerCommit, save]);

  useEffect(() => {
    const commitPending = () => {
      if (draftRef.current !== undefined) {
        flushSync(commit);
      }
    };
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        commitPending();
      }
    };
    const handleWindowBlur = (event: FocusEvent) => {
      if (event.target === ownerWindow) {
        commitPending();
      }
    };
    ownerWindow.addEventListener("keydown", handleSaveShortcut, true);
    ownerWindow.addEventListener("beforeunload", commitPending, true);
    ownerWindow.addEventListener("blur", handleWindowBlur, true);
    return () => {
      ownerWindow.removeEventListener("keydown", handleSaveShortcut, true);
      ownerWindow.removeEventListener("beforeunload", commitPending, true);
      ownerWindow.removeEventListener("blur", handleWindowBlur, true);
    };
  }, [commit, ownerWindow]);

  return (
    <label className="slides-panel__notes">
      <span>{t("presentation.slideNotes")}</span>
      <textarea
        rows={3}
        value={draft ?? slide.notes}
        placeholder={t("presentation.notesPlaceholder")}
        onBlur={commit}
        onChange={(event) => {
          const notes = event.currentTarget.value;
          draftRef.current = notes;
          setDraft(notes);
        }}
      />
    </label>
  );
};

const SlidesPanelContent = ({ api, onPresent }: SlidesPanelProps) => {
  const { t } = useI18n();
  const renameDescriptionId = useId();
  const renameLabel = t("presentation.renameSlide");
  const untitledLabel = t("presentation.untitledSlide");
  const scene = usePanelScene(api);
  const { selectedIds, viewModeEnabled } = scene;
  const slides = useMemo(() => getSlides(scene.elements), [scene.elements]);
  const slideElements = api.getSceneElementsMapIncludingDeleted();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const activeRow = useRef<HTMLLIElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  const commitRef = useRef<(() => void) | null>(null);
  const registerCommit = useCallback((commit: (() => void) | null) => {
    commitRef.current = commit;
  }, []);

  const sceneSlide = slides.find((slide) => selectedIds[slide.frame.id]);
  const sceneSlideId = sceneSlide?.frame.id;
  useEffect(() => {
    if (sceneSlideId) {
      setActiveId(sceneSlideId);
    }
  }, [sceneSlideId]);
  const active =
    sceneSlide ??
    slides.find((slide) => slide.frame.id === activeId) ??
    slides[0];
  const activeIndex = active ? slides.indexOf(active) : -1;
  const activeFrameId = active?.frame.id;
  const hasNotes = slides.some((slide) => slide.notes);
  useLayoutEffect(() => {
    activeRow.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeFrameId, activeIndex, active?.hidden, hasNotes]);
  const presentSlide =
    active && !active.hidden ? active : slides.find((slide) => !slide.hidden);
  const selected = Object.keys(selectedIds)
    .filter((id) => selectedIds[id])
    .map((id) => slideElements.get(id));
  const selectedFrame = selected.find((element) => element?.type === "frame");
  const convertible =
    selectedFrame &&
    !selectedFrame.isDeleted &&
    selected.every(
      (element) =>
        element === selectedFrame || element?.frameId === selectedFrame.id,
    ) &&
    !slides.some(({ frame }) => frame.id === selectedFrame.id)
      ? selectedFrame.id
      : null;

  const selectSlide = (id: string) => {
    commitRef.current?.();
    setActiveId(id);
    focusSlide(api, id);
  };

  const addSlide = () => {
    commitRef.current?.();
    selectSlide(createSlide(api));
  };

  const addSelectedFrame = () => {
    if (convertible) {
      commitRef.current?.();
      convertToSlide(api, convertible);
      selectSlide(convertible);
    }
  };

  const present = (presenter: boolean) => {
    if (presentSlide) {
      commitRef.current?.();
      onPresent(presentSlide.frame.id, presenter);
    }
  };

  const clearDrag = () => {
    setDragged(null);
    setDropTarget(null);
  };

  return (
    <>
      <Sidebar.Header>
        <h2 className="slides-panel__title" ref={title} tabIndex={-1}>
          {t("presentation.slides")}
        </h2>
      </Sidebar.Header>
      <div className="slides-panel__body">
        <div className="slides-panel__create">
          <PanelButton
            text
            label={t("presentation.addSlide")}
            detail={SLIDE_SIZE}
            icon={PlusIcon}
            onClick={addSlide}
          />
          {convertible && (
            <PanelButton
              text
              label={t("presentation.convertFrame")}
              icon={frameToolIcon}
              onClick={addSelectedFrame}
            />
          )}
        </div>
        {slides.length > 0 && (
          <>
            <h3 className="slides-panel__order">
              {t("presentation.slideOrder")}
            </h3>
            <span id={renameDescriptionId} hidden>
              {renameLabel}
            </span>
          </>
        )}
        {slides.length ? (
          <ol
            className="slides-panel__list"
            aria-label={t("presentation.slideOrder")}
          >
            {slides.map((slide, index) => {
              const { frame, hidden } = slide;
              const isActive = active?.frame.id === frame.id;
              const slideName = frame.name || untitledLabel;
              const selectionLabel = `${index + 1} ${slideName}${
                hidden ? ` ${t("presentation.hidden")}` : ""
              }`;
              return (
                <li
                  key={frame.id}
                  ref={isActive ? activeRow : undefined}
                  className={[
                    "slides-panel__row",
                    isActive && "slides-panel__row--active",
                    hidden && "slides-panel__row--hidden",
                    dropTarget === frame.id && "slides-panel__row--target",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onDragOver={(event) => {
                    if (dragged && dragged !== frame.id) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      setDropTarget(frame.id);
                    }
                  }}
                  onDrop={(event) => {
                    if (dragged) {
                      event.preventDefault();
                      if (dragged !== frame.id) {
                        moveSlide(api, dragged, index);
                      }
                      clearDrag();
                    }
                  }}
                >
                  <button
                    type="button"
                    className="slides-panel__row-select"
                    aria-label={selectionLabel}
                    aria-current={isActive || undefined}
                    onClick={() => selectSlide(frame.id)}
                  >
                    <span className="slides-panel__number">{index + 1}</span>
                    <span
                      className="slides-panel__thumbnail"
                      aria-hidden="true"
                    >
                      <SlidePreview
                        api={api}
                        slide={slide}
                        quality="thumbnail"
                      />
                    </span>
                  </button>
                  {frame.locked || viewModeEnabled ? (
                    <span className="slides-panel__row-name" dir="auto">
                      {slideName}
                    </span>
                  ) : (
                    <SlideTitle
                      name={frame.name}
                      untitledLabel={untitledLabel}
                      renameLabel={renameLabel}
                      renameDescriptionId={renameDescriptionId}
                      onRename={(name) => renameSlide(api, frame.id, name)}
                    />
                  )}
                  {hidden && (
                    <span className="slides-panel__hidden" aria-hidden="true">
                      {eyeClosedIcon}
                    </span>
                  )}
                  <span
                    className="slides-panel__drag"
                    title={t("presentation.reorderSlide")}
                    aria-hidden="true"
                    draggable
                    onDragStart={(event) => {
                      commitRef.current?.();
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", frame.id);
                      setDragged(frame.id);
                    }}
                    onDragEnd={clearDrag}
                  >
                    {DotsIcon}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          !convertible && (
            <p className="slides-panel__empty">
              {t("presentation.emptySlides")}
            </p>
          )
        )}
        {active && (
          <div className="slides-panel__inspector">
            <div className="slides-panel__actions">
              <PanelButton
                label={t("presentation.moveSlideUp")}
                icon={collapseUpIcon}
                disabled={activeIndex === 0}
                onClick={() => {
                  commitRef.current?.();
                  moveSlide(api, active.frame.id, activeIndex - 1);
                }}
              />
              <PanelButton
                label={t("presentation.moveSlideDown")}
                icon={collapseDownIcon}
                disabled={activeIndex === slides.length - 1}
                onClick={() => {
                  commitRef.current?.();
                  moveSlide(api, active.frame.id, activeIndex + 1);
                }}
              />
              <PanelButton
                label={t(
                  active.hidden
                    ? "presentation.showSlide"
                    : "presentation.hideSlide",
                )}
                icon={active.hidden ? eyeClosedIcon : eyeIcon}
                onClick={() => {
                  commitRef.current?.();
                  updateSlide(api, active.frame.id, { hidden: !active.hidden });
                }}
              />
              <PanelButton
                label={t("presentation.duplicateSlide")}
                icon={DuplicateIcon}
                onClick={() => {
                  commitRef.current?.();
                  const id = duplicateSlide(api, active.frame.id);
                  if (id) {
                    selectSlide(id);
                  }
                }}
              />
              <PanelButton
                label={t("presentation.deleteSlide")}
                icon={TrashIcon}
                className="slides-panel__button--danger"
                onClick={() => {
                  commitRef.current?.();
                  setDeleting(active.frame.id);
                }}
              />
            </div>
            <SlideNotes
              key={active.frame.id}
              api={api}
              slide={active}
              registerCommit={registerCommit}
            />
            {hasNotes && (
              <PanelButton
                text
                label={t("presentation.saveWithoutNotes")}
                icon={downloadIcon}
                onClick={() => {
                  commitRef.current?.();
                  saveWithoutNotes(api);
                }}
              />
            )}
          </div>
        )}
      </div>
      {active && (
        <footer className="slides-panel__footer">
          {active.hidden && (
            <span className="slides-panel__start">
              {presentSlide
                ? t("presentation.startsAt", {
                    number: slides.indexOf(presentSlide) + 1,
                  })
                : t("presentation.allHidden")}
            </span>
          )}
          <PanelButton
            text
            label={t("presentation.present")}
            icon={playerPlayIcon}
            className="slides-panel__button--primary"
            disabled={!presentSlide}
            onClick={() => present(false)}
          />
          <PanelButton
            text
            label={t("presentation.presenterView")}
            icon={DeviceDesktopIcon}
            disabled={!presentSlide}
            onClick={() => present(true)}
          />
        </footer>
      )}
      {deleting && (
        <Dialog
          title={t("presentation.deleteSlide")}
          size={420}
          showCloseButton
          onCloseRequest={() => setDeleting(null)}
        >
          <p>{t("presentation.deleteSlideConfirmation")}</p>
          <div className="slides-panel__confirmation">
            <DialogActionButton
              label={t("buttons.cancel")}
              onClick={() => setDeleting(null)}
            />
            <DialogActionButton
              actionType="danger"
              label={t("presentation.deleteSlide")}
              onClick={() => {
                deleteSlide(api, deleting);
                setDeleting(null);
              }}
            />
          </div>
        </Dialog>
      )}
    </>
  );
};
