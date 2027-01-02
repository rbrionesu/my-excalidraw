import { resolvablePromise } from "@excalidraw/common";
import { Excalidraw } from "@excalidraw/excalidraw";
import { newTextElement } from "@excalidraw/element";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { boardSearchIndex, writeBoardSearchText } from "../data/boardSearch";

import { BoardMenu } from "./BoardMenu";

import type { Board } from "../data/boards";

const renderMenu = async (
  additional: Board[] = [],
  langCode = "en",
  options?: {
    defaultTags?: string[];
    elements?: ExcalidrawElement[];
    onSelect?: ReturnType<typeof vi.fn>;
    onSetTags?: ReturnType<typeof vi.fn>;
    onCreate?: ReturnType<typeof vi.fn>;
    onExportAll?: ReturnType<typeof vi.fn>;
  },
) => {
  const onSelect = options?.onSelect ?? vi.fn().mockReturnValue(true);
  const onCreate = options?.onCreate ?? vi.fn().mockReturnValue(true);
  const onDuplicate = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  const onSetTags = options?.onSetTags ?? vi.fn().mockReturnValue(true);
  const onDelete = vi.fn();
  const onExportAll = options?.onExportAll ?? vi.fn().mockResolvedValue(true);
  const defaultBoard: Board = options?.defaultTags
    ? { id: "default", name: "", tags: options.defaultTags }
    : { id: "default", name: "" };
  await render(
    <Excalidraw
      langCode={langCode}
      initialData={
        options?.elements ? { elements: options.elements } : undefined
      }
    >
      <BoardMenu
        activeId="default"
        boards={[defaultBoard, ...additional]}
        onCreate={onCreate}
        onSelect={onSelect}
        onRename={vi.fn()}
        onDuplicate={onDuplicate}
        onSetTags={onSetTags}
        onDelete={onDelete}
        onExportAll={onExportAll}
      />
    </Excalidraw>,
  );
  const trigger = screen.getByRole("button", {
    name: langCode === "es-ES" ? "Tableros" : "Boards",
  });
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  return { onSelect, onCreate, onDuplicate, onSetTags, onDelete, onExportAll };
};

