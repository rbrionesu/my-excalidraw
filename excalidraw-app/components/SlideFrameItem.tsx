import { MainMenu, useI18n } from "@excalidraw/excalidraw";
import { useTunnels } from "@excalidraw/excalidraw/context/tunnels";
import { useUIAppState } from "@excalidraw/excalidraw/context/ui-appState";

import { SLIDE_SIZE } from "../presentation/slides";

type Props = { onSelect: () => void };

const slideFrameIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <path d="M12 9v6m-3-3h6" />
  </svg>
);

export const SlideFrameItem = ({ onSelect }: Props) => {
  const { t } = useI18n();
  const { viewModeEnabled } = useUIAppState();
  if (viewModeEnabled) {
    return null;
  }
  return (
    <MainMenu.Item
      className="add-slide-frame"
      icon={slideFrameIcon}
      onSelect={onSelect}
    >
      {t("presentation.addFrame")}
      <small dir="ltr">{SLIDE_SIZE}</small>
    </MainMenu.Item>
  );
};

export const SlideFrameTool = (props: Props) => {
  const { ExtraToolsMenuTunnel } = useTunnels();
  return (
    <ExtraToolsMenuTunnel.In>
      <SlideFrameItem {...props} />
    </ExtraToolsMenuTunnel.In>
  );
};
