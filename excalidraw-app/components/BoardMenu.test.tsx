import { Excalidraw } from "@excalidraw/excalidraw";
import {
  fireEvent,
  render,
  screen,
} from "@excalidraw/excalidraw/tests/test-utils";

import { BoardMenu } from "./BoardMenu";

const renderMenu = async (
  additional: { id: string; name: string }[] = [],
  langCode = "en",
) => {
  const onDuplicate = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  const onDelete = vi.fn();
  await render(
    <Excalidraw langCode={langCode}>
      <BoardMenu
        activeId="default"
        boards={[{ id: "default", name: "" }, ...additional]}
        onCreate={vi.fn()}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
      />
    </Excalidraw>,
  );
  const trigger = screen.getByRole("button", {
    name: langCode === "es-ES" ? "Tableros" : "Boards",
  });
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  return { onDuplicate, onDelete };
};

describe("BoardMenu", () => {
  it("toggles the floating picker and dismisses it on Escape or outside press", async () => {
    await renderMenu();
    const trigger = screen.getByRole("button", { name: "Boards" });
    const picker = () => screen.queryByRole("dialog", { name: "Boards" });
    expect(picker()).toBeVisible();
    expect(picker()?.closest(".Modal")).toBeNull();
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" });
    expect(picker()).toBeNull();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(picker()).toBeVisible();
    fireEvent.click(trigger);
    expect(picker()).toBeNull();
    fireEvent.click(trigger);
    fireEvent.pointerDown(trigger.ownerDocument.body);
    expect(picker()).toBeNull();
  });

  it("dismisses the action menu before the board picker on Escape", async () => {
    await renderMenu();
    const actions = screen.getByRole("button", { name: "Actions for Board 1" });
    fireEvent.click(actions);
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Rename" }), {
      key: "Escape",
    });
    expect(screen.queryByRole("menuitem", { name: "Rename" })).toBeNull();
    expect(actions).toBeVisible();
    fireEvent.keyDown(actions.ownerDocument.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Boards" })).toBeNull();
  });

  it.each([
    ["en", "Actions for Board 1", ["Rename", "Duplicate", "Delete"]],
    ["es-ES", "Acciones de Tablero 1", ["Renombrar", "Duplicar", "Eliminar"]],
  ] as const)(
    "uses short board actions in %s",
    async (language, actions, labels) => {
      await renderMenu([], language);
      fireEvent.click(await screen.findByRole("button", { name: actions }));
      expect(
        screen.getAllByRole("menuitem").map((item) => item.textContent),
      ).toEqual(labels);
    },
  );

  it("keeps the edited copy name available to retry a failed save", async () => {
    const { onDuplicate } = await renderMenu();
    fireEvent.click(
      await screen.findByRole("button", { name: "Actions for Board 1" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
    const input = await screen.findByRole("textbox", { name: "Board name" });
    expect(input).toHaveValue("Copy of Board 1");
    fireEvent.change(input, { target: { value: "  Sketch  " } });
    const submit = screen.getByRole("button", { name: "Duplicate" });
    fireEvent.click(submit);
    expect(onDuplicate).toHaveBeenCalledWith("default", "Sketch");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(submit);
    expect(onDuplicate).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("marks the original board as current and protects the last board", async () => {
    const { onDelete } = await renderMenu();
    expect(
      await screen.findByRole("button", { name: "Board 1" }),
    ).toHaveAttribute("aria-current", "true");
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Board 1" }),
    );
    const remove = screen.getByRole("menuitem", { name: "Delete" });
    expect(remove).toBeDisabled();
    fireEvent.click(remove);
    expect(screen.queryByText(/cannot be undone/)).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("filters boards and targets the selected row without switching boards", async () => {
    const { onDelete } = await renderMenu([{ id: "other", name: "Ideas" }]);
    const search = await screen.findByRole("searchbox", {
      name: "Search boards",
    });
    expect(
      screen
        .getByRole("button", { name: "Ideas" })
        .querySelector(".board-thumbnail"),
    ).toBeTruthy();
    fireEvent.change(search, { target: { value: "IDE" } });
    expect(screen.queryByRole("button", { name: "Board 1" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Ideas" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(screen.getByText(/Delete “Ideas”/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledWith("other");
  });
});
