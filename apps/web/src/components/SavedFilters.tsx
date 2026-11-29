import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirmDelete } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Popover } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { useSaveFailed } from "@/lib/use-save-failed";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { useDismiss } from "@/components/FilterBar";
import { api, type SavedFilter, type SavedFilterInput } from "@/lib/api";
import { cn } from "@/lib/utils";
import "@/pages/list.css";

export const SAVED_FILTERS_KEY = ["saved-filters"] as const;
const NAME_MAX = 60;

function messageOf(err: Error): string {
  const status = (err as { status?: number }).status;
  return status === 409 ? "A saved filter with that name already exists" : err.message;
}

export function SavedFilters({
  current,
  onApply,
  compact = false,
}: {
  current: SavedFilterInput;
  onApply: (filter: SavedFilter) => void;
  /** An icon button whose popover opens to the left (the older List header). */
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const { confirmDelete, dialog } = useConfirmDelete();
  // Dismissal pauses while the confirm dialog is open, so pressing its buttons or Esc leaves this popover alone.
  const wrapRef = useDismiss(open && dialog === null, () => setOpen(false));
  const [selectedId, setSelectedId] = useState("");
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<SavedFilter | null>(null);
  const query = useQuery({ queryKey: SAVED_FILTERS_KEY, queryFn: api.listSavedFilters });
  const filters = (Array.isArray(query.data) ? query.data : []).filter((f) => !hiddenIds.includes(f.id));
  const selected = filters.find((f) => f.id === selectedId) ?? null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: SAVED_FILTERS_KEY });
  const toast = useToast();
  const saveFailed = useSaveFailed();
  const onError = (err: Error) => setError(messageOf(err));

  const save = useMutation({
    mutationFn: (input: SavedFilterInput) => api.createSavedFilter(input),
    onSuccess: (created) => {
      setName("");
      setNaming(false);
      setSelectedId(created?.id ?? "");
      toast.show({ message: "Filter saved", tone: "success" });
      return refresh();
    },
    onError: (err, input) => {
      onError(err);
      saveFailed("save the filter", () => save.mutate(input));
    },
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => api.renameSavedFilter(v.id, v.name),
    onSuccess: () => {
      setRenameDraft(null);
      return refresh();
    },
    onError: (err, v) => {
      onError(err);
      saveFailed("rename the filter", () => rename.mutate(v));
    },
  });
  const undoable = useUndoableDelete({
    label: `Saved filter "${deleting?.name ?? ""}"`,
    commit: async () => {
      if (!deleting) return;
      await api.deleteSavedFilter(deleting.id);
      void refresh();
    },
    onHide: () => {
      if (!deleting) return;
      setSelectedId("");
      setRenameDraft(null);
      setHiddenIds((ids) => [...ids, deleting.id]);
    },
    onRestore: () => deleting && setHiddenIds((ids) => ids.filter((id) => id !== deleting.id)),
  });
  useEffect(() => {
    if (!deleting) return;
    undoable.remove();
    setDeleting(null);
  }, [deleting]);

  const nameInvalid = `Name must be 1-${NAME_MAX} characters`;
  const nameOk = (raw: string) => raw.trim().length >= 1 && raw.trim().length <= NAME_MAX;

  async function askDelete(f: SavedFilter) {
    if (await confirmDelete({ label: `Saved filter "${f.name}"` })) setDeleting(f);
  }

  function pick(id: string) {
    setSelectedId(id);
    setRenameDraft(null);
    setError(null);
    setRenameError(null);
    const f = filters.find((x) => x.id === id);
    if (f) onApply(f);
  }

  return (
    <div ref={wrapRef} className="fb-anchor" data-testid="saved-filters">
      {compact ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          data-testid="saved-menu-toggle"
          aria-label="Saved"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Bookmark aria-hidden="true" size={16} />
        </Button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="saved-menu-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          Saved
        </Button>
      )}
      {open && (
        <Popover pad role="group" aria-label="Saved filters" className={cn("fb-pop fb-saved", compact && "fb-pop-end")}>
          <label htmlFor="saved-filter-pick" className="sr-only">
            Saved filters
          </label>
          <select
            id="saved-filter-pick"
            data-testid="saved-filter-pick"
            className="inp sm"
            value={selectedId}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">Choose a saved filter</option>
            {filters.map((f) => (
              <option key={f.id} value={f.id} data-testid={`saved-filter-option-${f.id}`}>
                {f.name}
              </option>
            ))}
          </select>
          {selected && (
            <div className="fb-saved-row">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="del"
                title="Delete"
                data-testid={`saved-filter-delete-${selected.id}`}
                aria-label={`Delete saved filter "${selected.name}"`}
                onClick={() => void askDelete(selected)}
              >
                <Icon name="delete" size={16} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid={`saved-filter-rename-${selected.id}`}
                aria-label={`Rename saved filter "${selected.name}"`}
                onClick={() => setRenameDraft(renameDraft === null ? selected.name : null)}
              >
                Rename
              </Button>
            </div>
          )}
          {selected && renameDraft !== null && (
            <form
              className="fb-form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                if (!nameOk(renameDraft)) {
                  setRenameError(nameInvalid);
                  renameRef.current?.focus();
                  return;
                }
                setRenameError(null);
                rename.mutate({ id: selected.id, name: renameDraft.trim() });
              }}
            >
              <Field id="saved-filter-rename-field" label="Rename to" error={renameError ?? undefined}>
                <Input
                  ref={renameRef}
                  sm
                  aria-label="New saved filter name"
                  data-testid="saved-filter-rename-input"
                  maxLength={NAME_MAX}
                  value={renameDraft}
                  onChange={(e) => {
                    setRenameDraft(e.target.value);
                    if (nameOk(e.target.value)) setRenameError(null);
                  }}
                />
              </Field>
              <Button type="submit" size="sm" data-testid="saved-filter-rename-save" disabled={rename.isPending}>
                Save name
              </Button>
            </form>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="saved-filter-start-save"
            aria-expanded={naming}
            onClick={() => setNaming((v) => !v)}
          >
            Save current filters
          </Button>
          {naming && (
            <form
              className="fb-form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                if (!nameOk(name)) {
                  setNameError(nameInvalid);
                  nameRef.current?.focus();
                  return;
                }
                setNameError(null);
                save.mutate({ ...current, name: name.trim() });
              }}
            >
              <Field id="saved-filter-name" label="Saved filter name" error={nameError ?? undefined}>
                <Input
                  ref={nameRef}
                  sm
                  autoFocus
                  data-testid="saved-filter-name"
                  maxLength={NAME_MAX}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameOk(e.target.value)) setNameError(null);
                  }}
                />
              </Field>
              <Button type="submit" size="sm" data-testid="saved-filter-save" disabled={save.isPending}>
                Save filter
              </Button>
            </form>
          )}
          {query.isError && (
            <ErrorNotice
              message="We could not load your saved filters. Check your connection and try again."
              retry={() => void query.refetch()}
            />
          )}
          {error && (
            <p role="alert" data-testid="saved-filter-error" className="err">
              {error}
            </p>
          )}
        </Popover>
      )}
      {dialog}
    </div>
  );
}
