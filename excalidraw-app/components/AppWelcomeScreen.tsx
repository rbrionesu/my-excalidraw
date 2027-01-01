import { WelcomeScreen } from "@excalidraw/excalidraw/index";
import React from "react";

export const AppWelcomeScreen = React.memo(() => (
  <WelcomeScreen>
    <WelcomeScreen.Center>
      <WelcomeScreen.Center.Logo>my-excalidraw</WelcomeScreen.Center.Logo>
      <WelcomeScreen.Center.Menu>
        <WelcomeScreen.Center.MenuItemLoadScene />
        <WelcomeScreen.Center.MenuItemHelp />
      </WelcomeScreen.Center.Menu>
    </WelcomeScreen.Center>
  </WelcomeScreen>
));
