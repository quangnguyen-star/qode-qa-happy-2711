import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useConfirmDelete } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { MenuItem, Popover } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { useDismiss } from "@/components/FilterBar";
import { SharePopover } from "@/components/SharePopover";
import { api, type List } from "@/lib/api";
import { useSaveFailed } from "@/lib/use-save-failed";
import "@/pages/list.css";

export const LISTS_KEY = ["lists"] as const;

const NEW_LIST_ERROR_ID = "new-list-error";

type Props = {
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Extra items after New list (a page's own chip). */
  children?: ReactNode;
};

export function ListsPanel({ selected, onSelect, children }: Props) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [sharing, setSharing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const newListRef = useRef<HTMLButtonElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);
  const wasAdding = useRef(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<List | null>(null);
  const { confirmDelete, dialog } = useConfirmDelete();

  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: api.listLists });
  const items: List[] = (Array.isArray(lists.data) ? lists.data : []).filter((l) => !hiddenIds.includes(l.id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: LISTS_KEY });
  const saveFailed = useSaveFailed();
  const onError = (err: Error) => setError(err.message);

  const toast = useToast();
  const create = useMutation({
    mutationFn: api.createList,
    onSuccess: (created, listName) => {
      closeAdd();
      if (created?.id) onSelect(created.id);
      toast.show({ message: `List "${listName}" created`, tone: "success" });
      return refresh();
    },
    onError: (err, listName) => {
      onError(err);
      saveFailed("create the list", () => create.mutate(listName));
    },
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => api.renameList(v.id, v.name),
    onSuccess: () => {
      setRenaming(null);
      return refresh();
    },
    onError: (err, v) => {
      onError(err);
      saveFailed("rename the list", () => rename.mutate(v));
    },
  });
  const undoable = useUndoableDelete({
    label: `List "${deleting?.name ?? ""}"`,
    commit: async () => {
      if (!deleting) return;
      await api.deleteList(deleting.id);
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      void refresh();
    },
    onHide: () => {
      if (!deleting) return;
      if (selected === deleting.id) onSelect(null);
      setHiddenIds((ids) => [...ids, deleting.id]);
    },
    onRestore: () => deleting && setHiddenIds((ids) => ids.filter((id) => id !== deleting.id)),
  });
  useEffect(() => {
    if (!deleting) return;
    undoable.remove();
    setDeleting(null);
  }, [deleting]);

  // The New list input takes focus when it opens, and the New list button gets it back when the form closes.
  useEffect(() => {
    if (adding) nameRef.current?.focus();
    else if (wasAdding.current) newListRef.current?.focus();
    wasAdding.current = adding;
  }, [adding]);

  const closeShare = useCallback(() => setSharing(null), []);

  function openAdd() {
    setError(null);
    setNameError(null);
    setAdding(true);
  }

  function closeAdd() {
    setAdding(false);
    setName("");
    setNameError(null);
    setError(null);
  }

  async function askDelete(list: List) {
    if (await confirmDelete({ label: `List "${list.name}"` })) setDeleting(list);
  }

  function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("List name is required");
      nameRef.current?.focus();
      return;
    }
    if (items.some((l) => l.name.toLowerCase() === trimmed.toLowerCase())) {
      setNameError(`A list named "${trimmed}" already exists`);
      nameRef.current?.focus();
      return;
    }
    setNameError(null);
    create.mutate(trimmed);
  }

  function onRename(e: React.FormEvent, id: string) {
    e.preventDefault();
    setError(null);
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError("List name is required");
      renameRef.current?.focus();
      return;
    }
    setRenameError(null);
    rename.mutate({ id, name: trimmed });
  }

  return (
    <nav aria-label="Lists" data-tour="lists-panel" className="lp">
      <ul className="lp-row">
        <li>
          <Button
            type="button"
            size="sm"
            variant={selected === null ? "primary" : "ghost"}
            selected={selected === null}
            aria-pressed={selected === null}
            data-testid={selected === null ? "list-chip-selected" : undefined}
            onClick={() => onSelect(null)}
          >
            All
          </Button>
        </li>
        {items.map((l) => (
          <li key={l.id} data-testid="list-item">
            {renaming === l.id ? (
              <form onSubmit={(e) => onRename(e, l.id)} noValidate className="lp-form">
                <Field id={`rename-list-${l.id}`} label="List name" error={renameError ?? undefined}>
                  <Input
                    ref={renameRef}
                    sm
                    aria-label={`New name for list "${l.name}"`}
                    value={renameValue}
                    onChange={(e) => {
                      setRenameValue(e.target.value);
                      if (e.target.value.trim()) setRenameError(null);
                    }}
                  />
                </Field>
                <Button type="submit" size="sm" disabled={rename.isPending}>
                  Save
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRenaming(null);
                    setRenameError(null);
                  }}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={selected === l.id ? "primary" : "ghost"}
                  selected={selected === l.id}
                  aria-pressed={selected === l.id}
                  data-testid={selected === l.id ? "list-chip-selected" : undefined}
                  onClick={() => onSelect(l.id)}
                >
                  {l.name}
                </Button>
                <ListMenu
                  list={l}
                  onRename={() => {
                    setRenaming(l.id);
                    setRenameValue(l.name);
                    setRenameError(null);
                  }}
                  onShare={() => setSharing(sharing === l.id ? null : l.id)}
                  onDelete={() => askDelete(l)}
                />
                {sharing === l.id && <SharePopover list={l} onClose={closeShare} />}
              </>
            )}
          </li>
        ))}
        <li>
          {adding ? (
            <form onSubmit={onCreate} noValidate className="lp-new">
              <Input
                ref={nameRef}
                sm
                className="w-40"
                data-testid="new-list-name"
                aria-label="New list name"
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? NEW_LIST_ERROR_ID : undefined}
                placeholder="List name"
                value={name}
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  e.stopPropagation();
                  closeAdd();
                }}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                  if (e.target.value.trim()) setNameError(null);
                }}
              />
              <Button type="submit" size="sm" data-testid="new-list-submit" disabled={create.isPending}>
                Create
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={closeAdd}>
                Cancel
              </Button>
            </form>
          ) : (
            <Button ref={newListRef} type="button" variant="ghost" size="sm" onClick={openAdd}>
              <Icon name="add" size={14} />
              New list
            </Button>
          )}
        </li>
        {children && <li>{children}</li>}
      </ul>
      {lists.isLoading && <Skeleton className="h-8 w-48" />}
      {nameError && (
        <p id={NEW_LIST_ERROR_ID} className="err">
          {nameError}
        </p>
      )}
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      {lists.isError && (
        <ErrorNotice
          message="We could not load your lists. Check your connection and try again."
          retry={() => void lists.refetch()}
        />
      )}
      {dialog}
    </nav>
  );
}

