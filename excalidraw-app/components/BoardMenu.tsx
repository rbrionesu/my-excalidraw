import {
  useApp,
  useEditorInterface,
  useExcalidrawElements,
} from "@excalidraw/excalidraw/components/App.context";
import { Dialog } from "@excalidraw/excalidraw/components/Dialog";
import DialogActionButton from "@excalidraw/excalidraw/components/DialogActionButton";
import { Island } from "@excalidraw/excalidraw/components/Island";
import { TextField } from "@excalidraw/excalidraw/components/TextField";
import DropdownMenu from "@excalidraw/excalidraw/components/dropdownMenu/DropdownMenu";
import {
  DotsHorizontalIcon,
  DuplicateIcon,
  PlusIcon,
  TrashIcon,
  downloadIcon,
  pencilIcon,
  searchIcon,
  tablerCheckIcon,
} from "@excalidraw/excalidraw/components/icons";
import { Region, useI18n } from "@excalidraw/excalidraw/index";
import { useOutsideClick } from "@excalidraw/excalidraw/hooks/useOutsideClick";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { STORAGE_KEYS } from "../app_constants";
import { exportAllBoards } from "../data/boardExport";
import {
  DEFAULT_BOARD_ID,
  getAllBoardTags,
  normalizeBoardTag,
  normalizeBoardTags,
} from "../data/boards";
import { boardSearchIndex, normalizeSearchText } from "../data/boardSearch";

import { BoardThumbnail } from "./BoardThumbnail";

import "./BoardMenu.scss";

import type { ActiveBoardExportScene } from "../data/boardExport";
import type { Board } from "../data/boards";

export type BoardExportOptions = {
  activeBoard: ActiveBoardExportScene;
  getDefaultBoardName: (number: number) => string;
  ownerDocument: Document;
  ownerWindow: Window & typeof globalThis;
};

export type BoardMenuProps = {
  boards: readonly Board[];
  activeId: string;
  onSelect: (id: string) => boolean;
  onCreate: (name: string, tags?: string[]) => boolean;
  onDuplicate: (id: string, name: string, tags?: string[]) => boolean;
  onRename: (id: string, name: string) => boolean;
  onSetTags: (id: string, tags: string[]) => boolean;
  onDelete: (id: string) => boolean;
  onExportAll?: (options: BoardExportOptions) => Promise<boolean>;
};

const MAX_VISIBLE_CARD_TAGS = 3;

const formatBoardTag = (tag: string) => `#${tag}`;

const BoardsIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <rect x="2.5" y="3" width="15" height="14" rx="2" />
    <path d="M7.5 3v14M10.5 7h4m-4 3.5h4" />
  </svg>
);

