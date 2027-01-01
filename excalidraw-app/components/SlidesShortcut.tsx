import {
  Region,
  useExcalidrawStateValue,
  useI18n,
} from "@excalidraw/excalidraw";
import {
  useApp,
  useExcalidrawSetAppState,
} from "@excalidraw/excalidraw/components/App.context";
import { createIcon } from "@excalidraw/excalidraw/components/icons";
import { useCallback, useSyncExternalStore } from "react";

import { isSlideFrame } from "../presentation/slides";

const slidesIcon = createIcon(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m10 9 5 3-5 3z" />
  </>,
  {
    width: 24,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinejoin: "round",
  },
);

export const SlidesShortcut = () => {
  const { scene } = useApp();
  const subscribe = useCallback(
    (notify: () => void) => scene.onUpdate(notify),
    [scene],
  );
  const getSnapshot = useCallback(
    () => scene.getNonDeletedFramesLikes().some(isSlideFrame),
    [scene],
  );
  const hasSlides = useSyncExternalStore(subscribe, getSnapshot);

  return hasSlides ? (
    <Region area="top-right">
      <Region.Item>
        <SlidesShortcutButton />
      </Region.Item>
    </Region>
  ) : null;
};

const SlidesShortcutButton = () => {
  const { t } = useI18n();
  const setAppState = useExcalidrawSetAppState();
  const isOpen = useExcalidrawStateValue(
    (appState) => appState.openSidebar?.name === "presentation",
  );
  const title = t("presentation.slides");

  return (
    <button
      type="button"
      className={`sidebar-trigger slides-trigger${isOpen ? " active" : ""}`}
      aria-label={title}
      aria-pressed={!!isOpen}
      title={title}
      onClick={() =>
        setAppState(({ openSidebar }) => ({
          openSidebar:
            openSidebar?.name === "presentation"
              ? null
              : { name: "presentation" },
          openMenu: null,
          openPopup: null,
        }))
      }
    >
      {slidesIcon}
    </button>
  );
};
