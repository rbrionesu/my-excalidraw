import { Dialog } from "@excalidraw/excalidraw/components/Dialog";
import DialogActionButton from "@excalidraw/excalidraw/components/DialogActionButton";
import { TextField } from "@excalidraw/excalidraw/components/TextField";
import DropdownMenu from "@excalidraw/excalidraw/components/dropdownMenu/DropdownMenu";
import {
  DuplicateIcon,
  PlusIcon,
  TrashIcon,
  pencilIcon,
  tablerCheckIcon,
} from "@excalidraw/excalidraw/components/icons";
import { Region, useI18n } from "@excalidraw/excalidraw/index";
import React, { useRef, useState } from "react";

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

export const BoardMenu = (props: BoardMenuProps) => (
  <Region area="top-left">
    <Region.Item order={10}>
      <BoardDropdown key={props.activeId} {...props} />
    </Region.Item>
  </Region>
);

const BoardDropdown = ({
  boards,
  activeId,
  onSelect,
  onCreate,
  onDuplicate,
  onRename,
  onDelete,
}: BoardMenuProps) => {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [failed, setFailed] = useState(false);
  const names = boards.map(
    ({ name }, index) => name || t("boards.defaultName", { number: index + 1 }),
  );
  const activeName = names[boards.findIndex(({ id }) => id === activeId)];
  const actions = {
    create: {
      title: t("boards.newBoard"),
      icon: PlusIcon,
      initialName: "",
      confirm: t("boards.create"),
      submit: onCreate,
    },
    duplicate: {
      title: t("boards.duplicateBoard"),
      icon: DuplicateIcon,
      initialName: t("boards.copyName", { name: activeName }),
      confirm: t("labels.duplicateSelection"),
      submit: (value: string) => onDuplicate(activeId, value),
    },
    rename: {
      title: t("boards.renameBoard"),
      icon: pencilIcon,
      initialName: activeName,
      confirm: t("boards.rename"),
      submit: (value: string) => onRename(activeId, value),
    },
    delete: {
      title: t("boards.deleteBoard"),
      icon: TrashIcon,
      initialName: "",
      confirm: t("labels.delete"),
      submit: () => onDelete(activeId),
    },
  };
  const [action, setAction] = useState<keyof typeof actions | null>(null);
  const close = () => {
    setOpen(false);
    setAction(null);
    setFailed(false);
  };
  const dismiss = () => {
    close();
    root.current?.querySelector("button")?.focus();
  };
  const warning = failed && (
    <div role="alert" className="board-menu-error">
      {t("boards.storageError")}
    </div>
  );
  const disabled = action === "delete" ? boards.length < 2 : !name.trim();

  return (
    <div
      ref={root}
      className="board-menu"
      onKeyDown={(event) => {
        if (open || action || event.defaultPrevented) {
          event.stopPropagation();
        }
      }}
    >
      <DropdownMenu open={open}>
        <DropdownMenu.Trigger
          className="main-menu-trigger"
          aria-label={t("boards.title")}
          title={t("boards.title")}
          onToggle={() => (open ? close() : setOpen(true))}
          onKeyDown={(event) => {
            if (["Enter", " ", "ArrowDown"].includes(event.key)) {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
            <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
            <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
            <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
          </svg>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          align="start"
          className="main-menu board-menu-content"
          collisionPadding={8}
          onClickOutside={close}
        >
          <div className="board-menu-list">
            {boards.map(({ id }, index) => (
              <DropdownMenu.Item
                key={id}
                selected={id === activeId}
                aria-current={id === activeId || undefined}
                title={names[index]}
                icon={id === activeId ? tablerCheckIcon : <span />}
                onSelect={() => {
                  if (id === activeId || onSelect(id)) {
                    dismiss();
                  } else {
                    setFailed(true);
                  }
                }}
              >
                {names[index]}
              </DropdownMenu.Item>
            ))}
          </div>
          {warning}
          <DropdownMenu.Separator />
          {(Object.keys(actions) as (keyof typeof actions)[]).map((key) => (
            <DropdownMenu.Item
              key={key}
              icon={actions[key].icon}
              disabled={key === "delete" && boards.length < 2}
              onSelect={() => {
                close();
                setName(actions[key].initialName);
                setAction(key);
              }}
            >
              {actions[key].title}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu>
      {action && (
        <Dialog
          title={actions[action].title}
          size={420}
          showCloseButton
          onCloseRequest={dismiss}
        >
          <form
            className="board-menu-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (disabled) {
                return;
              }
              if (actions[action].submit(name.trim())) {
                dismiss();
              } else {
                setFailed(true);
              }
            }}
          >
            {action === "delete" ? (
              <div>{t("boards.confirmDelete", { name: activeName })}</div>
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
                onClick={dismiss}
              />
              <DialogActionButton
                type="submit"
                label={actions[action].confirm}
                disabled={disabled}
                actionType={action === "delete" ? "danger" : "primary"}
              />
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};
