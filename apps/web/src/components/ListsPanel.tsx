import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { useDismiss } from "@/components/FilterBar";
import { SharePopover } from "@/components/SharePopover";
import { api, type List } from "@/lib/api";
import { useSaveFailed } from "@/lib/use-save-failed";

export const LISTS_KEY = ["lists"] as const;

type Props = { selected: string | null; onSelect: (id: string | null) => void };

export function ListsPanel({ selected, onSelect }: Props) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [sharing, setSharing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<List | null>(null);

  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: api.listLists });
  const items: List[] = (Array.isArray(lists.data) ? lists.data : []).filter((l) => !hiddenIds.includes(l.id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: LISTS_KEY });
  const saveFailed = useSaveFailed();
  const onError = (err: Error) => setError(err.message);

  const create = useMutation({
    mutationFn: api.createList,
    onSuccess: () => {
      setName("");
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

  const closeShare = useCallback(() => setSharing(null), []);

  function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("List name is required");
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
    <nav aria-label="Lists" data-tour="lists-panel" className="space-y-3">
      <ul className="flex flex-wrap items-center gap-2">
        <li>
          <Button
            type="button"
            variant={selected === null ? "outline" : "ghost"}
            size="sm"
            aria-pressed={selected === null}
            data-testid={selected === null ? "list-chip-selected" : undefined}
            className={selected === null ? "border-[var(--color-primary)] font-semibold" : ""}
            onClick={() => onSelect(null)}
          >
            All
          </Button>
        </li>
        {items.map((l) => (
          <li key={l.id} data-testid="list-item" className="relative flex flex-wrap items-center gap-2">
            {renaming === l.id ? (
              <form onSubmit={(e) => onRename(e, l.id)} noValidate className="flex flex-wrap items-end gap-2">
                <Field id={`rename-list-${l.id}`} label="List name" error={renameError ?? undefined}>
                  <Input
                    ref={renameRef}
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
                <Button type="button" variant="ghost" size="sm" onClick={() => {
                    setRenaming(null);
                    setRenameError(null);
                  }}>
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <Button
                  type="button"
                  variant={selected === l.id ? "outline" : "ghost"}
                  size="sm"
                  aria-pressed={selected === l.id}
                  data-testid={selected === l.id ? "list-chip-selected" : undefined}
                  className={selected === l.id ? "border-[var(--color-primary)] font-semibold" : ""}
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
                  onDelete={() => setDeleting(l)}
                />
              </>
            )}
            {sharing === l.id && <SharePopover list={l} onClose={closeShare} />}
          </li>
        ))}
      </ul>
      {lists.isLoading && <Skeleton className="h-8 w-48" />}
      <form onSubmit={onCreate} noValidate className="flex flex-wrap items-end gap-2">
        <Field id="new-list-name" label="New list" error={nameError ?? undefined}>
          <Input
            ref={nameRef}
            data-testid="new-list-name"
            aria-label="New list name"
            placeholder="New list"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (e.target.value.trim()) setNameError(null);
            }}
          />
        </Field>
        <Button type="submit" size="sm" variant="secondary" data-testid="new-list-submit" disabled={create.isPending}>
          Create list
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {lists.isError && (
        <ErrorNotice
          message="We could not load your lists. Check your connection and try again."
          retry={() => void lists.refetch()}
        />
      )}
    </nav>
  );
}

// Rename, Share and Delete for one list behind a single toggle; Delete is styled as danger.
function ListMenu({
  list,
  onRename,
  onShare,
  onDelete,
}: {
  list: List;
  onRename: () => void;
  onShare: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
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
    <div ref={ref} className="relative">
      <Button
        ref={toggleRef}
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-haspopup="menu"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-label={`Actions for list "${list.name}"`}
        data-testid={`list-menu-toggle-${list.id}`}
        onClick={() => setOpen((v) => !v)}
      >
        More
      </Button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions for list "${list.name}"`}
          onKeyDown={onMenuKeyDown}
          data-testid="list-menu"
          className="absolute left-0 z-20 mt-1 flex w-36 flex-col gap-1 rounded-md border border-[var(--color-input)] bg-[var(--color-background)] p-1 shadow-md"
        >
          <Button
            type="button"
            role="menuitem"
            tabIndex={-1}
            variant="ghost"
            size="sm"
            className="justify-start"
            aria-label={`Rename list "${list.name}"`}
            onClick={pick(onRename)}
          >
            Rename
          </Button>
          <Button
            type="button"
            role="menuitem"
            tabIndex={-1}
            variant="ghost"
            size="sm"
            className="justify-start"
            data-testid="list-share-open"
            aria-label={`Share list "${list.name}"`}
            onClick={pick(onShare)}
          >
            Share
          </Button>
          <Button
            type="button"
            role="menuitem"
            tabIndex={-1}
            variant="destructive"
            size="sm"
            className="justify-start"
            data-testid="list-menu-delete"
            aria-label={`Delete list "${list.name}"`}
            onClick={pick(onDelete)}
          >
            Delete
          </Button>
        </div>
      )}
    </div>
  );
}
