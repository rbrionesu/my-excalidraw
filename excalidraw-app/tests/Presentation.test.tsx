import * as json from "@excalidraw/excalidraw/data/json";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";
import { LocalData } from "../data/LocalData";
import { getSlides } from "../presentation/slides";

const openSlides = async () => {
  const editor = await render(<ExcalidrawApp />);
  fireEvent.click(await screen.findByTestId("main-menu-trigger"));
  fireEvent.click(await screen.findByText("Slides"));
  await screen.findByRole("button", { name: "Add slide" });
  return editor;
};

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => {
  LocalData.cancelSave();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it("saves a separate editable copy without notes and reopens the original with notes", async () => {
  const save = vi
    .spyOn(json, "saveAsJSON")
    .mockResolvedValue({ fileHandle: null });
  const editor = await openSlides();
  click("Add slide");
  const notes = screen.getByRole("textbox", { name: "Speaker notes" });
  fireEvent.change(notes, { target: { value: "Only for the speaker" } });
  fireEvent.blur(notes);
  click("Duplicate slide");
  click("Hide slide");
  click("Save a copy without notes");
  expect(save).toHaveBeenCalledTimes(1);
  const { data, fileHandle } = save.mock.calls[0][0];
  expect(fileHandle).toBeNull();
  const copy = await data;
  expect(getSlides(copy.elements)).toMatchObject([
    { notes: "", hidden: false },
    { notes: "", hidden: true },
  ]);
  LocalData.flushSave();
  editor.unmount();
  await render(<ExcalidrawApp />);
  await waitFor(() =>
    expect(getSlides(window.h.elements)).toMatchObject([
      { notes: "Only for the speaker", hidden: false },
      { notes: "Only for the speaker", hidden: true },
    ]),
  );
});

it("handles a blocked popup and plays visible slides without changing the editor", async () => {
  await openSlides();
  click("Add slide");
  click("Add slide");
  click("Hide slide");
  vi.spyOn(window, "open").mockReturnValue(null);
  click("Presenter view");
  expect(await screen.findByText(/Allow pop-ups/)).toBeVisible();
  expect(screen.queryByRole("dialog", { name: "Slideshow" })).toBeNull();
  click("Present");
  const player = screen.getByRole("dialog", { name: "Slideshow" });
  expect(within(player).getByText("1 of 1")).toBeVisible();
  await waitFor(() => expect(player.querySelector("canvas")).toBeTruthy());
  fireEvent.keyDown(player, { key: "Delete" });
  fireEvent.keyDown(player, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Slideshow" })).toBeNull();
  expect(getSlides(window.h.elements)).toHaveLength(2);
});