const TagIcon = (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 9.5V4.5A1.5 1.5 0 0 1 4.5 3h5a1.5 1.5 0 0 1 1.06.44l6 6a1.5 1.5 0 0 1 0 2.12l-5 5a1.5 1.5 0 0 1-2.12 0l-6-6A1.5 1.5 0 0 1 3 9.5Z" />
    <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const getChangedBoardId = (key: string): string | null => {
  for (const prefix of [
    STORAGE_KEYS.BOARD_SEARCH_TEXT,
    STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
  ]) {
    if (key === prefix) {
      return DEFAULT_BOARD_ID;
    }
    if (key.startsWith(`${prefix}:`) && key.length > prefix.length + 1) {
      return key.slice(prefix.length + 1);
    }
  }
  return null;
};

export const BoardMenu = (props: BoardMenuProps) => (
  <Region area="top-left">
    <Region.Item order={10}>
      <BoardPicker key={props.activeId} {...props} />
    </Region.Item>
  </Region>
);

type BoardOperation = "tags" | "duplicate" | "rename" | "delete";
type BoardDialog = { type: "create" } | { type: BoardOperation; board: Board };

const revealCurrentBoard = (row: HTMLLIElement | null) => {
  const view = row?.ownerDocument.defaultView;
  if (row && view) {
    const frame = view.requestAnimationFrame(() => {
      row.scrollIntoView?.({ block: "nearest" });
    });
    return () => view.cancelAnimationFrame(frame);
  }
};

const BoardActions = ({
  board,
  canDelete,
  onAction,
}: {
  board: Board;
  canDelete: boolean;
  onAction: (dialog: BoardDialog) => void;
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const label = t("boards.actions", { name: board.name });
  return (
    <DropdownMenu open={open}>
      <DropdownMenu.Trigger
        className="board-more"
        aria-label={label}
        title={label}
        onToggle={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (["Enter", " ", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {DotsHorizontalIcon}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        className="board-actions"
        collisionPadding={8}
        onClickOutside={() => setOpen(false)}
      >
        <DropdownMenu.Item
          icon={pencilIcon}
          onSelect={() => onAction({ type: "rename", board })}
        >
          {t("boards.rename")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          icon={TagIcon}
          onSelect={() => onAction({ type: "tags", board })}
        >
          {t("boards.tags")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          icon={DuplicateIcon}
          onSelect={() => onAction({ type: "duplicate", board })}
        >
          {t("labels.duplicateSelection")}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          className="board-delete"
          icon={TrashIcon}
          disabled={!canDelete}
          onSelect={() => onAction({ type: "delete", board })}
        >
          {t("boards.delete")}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

const BoardTagsField = ({
  tags,
  draft,
  suggestions,
  autoFocus,
  onTagsChange,
  onDraftChange,
}: {
  tags: readonly string[];
  draft: string;
  suggestions: readonly string[];
  autoFocus?: boolean;
  onTagsChange: (tags: string[]) => void;
  onDraftChange: (draft: string) => void;
}) => {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const commitDraft = (raw: string) => {
    const next = normalizeBoardTags([...tags, ...raw.split(",")]);
    onTagsChange(next);
    onDraftChange("");
  };
  const hasDraftTag = normalizeBoardTags(draft.split(",")).length > 0;

  const selectedKeys = useMemo(
    () => new Set(tags.map((tag) => tag.toLocaleLowerCase())),
    [tags],
  );
  const availableSuggestions = useMemo(
    () =>
      suggestions.filter((tag) => !selectedKeys.has(tag.toLocaleLowerCase())),
    [selectedKeys, suggestions],
  );

  return (
    <div className="board-tags-field">
      <div className="board-tags-field__label">{t("boards.tags")}</div>
      <div
        className="board-tags-field__box"
        onClick={() => inputRef.current?.focus()}
      >
        {tags.length > 0 && (
          <div className="board-tags-field__chips">
            {tags.map((tag) => (
              <span key={tag} className="board-tags-field__chip">
                <span>{formatBoardTag(tag)}</span>
                <button
                  type="button"
                  className="board-tags-field__remove"
                  aria-label={t("boards.removeTag", { tag })}
                  onClick={(event) => {
                    event.stopPropagation();
                    onTagsChange(tags.filter((item) => item !== tag));
                  }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="board-tags-field__input-row">
          <input
            ref={inputRef}
            type="text"
            aria-label={t("boards.tags")}
            placeholder={t("boards.tagsPlaceholder")}
            value={draft}
            onChange={(event) => {
              const value = event.target.value;
              if (value.includes(",")) {
                const parts = value.split(",");
                const remainder = parts.pop() ?? "";
                onTagsChange(normalizeBoardTags([...tags, ...parts]));
                onDraftChange(remainder);
              } else {
                onDraftChange(value);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && hasDraftTag) {
                event.preventDefault();
                commitDraft(draft);
              } else if (event.key === ",") {
                event.preventDefault();
                if (hasDraftTag) {
                  commitDraft(draft);
                }
              } else if (event.key === "Backspace" && !draft && tags.length) {
                event.preventDefault();
                onTagsChange(tags.slice(0, -1));
              }
            }}
          />
          {hasDraftTag && (
            <button
              type="button"
              className="board-tags-field__add"
              aria-label={t("boards.addTag")}
              title={t("boards.addTag")}
              onClick={() => {
                commitDraft(draft);
                inputRef.current?.focus();
              }}
            >
              {PlusIcon}
            </button>
          )}
        </div>
      </div>
      {availableSuggestions.length > 0 && (
        <div className="board-tags-field__suggestions">
          <div className="board-tags-field__suggestions-label">
            {t("boards.tagSuggestions")}
          </div>
          <div className="board-tags-field__suggestion-list">
            {availableSuggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                className="board-tags-field__suggestion"
                onClick={() => onTagsChange(normalizeBoardTags([...tags, tag]))}
              >
                {formatBoardTag(tag)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const ActiveBoardElementsWatcher = ({
  onElementsChange,
}: {
  onElementsChange: () => void;
}) => {
  const elements = useExcalidrawElements();
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    onElementsChange();
  }, [elements, onElementsChange]);
  return null;
};

const BoardPicker = ({
  boards,
  activeId,
  onSelect,
  onCreate,
  onDuplicate,
  onRename,
  onSetTags,
  onDelete,
  onExportAll,
}: BoardMenuProps) => {
  const { t } = useI18n();
  const app = useApp();
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const mobile = useEditorInterface().formFactor === "phone";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [storageRevision, setStorageRevision] = useState(0);
  const [liveElementsRevision, setLiveElementsRevision] = useState(0);
  const bumpLiveElementsRevision = useCallback(
    () => setLiveElementsRevision((value) => value + 1),
    [],
  );
  const [dialog, setDialog] = useState<BoardDialog | null>(null);
  const [name, setName] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [inlineTagBoardId, setInlineTagBoardId] = useState<string | null>(null);
  const [inlineTagDraft, setInlineTagDraft] = useState("");
  const [error, setError] = useState<"storage" | "export" | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const allTags = useMemo(() => getAllBoardTags(boards), [boards]);
  const activeSelectedTags = useMemo(() => {
    if (!selectedTags.length) {
      return selectedTags;
    }
    const available = new Set(allTags.map((tag) => tag.toLocaleLowerCase()));
    return selectedTags.filter((tag) => available.has(tag.toLocaleLowerCase()));
  }, [allTags, selectedTags]);

  useEffect(() => {
    if (activeSelectedTags.length !== selectedTags.length) {
      setSelectedTags(activeSelectedTags);
    }
  }, [activeSelectedTags, selectedTags.length]);

  const showDialog = (action: BoardDialog) => {
    setError(null);
    setInlineTagBoardId(null);
    setInlineTagDraft("");
    setTagDraft("");
    setName(
      action.type === "duplicate"
        ? t("boards.copyName", { name: action.board.name })
        : action.type === "rename"
        ? action.board.name
        : "",
    );
    setTags(
      action.type === "tags" || action.type === "duplicate"
        ? [...(action.board.tags ?? [])]
        : [],
    );
    setDialog(action);
  };
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setSelectedTags([]);
    setDialog(null);
    setTags([]);
    setTagDraft("");
    setInlineTagBoardId(null);
    setInlineTagDraft("");
    setError(null);
  }, []);
  const dismiss = useCallback(() => {
    close();
    trigger.current?.focus();
  }, [close]);
  const picking = open && !dialog;

  useOutsideClick(
    root,
    useCallback(() => {
      if (picking) {
        close();
      }
    }, [close, picking]),
  );

  useEffect(() => {
    if (!picking) {
      return;
    }
    const view = app.ownerWindow;
    const onStorage = (event: StorageEvent) => {
      if (event.key === null) {
        boardSearchIndex.invalidate();
        setStorageRevision((value) => value + 1);
        return;
      }
      const changedBoardId = getChangedBoardId(event.key);
      if (changedBoardId) {
        boardSearchIndex.invalidate(changedBoardId);
        setStorageRevision((value) => value + 1);
        return;
      }
      if (event.key === STORAGE_KEYS.BOARDS) {
        setStorageRevision((value) => value + 1);
      }
    };
    view.addEventListener("storage", onStorage);
    return () => view.removeEventListener("storage", onStorage);
  }, [app, picking]);

  useEffect(() => {
    const menu = root.current;
    if (!picking || !menu) {
      return;
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || menu.querySelector(".board-actions")) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (inlineTagBoardId !== null) {
        setInlineTagBoardId(null);
        setInlineTagDraft("");
      } else if (query && event.target === searchInputRef.current) {
        setQuery("");
      } else {
        dismiss();
      }
    };
    menu.ownerDocument.addEventListener("keydown", onEscape, true);
    return () =>
      menu.ownerDocument.removeEventListener("keydown", onEscape, true);
  }, [dismiss, inlineTagBoardId, picking, query]);

  const cancelDialog = () => {
    setDialog(null);
    setTagDraft("");
    setError(null);
  };

  const submit = (action: BoardDialog) => {
    const nextTags = normalizeBoardTags([...tags, ...tagDraft.split(",")]);
    switch (action.type) {
      case "create":
        return onCreate(name.trim(), nextTags);
      case "tags":
        return onSetTags(action.board.id, nextTags);
      case "duplicate":
        return onDuplicate(action.board.id, name.trim(), nextTags);
      case "rename":
        return onRename(action.board.id, name.trim());
      case "delete":
        return onDelete(action.board.id);
    }
  };

  const titles = {
    create: t("boards.newBoard"),
    tags: t("boards.editTags"),
    duplicate: t("boards.duplicateBoard"),
    rename: t("boards.renameBoard"),
    delete: t("boards.deleteBoard"),
  };
  const confirm = {
    create: t("boards.create"),
    tags: t("boards.save"),
    duplicate: t("labels.duplicateSelection"),
    rename: t("boards.rename"),
    delete: t("boards.delete"),
  };
  const warning = error && (
    <div role="alert" className="board-menu-error">
      {error === "export" ? t("boards.exportError") : t("boards.storageError")}
    </div>
  );
  const disabled =
    dialog?.type === "delete"
      ? boards.length < 2
      : dialog?.type === "tags"
      ? false
      : !name.trim();

  const boardIds = useMemo(() => boards.map(({ id }) => id), [boards]);
  const displayBoards = useMemo(
    () =>
      boards.map((board, index) => ({
        ...board,
        name: board.name || t("boards.defaultName", { number: index + 1 }),
      })),
    [boards, t],
  );
  const syncToken = useMemo(() => {
    if (!picking) {
      return null;
    }
    boardSearchIndex.syncBoards(app.ownerWindow.localStorage, boardIds, {
      activeBoard: {
        id: activeId,
        elements: app.scene.getNonDeletedElements(),
      },
    });
    return { revision: storageRevision, liveRevision: liveElementsRevision };
  }, [activeId, app, boardIds, liveElementsRevision, picking, storageRevision]);

  const results = useMemo(() => {
    if (!picking || !syncToken) {
      return [];
    }
    return boardSearchIndex.search(displayBoards, query, activeSelectedTags);
  }, [activeSelectedTags, displayBoards, picking, query, syncToken]);

  const toggleTagFilter = (tag: string) => {
    const key = tag.toLocaleLowerCase();
    setSelectedTags((current) =>
      current.some((item) => item.toLocaleLowerCase() === key)
        ? current.filter((item) => item.toLocaleLowerCase() !== key)
        : [...current, tag],
    );
  };

  const updateInlineTags = (board: Board, nextTags: string[]) => {
    if (onSetTags(board.id, nextTags)) {
      setError(null);
      return true;
    }
    setError("storage");
    return false;
  };

  const hasInlineDraftTag =
    normalizeBoardTags(inlineTagDraft.split(",")).length > 0;

  const commitInlineTagDraft = (board: Board, closeAfter = false) => {
    const added = normalizeBoardTags(inlineTagDraft.split(","));
    if (added.length > 0) {
      const nextTags = normalizeBoardTags([...(board.tags ?? []), ...added]);
      if (!updateInlineTags(board, nextTags)) {
        return false;
      }
    }
    setInlineTagDraft("");
    if (closeAfter) {
      setInlineTagBoardId(null);
    }
    return true;
  };

  const openInlineTagEditor = (boardId: string) => {
    setError(null);
    setInlineTagBoardId(boardId);
    setInlineTagDraft("");
  };

  const handleExportAll = async () => {
    if (exporting || !boards.length) {
      return;
    }
    setError(null);
    setExporting(true);
    try {
      const options: BoardExportOptions = {
        activeBoard: {
          id: activeId,
          elements: app.scene.getNonDeletedElements(),
          appState: app.state,
          files: app.files,
        },
        getDefaultBoardName: (number) => t("boards.defaultName", { number }),
        ownerDocument: app.ownerDocument,
        ownerWindow: app.ownerWindow,
      };
      const succeeded = onExportAll
        ? await onExportAll(options)
        : await exportAllBoards({
            boards,
            storage: options.ownerWindow.localStorage,
            activeScene: options.activeBoard,
            getDefaultBoardName: options.getDefaultBoardName,
            ownerDocument: options.ownerDocument,
            ownerWindow: options.ownerWindow,
          });
      if (!mountedRef.current) {
        return;
      }
      if (succeeded) {
        dismiss();
      } else {
        setError("export");
      }
    } catch (exportError) {
      console.error(exportError);
      if (mountedRef.current) {
        setError("export");
      }
    } finally {
      if (mountedRef.current) {
        setExporting(false);
      }
    }
  };

  const hasFilters = Boolean(query.trim()) || activeSelectedTags.length > 0;

  return (
    <div
      ref={root}
      className="board-menu"
      onKeyDown={(event) => {
        if (open || event.defaultPrevented) {
          event.stopPropagation();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={`dropdown-menu-button main-menu-trigger board-trigger${
          mobile ? " dropdown-menu-button--mobile" : ""
        }`}
        aria-label={t("boards.title")}
        title={t("boards.title")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? dismiss() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <BoardsIcon />
        {!mobile && <span>{boards.length}</span>}
      </button>
      {picking && (
        <div
          className="dropdown-menu main-menu board-panel"
          role="dialog"
          aria-label={t("boards.title")}
        >
          <ActiveBoardElementsWatcher
            onElementsChange={bumpLiveElementsRevision}
          />
          <Island className="dropdown-menu-container" padding={2}>
            <div className="board-tools">
              <label className="board-search">
                {searchIcon}
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label={t("boards.search")}
                  placeholder={t("boards.search")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <button
                className="board-new"
                type="button"
                aria-label={titles.create}
                title={titles.create}
                onClick={() => showDialog({ type: "create" })}
              >
                {PlusIcon}
                {t("boards.new")}
              </button>
            </div>
            {allTags.length > 0 && (
              <div
                className="board-tag-filters"
                role="group"
                aria-label={t("boards.tags")}
              >
                <button
                  type="button"
                  className="board-tag-filter"
                  aria-pressed={activeSelectedTags.length === 0}
                  onClick={() => setSelectedTags([])}
                >
                  {t("boards.allTags")}
                </button>
                {allTags.map((tag) => {
                  const isSelected = activeSelectedTags.some(
                    (item) =>
                      item.toLocaleLowerCase() === tag.toLocaleLowerCase(),
                  );
                  return (
                    <button
                      key={tag}
                      type="button"
                      className="board-tag-filter"
                      aria-pressed={isSelected}
                      aria-label={t("boards.filterByTag", { tag })}
                      onClick={() => toggleTagFilter(tag)}
                    >
                      {formatBoardTag(tag)}
                    </button>
                  );
                })}
              </div>
            )}
            {warning}
            <ul className="board-list">
              {results.map(({ board, match }) => {
                const active = activeId === board.id;
                const boardTags = board.tags ?? [];
                const isEditingInline = inlineTagBoardId === board.id;
                const visibleBoardTags = isEditingInline
                  ? boardTags
                  : boardTags.slice(0, MAX_VISIBLE_CARD_TAGS);
                const boardTagKeys = isEditingInline
                  ? new Set(boardTags.map((tag) => tag.toLocaleLowerCase()))
                  : null;
                const normalizedInlineDraft = isEditingInline
                  ? normalizeSearchText(normalizeBoardTag(inlineTagDraft))
                  : "";
                const inlineSuggestions = isEditingInline
                  ? allTags.filter((tag) => {
                      if (boardTagKeys?.has(tag.toLocaleLowerCase())) {
                        return false;
                      }
                      return (
                        !normalizedInlineDraft ||
                        normalizeSearchText(tag).includes(normalizedInlineDraft)
                      );
                    })
                  : [];

                return (
                  <li
                    key={board.id}
                    ref={active && !hasFilters ? revealCurrentBoard : undefined}
                    className={
                      [
                        active && "board-current",
                        isEditingInline && "board-editing-tags",
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                  >
                    <div className="board-item-main">
                      <button
                        className="board-select"
                        type="button"
                        title={board.name}
                        aria-label={board.name}
                        aria-current={active || undefined}
                        onClick={() => {
                          if (active || onSelect(board.id)) {
                            dismiss();
                          } else {
                            setError("storage");
                          }
                        }}
                      >
                        <BoardThumbnail boardId={board.id} active={active} />
                        <span className="board-info">
                          <span className="board-name">{board.name}</span>
                          {match?.source === "content" && match.snippet && (
                            <span
                              className="board-match"
                              title={t("boards.matchInBoard")}
                            >
                              {match.snippet.before}
                              <mark>{match.snippet.match}</mark>
                              {match.snippet.after}
                            </span>
                          )}
                        </span>
                        {active && tablerCheckIcon}
                      </button>
                      <BoardActions
                        board={board}
                        canDelete={boards.length > 1}
                        onAction={showDialog}
                      />
                    </div>
                    <div
                      className="board-card-tags"
                      onBlur={
                        isEditingInline
                          ? (event) => {
                              if (
                                !event.currentTarget.contains(
                                  event.relatedTarget as Node | null,
                                )
                              ) {
                                commitInlineTagDraft(board, true);
                              }
                            }
                          : undefined
                      }
                    >
                      <div className="board-tags">
                        {visibleBoardTags.map((tag) => {
                          const removeTagLabel = t("boards.removeTag", { tag });
                          return (
                            <span
                              key={tag}
                              className={`board-tag${
                                isEditingInline ? " board-tag--editable" : ""
                              }`}
                            >
                              <span className="board-tag__label">
                                {formatBoardTag(tag)}
                              </span>
                              <button
                                type="button"
                                className="board-tag__remove"
                                aria-label={removeTagLabel}
                                title={removeTagLabel}
                                onClick={() => {
                                  updateInlineTags(
                                    board,
                                    boardTags.filter((item) => item !== tag),
                                  );
                                  if (isEditingInline) {
                                    inlineInputRef.current?.focus();
                                  }
                                }}
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                        {!isEditingInline && (
                          <>
                            {boardTags.length > MAX_VISIBLE_CARD_TAGS && (
                              <button
                                type="button"
                                className="board-tag board-tag--overflow"
                                title={boardTags.join(", ")}
                                aria-label={t("boards.editTags")}
                                onClick={() => openInlineTagEditor(board.id)}
                              >
                                +{boardTags.length - MAX_VISIBLE_CARD_TAGS}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`board-tag-add${
                                boardTags.length === 0
                                  ? " board-tag-add--empty"
                                  : ""
                              }`}
                              aria-label={t("boards.addTag")}
                              title={t("boards.addTag")}
                              onClick={() => openInlineTagEditor(board.id)}
                            >
                              {PlusIcon}
                              {boardTags.length === 0 && (
                                <span aria-hidden="true">#</span>
                              )}
                            </button>
                          </>
                        )}
                      </div>
                      {isEditingInline && (
                        <>
                          <div className="board-inline-tag-editor">
                            <span
                              className="board-inline-tag-editor__prefix"
                              aria-hidden="true"
                            >
                              #
                            </span>
                            <input
                              ref={inlineInputRef}
                              type="text"
                              autoFocus
                              aria-label={t("boards.addTag")}
                              placeholder={t("boards.tagsPlaceholder")}
                              value={inlineTagDraft}
                              onChange={(event) => {
                                const value = event.target.value;
                                if (value.includes(",")) {
                                  const parts = value.split(",");
                                  const remainder = parts.pop() ?? "";
                                  const added = normalizeBoardTags(parts);
                                  if (added.length > 0) {
                                    const nextTags = normalizeBoardTags([
                                      ...boardTags,
                                      ...added,
                                    ]);
                                    if (updateInlineTags(board, nextTags)) {
                                      setInlineTagDraft(remainder);
                                    }
                                  } else {
                                    setInlineTagDraft(remainder);
                                  }
                                } else {
                                  setInlineTagDraft(value);
                                }
                              }}
                              onKeyDown={(event) => {
                                if (
                                  event.key === "Enter" ||
                                  event.key === ","
                                ) {
                                  event.preventDefault();
                                  if (hasInlineDraftTag) {
                                    commitInlineTagDraft(board);
                                  }
                                } else if (
                                  event.key === "Backspace" &&
                                  !inlineTagDraft &&
                                  boardTags.length > 0
                                ) {
                                  event.preventDefault();
                                  updateInlineTags(
                                    board,
                                    boardTags.slice(0, -1),
                                  );
                                } else if (event.key === "Escape") {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setInlineTagBoardId(null);
                                  setInlineTagDraft("");
                                }
                              }}
                            />
                            {hasInlineDraftTag && (
                              <button
                                type="button"
                                className="board-inline-tag-editor__confirm"
                                aria-label={t("boards.addTag")}
                                title={t("boards.addTag")}
                                onClick={() => {
                                  commitInlineTagDraft(board);
                                  inlineInputRef.current?.focus();
                                }}
                              >
                                {PlusIcon}
                              </button>
                            )}
                          </div>
                          {inlineSuggestions.length > 0 && (
                            <div className="board-inline-tag-suggestions">
                              {inlineSuggestions.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  className="board-inline-tag-suggestion"
                                  onClick={() => {
                                    if (
                                      updateInlineTags(
                                        board,
                                        normalizeBoardTags([...boardTags, tag]),
                                      )
                                    ) {
                                      setInlineTagDraft("");
                                    }
                                    inlineInputRef.current?.focus();
                                  }}
                                >
                                  {formatBoardTag(tag)}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
              {!results.length && (
                <li className="board-empty">{t("search.noMatch")}</li>
              )}
            </ul>
            <div className="board-footer">
              <button
                type="button"
                className="board-export-all"
                disabled={exporting || !boards.length}
                aria-busy={exporting || undefined}
                onClick={handleExportAll}
              >
                {downloadIcon}
                <span>
                  {exporting ? t("boards.exportingAll") : t("boards.exportAll")}
                </span>
              </button>
            </div>
          </Island>
        </div>
      )}
      {dialog && (
        <Dialog
          title={titles[dialog.type]}
          size={420}
          autofocus={dialog.type !== "tags"}
          showCloseButton
          onCloseRequest={cancelDialog}
        >
          <form
            className="board-menu-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (disabled) {
                return;
              }
              if (submit(dialog)) {
                dismiss();
              } else {
                setError("storage");
              }
            }}
          >
            {dialog.type === "delete" ? (
              <div>
                {t("boards.confirmDelete", { name: dialog.board.name })}
              </div>
            ) : dialog.type === "tags" ? (
              <BoardTagsField
                tags={tags}
                draft={tagDraft}
                suggestions={allTags}
                autoFocus
                onTagsChange={setTags}
                onDraftChange={setTagDraft}
              />
            ) : (
              <>
                <label>
                  <TextField
                    fullWidth
                    selectOnRender
                    label={t("boards.name")}
                    value={name}
                    onChange={setName}
                  />
                </label>
                {(dialog.type === "create" || dialog.type === "duplicate") && (
                  <BoardTagsField
                    tags={tags}
                    draft={tagDraft}
                    suggestions={allTags}
                    onTagsChange={setTags}
                    onDraftChange={setTagDraft}
                  />
                )}
              </>
            )}
            {warning}
            <div className="board-menu-actions">
              <DialogActionButton
                label={t("buttons.cancel")}
                onClick={cancelDialog}
              />
              <DialogActionButton
                type="submit"
                label={confirm[dialog.type]}
                disabled={disabled}
                actionType={dialog.type === "delete" ? "danger" : "primary"}
              />
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};
