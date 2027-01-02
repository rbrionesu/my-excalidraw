import {
  Excalidraw,
  CaptureUpdateAction,
  ExcalidrawAPIProvider,
  useExcalidrawAPI,
  useOnExcalidrawStateChange,
} from "@excalidraw/excalidraw";
import { CommandPalette } from "@excalidraw/excalidraw/components/CommandPalette/CommandPalette";
import { DEFAULT_CATEGORIES } from "@excalidraw/excalidraw/components/CommandPalette/categories";
import { OverwriteConfirmDialog } from "@excalidraw/excalidraw/components/OverwriteConfirm/OverwriteConfirm";
import {
  EVENT,
  debounce,
  isTestEnv,
  preventUnload,
  isDevEnv,
} from "@excalidraw/common";
import polyfill from "@excalidraw/excalidraw/polyfill";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { t } from "@excalidraw/excalidraw/i18n";
import {
  isElementLink,
  newElementWith,
  isInitializedImageElement,
} from "@excalidraw/element";
import { useHandleLibrary } from "@excalidraw/excalidraw/data/library";

import type {
  ExcalidrawElement,
  NonDeletedExcalidrawElement,
  OrderedExcalidrawElement,
} from "@excalidraw/element/types";
import type {
  AppState,
  BinaryFiles,
  UIAppState,
  ExcalidrawProps,
} from "@excalidraw/excalidraw/types";

import CustomStats from "./CustomStats";
import { Provider, useAtomValue, appJotaiStore } from "./app-jotai";
import { STORAGE_KEYS, SYNC_BROWSER_TABS_TIMEOUT } from "./app_constants";
import { AppFooter } from "./components/AppFooter";
import { AppMainMenu } from "./components/AppMainMenu";
import { AppWelcomeScreen } from "./components/AppWelcomeScreen";
import { BoardMenu } from "./components/BoardMenu";
import { SlideFrameTool } from "./components/SlideFrameItem";
import { SlidesShortcut } from "./components/SlidesShortcut";
import { TopErrorBoundary } from "./components/TopErrorBoundary";

import { cacheMermaidChunks } from "./data/cacheMermaidChunks";
import { boardKey } from "./data/boards";
import { updateStaleImageStatuses } from "./data/FileManager";
import { FileStatusStore } from "./data/fileStatusStore";
import { importFromLocalStorage } from "./data/localStorage";
import {
  LibraryIndexedDBAdapter,
  LibraryLocalStorageMigrationAdapter,
  LocalData,
  localStorageQuotaExceededAtom,
} from "./data/LocalData";
import { isBrowserStorageStateNewer } from "./data/tabSync";
import { useHandleAppTheme } from "./useHandleAppTheme";
import { useBoards } from "./useBoards";
import { createSlide, focusSlide } from "./presentation/slides";
import { getPreferredLanguage } from "./app-language/language-detector";
import { useAppLangCode } from "./app-language/language-state";
import DebugCanvas, {
  debugRenderer,
  isVisualDebuggerEnabled,
  loadSavedDebugState,
} from "./components/DebugCanvas";

import "./index.scss";

import type { BoardMenuProps } from "./components/BoardMenu";

polyfill();

const Presentation = lazy(() => import("./presentation/Presentation"));

window.EXCALIDRAW_THROTTLE_RENDER = true;

declare global {
  interface BeforeInstallPromptEventChoiceResult {
    outcome: "accepted" | "dismissed";
  }

  interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<BeforeInstallPromptEventChoiceResult>;
  }

  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

let pwaEvent: BeforeInstallPromptEvent | null = null;

// Adding a listener outside of the component as it may (?) need to be
// subscribed early to catch the event.
//
// Also note that it will fire only if certain heuristics are met (user has
// used the app for some time, etc.)
window.addEventListener(
  "beforeinstallprompt",
  (event: BeforeInstallPromptEvent) => {
    // prevent Chrome <= 67 from automatically showing the prompt
    event.preventDefault();
    // cache for later use
    pwaEvent = event;
  },
);

let isSelfEmbedding = false;

if (window.self !== window.top) {
  try {
    const parentUrl = new URL(document.referrer);
    const currentUrl = new URL(window.location.href);
    if (parentUrl.origin === currentUrl.origin) {
      isSelfEmbedding = true;
    }
  } catch (error) {
    // ignore
  }
}