// Rename, Share and Delete for one list behind a single toggle; Delete is drawn in the destructive colour. The popover
// is absolute inside the list's item, so it opens under the list's name.
function ListMenu({
  list,
  onRename,
  onShare,
  onDelete,
}: {
  list: List;
  onRename: () => void;
  onShare: () => void;
  /** Resolves once the delete was confirmed or cancelled. */
  onDelete: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  // display: contents, so the popover still anchors to the list's item while a press on the toggle or the menu is "inside".
  const ref = useDismiss(open, () => setOpen(false));
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  // The menu item that asked is gone by the time the dialog closes, so the toggle takes the focus back.
  const pickDelete = async () => {
    setOpen(false);
    await onDelete();
    toggleRef.current?.focus();
  };

  const menuItems = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (open) menuItems()[0]?.focus();
  }, [open]);

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = menuItems();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (e.key === "ArrowDown") move(at + 1);
    else if (e.key === "ArrowUp") move(at - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(items.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.stopPropagation();
      setOpen(false);
      if (e.key === "Escape") toggleRef.current?.focus();
    }
  }
  return (
    <div ref={ref} className="contents">
      <Button
        ref={toggleRef}
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-expanded={open}
        aria-haspopup="menu"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-label={`Actions for list "${list.name}"`}
        title="More"
        data-testid={`list-menu-toggle-${list.id}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="more_horiz" size={16} />
      </Button>
      {open && (
        <Popover
          role="menu"
          aria-label={`Actions for list "${list.name}"`}
          onKeyDown={onMenuKeyDown}
          data-testid="list-menu"
          className="lp-menu"
        >
          <MenuItem
            role="menuitem"
            tabIndex={-1}
            aria-label={`Rename list "${list.name}"`}
            onClick={pick(onRename)}
          >
            <Icon name="edit" size={15} />
            Rename
          </MenuItem>
          <MenuItem
            role="menuitem"
            tabIndex={-1}
            data-testid="list-share-open"
            aria-label={`Share list "${list.name}"`}
            onClick={pick(onShare)}
          >
            <Icon name="share" size={15} />
            Share
          </MenuItem>
          <MenuItem
            role="menuitem"
            tabIndex={-1}
            danger
            data-testid="list-menu-delete"
            aria-label={`Delete list "${list.name}"`}
            onClick={() => void pickDelete()}
          >
            <Icon name="delete" size={15} />
            Delete
          </MenuItem>
        </Popover>
      )}
    </div>
  );
}
