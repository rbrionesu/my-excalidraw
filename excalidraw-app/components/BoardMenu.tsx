import { useEditorInterface } from "@excalidraw/excalidraw/components/App.context";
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
  pencilIcon,
  searchIcon,
  tablerCheckIcon,
} from "@excalidraw/excalidraw/components/icons";
import { Region, useI18n } from "@excalidraw/excalidraw/index";
import { useOutsideClick } from "@excalidraw/excalidraw/hooks/useOutsideClick";
import React, { useCallback, useEffect, useRef, useState } from "react";

import { BoardThumbnail } from "./BoardThumbnail";

import "./BoardMenu.scss";

import type { Board } from "../data/boards";

export type BoardMenuProps = {
  boards: readonly Board[];
  activeId: string;
  onSelect: (id: string) => boolean;
  onCreate: (name: string) => boolean;
  onDuplicate: (id: string, name: string) => boolean;
  onRename: (id: string, name: string) => boolean;
  onDelete: (id: string) => boolean;
};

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

export const BoardMenu = (props: BoardMenuProps) => (
  <Region area="top-left">
    <Region.Item order={10}>
      <BoardPicker key={props.activeId} {...props} />
    </Region.Item>
  </Region>
);

type BoardOperation = "duplicate" | "rename" | "delete";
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

const BoardPicker = ({
  boards,
  activeId,
  onSelect,
  onCreate,
  onDuplicate,
  onRename,
  onDelete,
}: BoardMenuProps) => {
  const { t } = useI18n();
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const mobile = useEditorInterface().formFactor === "phone";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<BoardDialog | null>(null);
  const [name, setName] = useState("");
  const [failed, setFailed] = useState(false);

  const showDialog = (action: BoardDialog) => {
    setFailed(false);
    setName(
      action.type === "duplicate"
        ? t("boards.copyName", { name: action.board.name })
        : action.type === "rename"
        ? action.board.name
        : "",
    );
    setDialog(action);
  };
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setDialog(null);
    setFailed(false);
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
      if (query && event.target === menu.querySelector("input")) {
        setQuery("");
      } else {
        dismiss();
      }
    };
    menu.ownerDocument.addEventListener("keydown", onEscape, true);
    return () =>
      menu.ownerDocument.removeEventListener("keydown", onEscape, true);
  }, [dismiss, picking, query]);
  const cancelDialog = () => {
    setDialog(null);
    setFailed(false);
  };
  const submit = (action: BoardDialog) => {
    switch (action.type) {
      case "create":
        return onCreate(name.trim());
      case "duplicate":
        return onDuplicate(action.board.id, name.trim());
      case "rename":
        return onRename(action.board.id, name.trim());
      case "delete":
        return onDelete(action.board.id);
    }
  };
  const titles = {
    create: t("boards.newBoard"),
    duplicate: t("boards.duplicateBoard"),
    rename: t("boards.renameBoard"),
    delete: t("boards.deleteBoard"),
  };
  const confirm = {
    create: t("boards.create"),
    duplicate: t("labels.duplicateSelection"),
    rename: t("boards.rename"),
    delete: t("boards.delete"),
  };
  const warning = failed && (
    <div role="alert" className="board-menu-error">
      {t("boards.storageError")}
    </div>
  );
  const disabled = dialog?.type === "delete" ? boards.length < 2 : !name.trim();
  const search = query.trim().toLocaleLowerCase();
  const results = picking
    ? boards
        .map(({ id, name }, index) => ({
          id,
          name: name || t("boards.defaultName", { number: index + 1 }),
        }))
        .filter((board) => board.name.toLocaleLowerCase().includes(search))
    : [];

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
          <Island className="dropdown-menu-container" padding={2}>
            <div className="board-tools">
              <label className="board-search">
                {searchIcon}
                <input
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
            {warning}
            <ul className="board-list">
              {results.map((board) => {
                const active = activeId === board.id;
                return (
                  <li
                    key={board.id}
                    ref={active && !search ? revealCurrentBoard : undefined}
                    className={active ? "board-current" : undefined}
                  >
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
                          setFailed(true);
                        }
                      }}
                    >
                      <BoardThumbnail boardId={board.id} active={active} />
                      <span className="board-name">{board.name}</span>
                      {active && tablerCheckIcon}
                    </button>
                    <BoardActions
                      board={board}
                      canDelete={boards.length > 1}
                      onAction={showDialog}
                    />
                  </li>
                );
              })}
              {!results.length && (
                <li className="board-empty">{t("search.noMatch")}</li>
              )}
            </ul>
          </Island>
        </div>
      )}
      {dialog && (
        <Dialog
          title={titles[dialog.type]}
          size={420}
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
                setFailed(true);
              }
            }}
          >
            {dialog.type === "delete" ? (
              <div>
                {t("boards.confirmDelete", { name: dialog.board.name })}
              </div>
            ) : (
              <label>
                <TextField
                  fullWidth
                  selectOnRender
                  label={t("boards.name")}
                  value={name}
                  onChange={setName}
                />
              </label>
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
