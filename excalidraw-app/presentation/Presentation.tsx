import { useApp } from "@excalidraw/excalidraw/components/App.context";
import { useI18n } from "@excalidraw/excalidraw/i18n";
import { useEffect, useState } from "react";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { PresentationPlayer } from "./PresentationPlayer";
import { SlidesPanel } from "./SlidesPanel";
import { getSlides } from "./slides";

import type { Slide } from "./slides";

type Session = {
  slides: Slide[];
  startId: string;
  presenterWindow: Window | null;
};

const Presentation = ({ api }: { api: ExcalidrawImperativeAPI }) => {
  const { ownerWindow } = useApp();
  const { t } = useI18n();
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const popup = session?.presenterWindow;
    return () => popup?.close();
  }, [session]);

  const present = (startId: string, presenter: boolean) => {
    const allSlides = getSlides(api.getSceneElements());
    const slides = allSlides.filter((slide) => !slide.hidden);
    if (!slides.length) {
      return;
    }
    const presenterWindow = presenter
      ? ownerWindow.open("", "_blank", "popup,width=960,height=760")
      : null;
    if (presenter && !presenterWindow) {
      api.setToast({ message: t("presentation.popupBlocked") });
      return;
    }
    if (allSlides.some((slide) => slide.notes)) {
      api.toggleSidebar({ name: "presentation", force: false });
    }
    setSession({ startId, slides, presenterWindow });
  };

  return (
    <>
      <SlidesPanel api={api} onPresent={present} />
      {session && (
        <PresentationPlayer
          api={api}
          {...session}
          onClose={() => setSession(null)}
        />
      )}
    </>
  );
};

export default Presentation;
