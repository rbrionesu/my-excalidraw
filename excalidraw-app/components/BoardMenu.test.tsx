import { Excalidraw } from "@excalidraw/excalidraw";
import {
  fireEvent,
  render,
  screen,
} from "@excalidraw/excalidraw/tests/test-utils";

import { BoardMenu } from "./BoardMenu";

const renderMenu = async () => {
  const onDuplicate = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  const onDelete = vi.fn();
  await render(
    <Excalidraw>
      <BoardMenu
        activeId="default"
        boards={[{ id: "default", name: "" }]}
        onCreate={vi.fn()}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
      />
    </Excalidraw>,
  );
  const trigger = screen.getByRole("button", { name: "Boards" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return { onDuplicate, onDelete };
};

describe("BoardMenu", () => {
  it("keeps the edited copy name available to retry a failed save", async () => {
    const { onDuplicate } = await renderMenu();
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Duplicate board" }),
    );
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
      await screen.findByRole("menuitem", { name: "Board 1" }),
    ).toHaveAttribute("aria-current", "true");
    const remove = screen.getByRole("menuitem", { name: "Delete board" });
    expect(remove).toBeDisabled();
    fireEvent.click(remove);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });
});
