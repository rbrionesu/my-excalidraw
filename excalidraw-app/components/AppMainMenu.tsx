import {
  GithubIcon,
  playerPlayIcon,
  sidebarRightIcon,
} from "@excalidraw/excalidraw/components/icons";
import { MainMenu, useI18n } from "@excalidraw/excalidraw/index";
import React from "react";

import type { Theme } from "@excalidraw/element/types";

import { LanguageList } from "../app-language/LanguageList";

import { SlideFrameItem } from "./SlideFrameItem";

export const AppMainMenu: React.FC<{
  theme: Theme | "system";
  openSlides: () => void;
  addSlideFrame: () => void;
}> = React.memo((props) => {
  const { t } = useI18n();
  return (
    <MainMenu>
      <MainMenu.DefaultItems.LoadScene />
      <MainMenu.DefaultItems.SaveToActiveFile />
      <MainMenu.DefaultItems.Export />
      <MainMenu.DefaultItems.SaveAsImage />
      <MainMenu.Sub>
        <MainMenu.Sub.Trigger icon={playerPlayIcon}>
          {t("presentation.slides")}
        </MainMenu.Sub.Trigger>
        <MainMenu.Sub.Content className="slides-submenu">
          <SlideFrameItem onSelect={props.addSlideFrame} />
          <MainMenu.Item icon={sidebarRightIcon} onSelect={props.openSlides}>
            {t("presentation.manageSlides")}
          </MainMenu.Item>
        </MainMenu.Sub.Content>
      </MainMenu.Sub>
      <MainMenu.DefaultItems.CommandPalette />
      <MainMenu.DefaultItems.SearchMenu />
      <MainMenu.DefaultItems.Help />
      <MainMenu.ItemLink
        icon={GithubIcon}
        href="https://github.com/rbrionesu/my-excalidraw"
      >
        GitHub
      </MainMenu.ItemLink>
      <MainMenu.DefaultItems.ClearCanvas />
      <MainMenu.Separator />
      <MainMenu.DefaultItems.Preferences />
      <MainMenu.DefaultItems.ToggleTheme allowSystemTheme theme={props.theme} />
      <MainMenu.ItemCustom>
        <LanguageList style={{ width: "100%" }} />
      </MainMenu.ItemCustom>
      <MainMenu.DefaultItems.ChangeCanvasBackground />
    </MainMenu>
  );
});