const EXCALIDRAW_UI_OPTIONS = { canvasActions: { toggleTheme: true } };

let hasClearedObsoleteFiles = false;

const ExcalidrawWrapper = ({
  boardMenu,
  view,
}: {
  boardMenu: BoardMenuProps;
  view: Window;
}) => {
  const { activeId } = boardMenu;
  const excalidrawAPI = useExcalidrawAPI();
  const [loadPresentation, setLoadPresentation] = useState(false);
  useOnExcalidrawStateChange("openSidebar", (sidebar) => {
    if (sidebar?.name === "presentation") {
      setLoadPresentation(true);
    }
  });
  const openSlides = () =>
    excalidrawAPI?.toggleSidebar({ name: "presentation", force: true });
  const addSlideFrame = () => {
    if (excalidrawAPI && !excalidrawAPI.getAppState().viewModeEnabled) {
      focusSlide(excalidrawAPI, createSlide(excalidrawAPI));
    }
  };

  const { editorTheme, appTheme, setAppTheme } = useHandleAppTheme();

  const [langCode, setLangCode] = useAppLangCode();

  const [initialData] = useState(() => importFromLocalStorage(activeId));
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const debugCanvasRef = useRef<HTMLCanvasElement>(null);

  useOnExcalidrawStateChange(
    (appState) => appState.openDialog?.name === "ttd",
    (isOpen) => {
      if (isOpen) {
        cacheMermaidChunks();
      }
    },
  );

  useHandleLibrary({
    excalidrawAPI,
    adapter: LibraryIndexedDBAdapter,
    migrationAdapter: LibraryLocalStorageMigrationAdapter,
  });

  const [, forceRefresh] = useState(false);

  useEffect(() => {
    if (isDevEnv()) {
      const debugState = loadSavedDebugState();

      if (debugState.enabled) {
        if (!window.visualDebug) {
          window.visualDebug = {
            data: [],
          };
        }
        forceRefresh((prev) => !prev);
      } else {
        delete window.visualDebug;
      }
    }
  }, [excalidrawAPI]);

  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }

    const loadImages = (
      elements: readonly ExcalidrawElement[],
      initial = false,
    ) => {
      const files = excalidrawAPI.getFiles();
      const currentFileIds = new Set(
        elements
          .filter(isInitializedImageElement)
          .map((element) => element.fileId),
      );
      const missing = [...currentFileIds].filter((id) => !files[id]);
      if (missing.length) {
        LocalData.fileStorage
          .getFiles(missing)
          .then(({ loadedFiles, erroredFiles }) => {
            if (!mounted.current) {
              return;
            }
            if (loadedFiles.length) {
              excalidrawAPI.addFiles(loadedFiles);
            }
            updateStaleImageStatuses({
              excalidrawAPI,
              erroredFiles,
            });
          });
      }
      if (initial && !hasClearedObsoleteFiles) {
        hasClearedObsoleteFiles = true;
        LocalData.fileStorage.clearObsoleteFiles({ currentFileIds });
      }
    };

    loadImages(initialData.elements, true);

    const syncData = debounce(() => {
      if (!view.document.hidden) {
        // don't sync if local state is newer or identical to browser state
        if (
          isBrowserStorageStateNewer(STORAGE_KEYS.VERSION_DATA_STATE, activeId)
        ) {
          const localDataState = importFromLocalStorage(activeId);
          excalidrawAPI.updateScene({
            ...localDataState,
            // a text edit goes on through the sync: its editor takes the
            // synced text, or closes if the text is gone
            appState: localDataState.appState && {
              ...localDataState.appState,
              editingTextElement:
                excalidrawAPI.getAppState().editingTextElement,
            },
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        }
        LibraryIndexedDBAdapter.load().then((data) => {
          if (data && mounted.current) {
            excalidrawAPI.updateLibrary({
              libraryItems: data.libraryItems,
            });
          }
        });

        if (isBrowserStorageStateNewer(STORAGE_KEYS.VERSION_FILES)) {
          loadImages(excalidrawAPI.getSceneElementsIncludingDeleted());
        }
      }
    }, SYNC_BROWSER_TABS_TIMEOUT);

    const onUnload = () => {
      LocalData.flushSave();
    };

    const sceneKey = boardKey(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, activeId);
    const onStorage = (event: StorageEvent) => {
      if (event.key === sceneKey && event.newValue !== null) {
        syncData();
      }
    };

    const visibilityChange = (event: FocusEvent | Event) => {
      if (event.type === EVENT.BLUR || view.document.hidden) {
        LocalData.flushSave();
      }
      if (
        !isTestEnv() &&
        !view.document.hidden &&
        (event.type === EVENT.VISIBILITY_CHANGE || event.type === EVENT.FOCUS)
      ) {
        setLangCode(getPreferredLanguage());
        syncData();
      }
    };

    view.addEventListener("storage", onStorage);
    view.addEventListener(EVENT.UNLOAD, onUnload, false);
    view.addEventListener(EVENT.BLUR, visibilityChange, false);
    view.document.addEventListener(
      EVENT.VISIBILITY_CHANGE,
      visibilityChange,
      false,
    );
    view.addEventListener(EVENT.FOCUS, visibilityChange, false);
    return () => {
      syncData.cancel();
      view.removeEventListener("storage", onStorage);
      view.removeEventListener(EVENT.UNLOAD, onUnload, false);
      view.removeEventListener(EVENT.BLUR, visibilityChange, false);
      view.removeEventListener(EVENT.FOCUS, visibilityChange, false);
      view.document.removeEventListener(
        EVENT.VISIBILITY_CHANGE,
        visibilityChange,
        false,
      );
    };
  }, [activeId, initialData, excalidrawAPI, setLangCode, view]);

  useEffect(() => {
    const unloadHandler = (event: BeforeUnloadEvent) => {
      LocalData.flushSave();

      if (
        excalidrawAPI &&
        LocalData.fileStorage.shouldPreventUnload(
          excalidrawAPI.getSceneElements(),
        )
      ) {
        if (import.meta.env.VITE_APP_DISABLE_PREVENT_UNLOAD !== "true") {
          preventUnload(event);
        } else {
          console.warn(
            "preventing unload disabled (VITE_APP_DISABLE_PREVENT_UNLOAD)",
          );
        }
      }
    };
    view.addEventListener(EVENT.BEFORE_UNLOAD, unloadHandler);
    return () => {
      view.removeEventListener(EVENT.BEFORE_UNLOAD, unloadHandler);
    };
  }, [excalidrawAPI, view]);

  const onChange = (
    elements: readonly OrderedExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles,
  ) => {
    if (!LocalData.isSavePaused()) {
      LocalData.save(
        elements,
        appState,
        files,
        () => {
          if (mounted.current && excalidrawAPI) {
            let didChange = false;

            const elements = excalidrawAPI
              .getSceneElementsIncludingDeleted()
              .map((element) => {
                if (
                  LocalData.fileStorage.shouldUpdateImageElementStatus(element)
                ) {
                  const newElement = newElementWith(element, {
                    status: "saved",
                  });
                  if (newElement !== element) {
                    didChange = true;
                  }
                  return newElement;
                }
                return element;
              });

            if (didChange) {
              excalidrawAPI.updateScene({
                elements,
                captureUpdate: CaptureUpdateAction.NEVER,
              });
            }
          }
        },
        activeId,
      );
    }

    // Render the debug scene if the debug canvas is available
    if (debugCanvasRef.current && excalidrawAPI) {
      debugRenderer(
        debugCanvasRef.current,
        appState,
        elements,
        window.devicePixelRatio,
      );
    }
  };

  const renderCustomStats = (
    elements: readonly NonDeletedExcalidrawElement[],
    appState: UIAppState,
  ) => {
    return (
      <CustomStats
        boardId={activeId}
        setToast={(message) => excalidrawAPI!.setToast({ message })}
        appState={appState}
        elements={elements}
      />
    );
  };

  const localStorageQuotaExceeded = useAtomValue(localStorageQuotaExceededAtom);

  const onExport: Required<ExcalidrawProps>["onExport"] = useCallback(
    async function* () {
      let snapshot = FileStatusStore.getSnapshot();
      const { pending, total } = FileStatusStore.getPendingCount(
        snapshot.value,
      );
      if (pending === 0) {
        return;
      }

      // Yield initial progress
      yield {
        type: "progress",
        progress: (total - pending) / total,
        message: `Loading images (${total - pending}/${total})...`,
      };

      // Wait for all pending images to finish
      while (true) {
        snapshot = await FileStatusStore.pull(snapshot.version);
        const { pending: nowPending, total: nowTotal } =
          FileStatusStore.getPendingCount(snapshot.value);

        yield {
          type: "progress",
          progress: (nowTotal - nowPending) / nowTotal,
          message: `Loading images (${nowTotal - nowPending}/${nowTotal})...`,
        };

        if (nowPending === 0) {
          await new Promise((r) => setTimeout(r, 500));
          yield {
            type: "progress",
            message: `Preparing export...`,
          };
          return;
        }
      }
    },
    [],
  );

  // browsers generally prevent infinite self-embedding, there are
  // cases where it still happens, and while we disallow self-embedding
  // by not whitelisting our own origin, this serves as an additional guard
  if (isSelfEmbedding) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          height: "100%",
        }}
      >
        <h1>Cannot embed the editor inside itself.</h1>
      </div>
    );
  }

  return (
    <Excalidraw
      name={
        boardMenu.boards.find(({ id }) => id === activeId)?.name || undefined
      }
      aiEnabled={false}
      onChange={onChange}
      onExport={onExport}
      initialData={initialData}
      UIOptions={EXCALIDRAW_UI_OPTIONS}
      langCode={langCode}
      renderCustomStats={renderCustomStats}
      detectScroll={false}
      handleKeyboardGlobally={true}
      autoFocus={true}
      theme={editorTheme}
      onThemeChange={setAppTheme}
      onLinkOpen={(element, event) => {
        if (element.link && isElementLink(element.link)) {
          event.preventDefault();
          excalidrawAPI?.setViewport({
            target: element.link,
            fit: "scale-down",
            animation: true,
          });
        }
      }}
    >
      <AppMainMenu
        theme={appTheme}
        openSlides={openSlides}
        addSlideFrame={addSlideFrame}
        refresh={() => forceRefresh((prev) => !prev)}
      />
      <SlideFrameTool onSelect={addSlideFrame} />
      <SlidesShortcut />
      {loadPresentation && excalidrawAPI && (
        <Suspense fallback={null}>
          <Presentation api={excalidrawAPI} />
        </Suspense>
      )}
      <BoardMenu {...boardMenu} />
      <AppWelcomeScreen />
      <OverwriteConfirmDialog>
        <OverwriteConfirmDialog.Actions.ExportToImage />
        <OverwriteConfirmDialog.Actions.SaveToDisk />
      </OverwriteConfirmDialog>
      <AppFooter onChange={() => excalidrawAPI?.refresh()} />
      {localStorageQuotaExceeded && (
        <div className="alert alert--danger">
          {t("alerts.localStorageQuotaExceeded")}
        </div>
      )}
      <CommandPalette
        customCommandPaletteItems={[
          {
            label: t("presentation.slides"),
            category: DEFAULT_CATEGORIES.app,
            perform: openSlides,
          },
          {
            label: t("presentation.addFrame"),
            category: DEFAULT_CATEGORIES.app,
            viewMode: false,
            perform: addSlideFrame,
          },
          {
            label: t("labels.installPWA"),
            category: DEFAULT_CATEGORIES.app,
            predicate: () => !!pwaEvent,
            perform: () => {
              if (pwaEvent) {
                pwaEvent.prompt();
                pwaEvent.userChoice.then(() => {
                  // event cannot be reused, but we'll hopefully
                  // grab new one as the event should be fired again
                  pwaEvent = null;
                });
              }
            },
          },
        ]}
      />
      {isVisualDebuggerEnabled() && excalidrawAPI && (
        <DebugCanvas
          appState={excalidrawAPI.getAppState()}
          scale={window.devicePixelRatio}
          ref={debugCanvasRef}
        />
      )}
    </Excalidraw>
  );
};

const BoardEditor = ({ view }: { view: Window }) => {
  const boardMenu = useBoards(view);
  return (
    <TopErrorBoundary key={boardMenu.activeId} boardId={boardMenu.activeId}>
      <ExcalidrawAPIProvider>
        <ExcalidrawWrapper boardMenu={boardMenu} view={view} />
      </ExcalidrawAPIProvider>
    </TopErrorBoundary>
  );
};

const ExcalidrawApp = () => {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const view = container?.ownerDocument.defaultView;
  return (
    <div
      ref={setContainer}
      style={{ height: "100%" }}
      className="excalidraw-app"
    >
      <Provider store={appJotaiStore}>
        {view && <BoardEditor view={view} />}
      </Provider>
    </div>
  );
};

export default ExcalidrawApp;