afterEach(() => {
  boardSearchIndex.invalidate();
  localStorage.clear();
  vi.restoreAllMocks();
});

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
    ["en", "Actions for Board 1", ["Rename", "Tags", "Duplicate", "Delete"]],
    [
      "es-ES",
      "Acciones de Tablero 1",
      ["Renombrar", "Etiquetas", "Duplicar", "Eliminar"],
    ],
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
    const { onDuplicate } = await renderMenu([], "en", {
      defaultTags: ["Work"],
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Actions for Board 1" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
    const input = await screen.findByRole("textbox", { name: "Board name" });
    expect(input).toHaveValue("Copy of Board 1");
    fireEvent.change(input, { target: { value: "  Sketch  " } });
    const tagsInput = screen.getByRole("textbox", { name: "Tags" });
    fireEvent.change(tagsInput, { target: { value: "Draft" } });
    const submit = screen.getByRole("button", { name: "Duplicate" });
    fireEvent.click(submit);
    expect(onDuplicate).toHaveBeenCalledWith("default", "Sketch", [
      "Work",
      "Draft",
    ]);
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

  it("searches text inside inactive persisted boards and the active live scene", async () => {
    writeBoardSearchText(
      localStorage,
      "other",
      "Quarterly billing architecture",
    );
    await renderMenu([{ id: "other", name: "Architecture" }], "en", {
      elements: [newTextElement({ x: 0, y: 0, text: "Live roadmap notes" })],
    });
    const search = await screen.findByRole("searchbox", {
      name: "Search boards",
    });

    fireEvent.change(search, { target: { value: "billing" } });
    expect(screen.queryByRole("button", { name: "Board 1" })).toBeNull();
    const otherButton = screen.getByRole("button", { name: "Architecture" });
    const otherSnippet = otherButton.querySelector(".board-match");
    expect(otherSnippet?.textContent).toContain("billing");
    expect(otherSnippet?.querySelector("mark")?.textContent).toBe("billing");

    fireEvent.change(search, { target: { value: "roadmap" } });
    expect(screen.queryByRole("button", { name: "Architecture" })).toBeNull();
    const activeButton = screen.getByRole("button", { name: "Board 1" });
    const activeSnippet = activeButton.querySelector(".board-match");
    expect(activeSnippet?.querySelector("mark")?.textContent).toBe("roadmap");
  });

  it("filters boards by tag pills and combines tags with search queries", async () => {
    await renderMenu(
      [
        { id: "b2", name: "Sprint Plan", tags: ["Work", "Design"] },
        { id: "b3", name: "Vacation", tags: ["Personal"] },
      ],
      "en",
      { defaultTags: ["Work"] },
    );

    const filterGroup = screen.getByRole("group", { name: "Tags" });
    const allButton = within(filterGroup).getByRole("button", { name: "All" });
    const workButton = within(filterGroup).getByRole("button", {
      name: "Filter by tag Work",
    });
    const designButton = within(filterGroup).getByRole("button", {
      name: "Filter by tag Design",
    });

    expect(allButton).toHaveTextContent("All");
    expect(workButton).toHaveTextContent("#Work");
    expect(designButton).toHaveTextContent("#Design");
    expect(
      within(
        screen.getByRole("button", { name: "Sprint Plan" }).closest("li")!,
      ).getByText("#Design"),
    ).toBeVisible();

    expect(allButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(workButton);
    expect(workButton).toHaveAttribute("aria-pressed", "true");
    expect(allButton).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Board 1" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sprint Plan" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Vacation" })).toBeNull();

    fireEvent.click(designButton);
    expect(screen.queryByRole("button", { name: "Board 1" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sprint Plan" })).toBeVisible();

    const search = screen.getByRole("searchbox", { name: "Search boards" });
    fireEvent.change(search, { target: { value: "vacation" } });
    expect(screen.queryByRole("button", { name: "Sprint Plan" })).toBeNull();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(allButton);
    expect(allButton).toHaveTextContent("All");
    expect(workButton).toHaveTextContent("#Work");
    expect(designButton).toHaveTextContent("#Design");
    expect(
      within(
        screen.getByRole("button", { name: "Sprint Plan" }).closest("li")!,
      ).getByText("#Design"),
    ).toBeVisible();

    expect(allButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Vacation" })).toBeVisible();
  });

  it("edits tags via the Tags dialog including Enter, comma, removal, suggestions, pending draft, and retry", async () => {
    const onSetTags = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    await renderMenu(
      [{ id: "other", name: "Ideas", tags: ["Design", "Roadmap"] }],
      "en",
      { defaultTags: ["Work"], onSetTags },
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Board 1" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Tags" }));

    const tagsInput = await screen.findByRole("textbox", { name: "Tags" });
    expect(tagsInput).toHaveFocus();

    fireEvent.change(tagsInput, { target: { value: "Backend" } });
    fireEvent.keyDown(tagsInput, { key: "Enter" });
    expect(tagsInput).toHaveValue("");

    fireEvent.change(tagsInput, { target: { value: "API," } });
    expect(tagsInput).toHaveValue("");

    expect(screen.getByText("#Work")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Remove tag Work" }));
    fireEvent.click(screen.getByRole("button", { name: "#Design" }));
    fireEvent.change(tagsInput, { target: { value: "#Pending" } });

    const saveButton = screen.getByRole("button", { name: "Save" });
    fireEvent.click(saveButton);
    expect(onSetTags).toHaveBeenCalledWith("default", [
      "Backend",
      "API",
      "Design",
      "Pending",
    ]);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    fireEvent.click(saveButton);
    expect(onSetTags).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("creates a new board with tags", async () => {
    const { onCreate } = await renderMenu([
      { id: "other", name: "Ideas", tags: ["Work"] },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "New board" }));
    const nameInput = await screen.findByRole("textbox", {
      name: "Board name",
    });
    fireEvent.change(nameInput, { target: { value: "Architecture" } });
    const tagsInput = screen.getByRole("textbox", { name: "Tags" });
    fireEvent.change(tagsInput, { target: { value: "Core" } });
    fireEvent.click(screen.getByRole("button", { name: "Add tag" }));
    fireEvent.click(screen.getByRole("button", { name: "#Work" }));

    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(onCreate).toHaveBeenCalledWith("Architecture", ["Core", "Work"]);
  });

  it("supports inline tag editing directly on board cards without switching boards", async () => {
    const onSelect = vi.fn().mockReturnValue(true);
    const onSetTags = vi.fn().mockReturnValue(true);
    await renderMenu(
      [
        { id: "b2", name: "Deck", tags: ["Work"] },
        { id: "b3", name: "Archive", tags: ["Design", "Roadmap"] },
      ],
      "en",
      { onSelect, onSetTags },
    );

    const deckRow = screen.getByRole("button", { name: "Deck" }).closest("li")!;
    fireEvent.click(within(deckRow).getByRole("button", { name: "Add tag" }));
    expect(onSelect).not.toHaveBeenCalled();

    const inlineInput = within(deckRow).getByRole("textbox", {
      name: "Add tag",
    });
    expect(inlineInput).toHaveFocus();

    fireEvent.change(inlineInput, { target: { value: "#slides" } });
    fireEvent.keyDown(inlineInput, { key: "Enter" });
    expect(onSetTags).toHaveBeenLastCalledWith("b2", ["Work", "slides"]);
    expect(inlineInput).toHaveValue("");

    fireEvent.click(within(deckRow).getByRole("button", { name: "#Design" }));
    expect(onSetTags).toHaveBeenLastCalledWith("b2", ["Work", "Design"]);

    fireEvent.click(
      within(deckRow).getByRole("button", { name: "Remove tag Work" }),
    );
    expect(onSetTags).toHaveBeenLastCalledWith("b2", []);

    fireEvent.keyDown(inlineInput, { key: "Escape" });
    expect(
      within(deckRow).queryByRole("textbox", { name: "Add tag" }),
    ).toBeNull();
    expect(screen.getByRole("dialog", { name: "Boards" })).toBeVisible();

    const search = screen.getByRole("searchbox", { name: "Search boards" });
    fireEvent.change(search, { target: { value: "deck" } });
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search).toHaveValue("");
    expect(screen.getByRole("dialog", { name: "Boards" })).toBeVisible();
  });

  it("preserves inline tag draft on failed save and commits on blur when valid", async () => {
    const onSetTags = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    await renderMenu([{ id: "b2", name: "Deck" }], "en", { onSetTags });

    const deckRow = screen.getByRole("button", { name: "Deck" }).closest("li")!;
    fireEvent.click(within(deckRow).getByRole("button", { name: "Add tag" }));
    const inlineInput = within(deckRow).getByRole("textbox", {
      name: "Add tag",
    });

    fireEvent.change(inlineInput, { target: { value: "##notes" } });
    fireEvent.keyDown(inlineInput, { key: "Enter" });
    expect(onSetTags).toHaveBeenCalledWith("b2", ["notes"]);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(inlineInput).toHaveValue("##notes");

    fireEvent.blur(inlineInput, { relatedTarget: null });
    expect(onSetTags).toHaveBeenCalledTimes(2);
    expect(
      within(deckRow).queryByRole("textbox", { name: "Add tag" }),
    ).toBeNull();
  });

  it("removes a tag in one click from a board card and expands overflow tags into inline editing", async () => {
    const onSelect = vi.fn().mockReturnValue(true);
    const onSetTags = vi.fn().mockReturnValue(true);
    await renderMenu(
      [
        {
          id: "b2",
          name: "Deck",
          tags: ["Work", "Design", "Roadmap", "Q1"],
        },
      ],
      "en",
      { onSelect, onSetTags },
    );

    const deckRow = screen.getByRole("button", { name: "Deck" }).closest("li")!;
    fireEvent.click(
      within(deckRow).getByRole("button", { name: "Remove tag Work" }),
    );
    expect(onSelect).not.toHaveBeenCalled();
    expect(onSetTags).toHaveBeenCalledWith("b2", ["Design", "Roadmap", "Q1"]);
    expect(
      within(deckRow).queryByRole("textbox", { name: "Add tag" }),
    ).toBeNull();

    const overflowButton = within(deckRow).getByRole("button", {
      name: "Edit tags",
    });
    expect(overflowButton).toHaveTextContent("+1");
    expect(overflowButton).toHaveAttribute(
      "title",
      "Work, Design, Roadmap, Q1",
    );
    fireEvent.click(overflowButton);
    expect(onSelect).not.toHaveBeenCalled();
    expect(
      within(deckRow).getByRole("textbox", { name: "Add tag" }),
    ).toHaveFocus();
    expect(
      within(deckRow).getByRole("button", { name: "Remove tag Q1" }),
    ).toBeVisible();
  });

  it.each([
    ["en", "Export all"],
    ["es-ES", "Exportar todos"],
  ] as const)(
    "renders the export all button in the footer in %s",
    async (language, label) => {
      await renderMenu([], language);
      const exportButton = await screen.findByRole("button", { name: label });
      expect(exportButton).toBeVisible();
      const footer = exportButton.closest(".board-footer");
      expect(footer).not.toBeNull();
      expect(
        footer?.previousElementSibling?.classList.contains("board-list"),
      ).toBe(true);
    },
  );

  it("shows busy state during export, reports failures, and dismisses on successful retry", async () => {
    const pendingExport = resolvablePromise<boolean>();
    const onExportAll = vi
      .fn()
      .mockReturnValueOnce(pendingExport)
      .mockResolvedValueOnce(true);
    await renderMenu([{ id: "other", name: "Ideas" }], "en", { onExportAll });

    const exportButton = screen.getByRole("button", { name: "Export all" });
    fireEvent.click(exportButton);

    expect(onExportAll).toHaveBeenCalledTimes(1);
    expect(onExportAll.mock.calls[0][0]).toMatchObject({
      activeBoard: { id: "default" },
      ownerDocument: document,
      ownerWindow: window,
    });
    expect(onExportAll.mock.calls[0][0].getDefaultBoardName(1)).toBe("Board 1");

    const busyButton = screen.getByRole("button", { name: "Exporting..." });
    expect(busyButton).toBeDisabled();
    expect(busyButton).toHaveAttribute("aria-busy", "true");
    fireEvent.click(busyButton);
    expect(onExportAll).toHaveBeenCalledTimes(1);

    pendingExport.resolve(false);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t export boards. Please try again.",
    );
    const retryButton = screen.getByRole("button", { name: "Export all" });
    expect(retryButton).toBeEnabled();
    expect(screen.getByRole("dialog", { name: "Boards" })).toBeVisible();

    fireEvent.click(retryButton);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Boards" })).toBeNull();
    });
    expect(onExportAll).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Boards" })).toHaveFocus();
  });
});
