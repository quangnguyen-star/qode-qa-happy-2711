import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type List } from "@/lib/api";

export const LISTS_KEY = ["lists"] as const;

type Props = { selected: string | null; onSelect: (id: string | null) => void };

export function ListsPanel({ selected, onSelect }: Props) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [sharing, setSharing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: api.listLists });
  const items: List[] = Array.isArray(lists.data) ? lists.data : [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: LISTS_KEY });
  const onError = (err: Error) => setError(err.message);

  const create = useMutation({
    mutationFn: api.createList,
    onSuccess: () => {
      setName("");
      return refresh();
    },
    onError,
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => api.renameList(v.id, v.name),
    onSuccess: () => {
      setRenaming(null);
      return refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: api.deleteList,
    onSuccess: (_d, id) => {
      if (selected === id) onSelect(null);
      queryClient.invalidateQueries({ queryKey: ["todos"] });
      return refresh();
    },
    onError,
  });

  function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("List name is required");
      return;
    }
    create.mutate(trimmed);
  }

  function onRename(e: React.FormEvent, id: string) {
    e.preventDefault();
    setError(null);
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setError("List name is required");
      return;
    }
    rename.mutate({ id, name: trimmed });
  }

  return (
    <nav aria-label="Lists" className="space-y-3">
      <ul className="space-y-1">
        <li>
          <Button
            type="button"
            variant={selected === null ? "outline" : "ghost"}
            size="sm"
            aria-pressed={selected === null}
            onClick={() => onSelect(null)}
          >
            All
          </Button>
        </li>
        {items.map((l) => (
          <li key={l.id} data-testid="list-item" className="flex flex-wrap items-center gap-2">
            {renaming === l.id ? (
              <form onSubmit={(e) => onRename(e, l.id)} className="flex gap-2">
                <Input
                  aria-label={`New name for list "${l.name}"`}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={rename.isPending}>
                  Save
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setRenaming(null)}>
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
                  onClick={() => onSelect(l.id)}
                >
                  {l.name}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Rename list "${l.name}"`}
                  onClick={() => {
                    setRenaming(l.id);
                    setRenameValue(l.name);
                  }}
                >
                  Rename
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="list-share-open"
                  aria-label={`Share list "${l.name}"`}
                  onClick={() => setSharing(sharing === l.id ? null : l.id)}
                >
                  Share
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete list "${l.name}"`}
                  onClick={() => remove.mutate(l.id)}
                >
                  Delete
                </Button>
              </>
            )}
            {sharing === l.id && <ShareDialog list={l} onClose={() => setSharing(null)} />}
          </li>
        ))}
      </ul>
      <form onSubmit={onCreate} className="flex gap-2">
        <Input
          data-testid="new-list-name"
          aria-label="New list name"
          placeholder="New list"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" size="sm" data-testid="new-list-submit" disabled={create.isPending}>
          Create list
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {lists.isError && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {lists.error.message}
        </p>
      )}
    </nav>
  );
}

function ShareDialog({ list, onClose }: { list: List; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sharesKey = ["list-shares", list.id] as const;

  const shares = useQuery({ queryKey: sharesKey, queryFn: () => api.listShares(list.id) });
  const recipients = Array.isArray(shares.data) ? shares.data : [];
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: sharesKey });
    return queryClient.invalidateQueries({ queryKey: LISTS_KEY });
  };

  const add = useMutation({
    mutationFn: (e: string) => api.shareList(list.id, e),
    onSuccess: () => {
      setEmail("");
      return refresh();
    },
    onError: (err: Error) => setError(err.message),
  });
  const unshare = useMutation({
    mutationFn: (userId: string) => api.unshareList(list.id, userId),
    onSuccess: refresh,
    onError: (err: Error) => setError(err.message),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Email is required");
      return;
    }
    add.mutate(trimmed);
  }

  return (
    <div
      role="dialog"
      aria-label={`Share list "${list.name}"`}
      className="w-full space-y-2 rounded-md border border-[var(--color-input)] p-3"
    >
      <form onSubmit={onSubmit} className="flex gap-2">
        <Input
          type="email"
          data-testid="share-email"
          aria-label="Share with email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" size="sm" data-testid="share-submit" disabled={add.isPending}>
          Share
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {recipients.length === 0 ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Not shared with anyone</p>
      ) : (
        <ul className="space-y-1">
          {recipients.map((r) => (
            <li key={r.userId} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{r.email}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="share-remove"
                aria-label={`Stop sharing with ${r.email}`}
                onClick={() => unshare.mutate(r.userId)}
              >
                Stop sharing
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
