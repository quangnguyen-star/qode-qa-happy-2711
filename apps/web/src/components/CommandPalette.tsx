import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";

import { useAppearance } from "@/hooks/useAppearance";
import { api } from "@/lib/api";
import { MODES, PRESETS, STYLES, type ModePref, type Style } from "@/lib/appearance";
import { THEMES } from "@/lib/wallpapers";
import { openNewTodo } from "@/lib/newTodo";
import { PALETTE_EVENT, takePendingPaletteQuery } from "@/lib/useShortcuts";

const MODE_LABELS: Record<ModePref, string> = { dark: "Dark", light: "Light", auto: "Auto" };

interface Item {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

const STYLE_LABELS: Record<Style, string> = { solid: "Solid", glass: "Glass", material: "Material", terminal: "Terminal" };
const MAX_TODO_RESULTS = 8;

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [location, navigate] = useLocation();
  const { appearance, setStyle, setWallpaper, setMode, setTheme, setBlur } = useAppearance();
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const listId = useId();

  const show = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery(takePendingPaletteQuery());
    setActive(0);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    const el = returnFocus.current;
    returnFocus.current = null;
    // A command may have moved focus on (New todo opens a dialog); only hand it back when it was left on the page.
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) el?.focus?.();
    });
  }, []);

  useEffect(() => {
    window.addEventListener(PALETTE_EVENT, show);
    return () => window.removeEventListener(PALETTE_EVENT, show);
  }, [show]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const isCommand = query.startsWith(">");
  const term = (isCommand ? query.slice(1) : query).trim();

  const todos = useQuery({
    queryKey: ["palette-todos", term],
    queryFn: () => api.listTodos({ q: term }),
    enabled: open && !isCommand && term !== "",
  });

  const commands = useMemo<Item[]>(() => {
    const goto = (path: string) => () => navigate(path);
    return [
      { id: "new-todo", label: "New todo", run: openNewTodo },
      { id: "go-board", label: "Go to Board", run: goto("/board") },
      { id: "go-timeline", label: "Go to Timeline", run: goto("/timeline") },
      { id: "go-progress", label: "Go to Progress", run: goto("/progress") },
      {
        id: "filter-overdue",
        label: "Filter: Overdue",
        run: () => {
          if (location === "/") window.location.assign("/?due=overdue");
          else navigate("/?due=overdue");
        },
      },
      ...STYLES.map<Item>((s) => ({
        id: `style-${s}`,
        label: `Switch style: ${STYLE_LABELS[s]}`,
        hint: appearance.style === s ? "Current" : undefined,
        run: () => setStyle(s),
      })),
      ...THEMES.map<Item>((t) => ({
        id: `theme-${t.key}`,
        label: `Theme: ${t.name}`,
        hint: appearance.theme === t.key ? "Current" : undefined,
        run: () => setTheme(t.key),
      })),
      ...MODES.map<Item>((m) => ({
        id: `mode-${m}`,
        label: `Mode: ${MODE_LABELS[m]}`,
        hint: appearance.mode === m ? "Current" : undefined,
        run: () => setMode(m),
      })),
      {
        id: "wallpaper",
        label: "Change wallpaper",
        run: () => {
          const at = PRESETS.findIndex((p) => p === appearance.wallpaper);
          setWallpaper(PRESETS[(at + 1) % PRESETS.length]);
        },
      },
      {
        id: "blur",
        label: "Toggle blur",
        hint: appearance.blur ? "On" : "Off",
        run: () => setBlur(!appearance.blur),
      },
    ];
  }, [navigate, location, appearance, setStyle, setWallpaper, setMode, setTheme, setBlur]);

  const items = useMemo<Item[]>(() => {
    if (isCommand) {
      const needle = term.toLowerCase();
      return commands.filter((c) => c.label.toLowerCase().includes(needle));
    }
    return (todos.data ?? []).slice(0, MAX_TODO_RESULTS).map((t) => ({
      id: `todo-${t.id}`,
      label: t.title,
      run: () => navigate(`/?todo=${encodeURIComponent(t.id)}`),
    }));
  }, [isCommand, term, commands, todos.data, navigate]);

  useEffect(() => {
    setActive(0);
  }, [query, items.length]);

  if (!open) return null;

  const runItem = (item: Item | undefined) => {
    if (!item) return;
    close();
    item.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length) setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length) setActive((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      runItem(items[active]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      inputRef.current?.focus();
    }
  };

  let empty: string | null = null;
  if (items.length === 0) {
    if (isCommand) empty = "No matching commands.";
    else if (term === "") empty = "Type to search todos, or start with > for commands.";
    else if (todos.isError) empty = "Could not search todos.";
    else if (todos.isFetching) empty = "Searching...";
    else empty = "No matching todos.";
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[15vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={onKeyDown}
        className="w-full max-w-lg overflow-hidden rounded-lg border border-[var(--color-input)] bg-[var(--color-background)] shadow-lg"
      >
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items[active] ? `${listId}-${items[active].id}` : undefined}
          aria-label="Search todos or type > for commands"
          data-testid="command-palette-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search todos, or type > for commands"
          className="w-full border-b border-[var(--color-input)] bg-transparent px-4 py-3 text-sm outline-none"
        />
        <ul id={listId} role="listbox" aria-label="Results" className="max-h-72 overflow-y-auto p-1">
          {items.map((item, i) => (
            <li
              key={item.id}
              id={`${listId}-${item.id}`}
              role="option"
              aria-selected={i === active}
              data-testid={`palette-item-${item.id}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runItem(item)}
              className={`flex cursor-pointer items-center justify-between rounded px-3 py-2 text-sm ${
                i === active ? "bg-[var(--color-accent)] text-[var(--color-accent-foreground)]" : ""
              }`}
            >
              <span className="truncate">{item.label}</span>
              {item.hint && <span className="text-xs text-[var(--color-muted-foreground)]">{item.hint}</span>}
            </li>
          ))}
        </ul>
        {empty && <p className="px-4 py-3 text-sm text-[var(--color-muted-foreground)]">{empty}</p>}
      </div>
    </div>
  );
}
