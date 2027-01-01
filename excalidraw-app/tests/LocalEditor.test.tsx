import { UI } from "@excalidraw/excalidraw/tests/helpers/ui";
import {
  fireEvent,
  render,
  waitFor,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";
import { STORAGE_KEYS } from "../app_constants";
import { LocalData } from "../data/LocalData";

describe("Local editor", () => {
  afterEach(() => {
    LocalData.flushSave();
    localStorage.clear();
  });

  it("opens an empty editor for a null drawing in browser storage", async () => {
    localStorage.setItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "null");
    const editor = await render(<ExcalidrawApp />);
    expect(editor.getByText("my-excalidraw")).toBeVisible();
  });

  it("migrates a saved drawing only once when opening it", async () => {
    localStorage.setItem(
      STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
      JSON.stringify([
        {
          id: "empty",
          type: "rectangle",
          index: "a0",
          width: 0,
          height: 0,
          version: 7,
        },
        {
          id: "box",
          type: "rectangle",
          index: "a1",
          width: 90,
          height: 40,
          frameId: "gone",
        },
      ]),
    );

    await render(<ExcalidrawApp />);
    await waitFor(() => {
      expect(window.h.elements).toMatchObject([
        { id: "empty", version: 8, isDeleted: true },
        { id: "box", frameId: null, isDeleted: false },
      ]);
    });
  });

  it("saves a drawing locally and restores it after reopening", async () => {
    const first = await render(<ExcalidrawApp />);
    expect(first.getByText("my-excalidraw")).toBeVisible();
    const rectangle = UI.createElement("rectangle", { size: 110 });
    LocalData.flushSave();
    const saved = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS);
    expect(JSON.parse(saved!)).toMatchObject([
      { id: rectangle.id, type: "rectangle" },
    ]);
    first.unmount();

    await render(<ExcalidrawApp />);
    await waitFor(() => {
      expect(window.h.elements).toMatchObject([
        { id: rectangle.id, width: 110 },
      ]);
    });
  });

  it("offers file actions without an account or sharing service", async () => {
    const { container, getByText, queryByText, getByTestId, queryByTestId } =
      await render(<ExcalidrawApp />);
    fireEvent.click(container.querySelector(".dropdown-menu-button")!);
    expect(getByTestId("load-button")).toBeVisible();
    expect(getByTestId("json-export-button")).toBeVisible();
    expect(getByText("GitHub").closest("a")).toHaveAttribute(
      "href",
      "https://github.com/rbrionesu/my-excalidraw",
    );
    expect(
      queryByText(/sign in|sign up|live collaboration|free trial/i),
    ).toBeNull();
    expect(queryByTestId("collab-button")).toBeNull();
  });
});
