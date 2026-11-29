import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";

import { Modal } from "@/components/ui/modal";
import { useAppearance } from "@/hooks/useAppearance";
import { api } from "@/lib/api";
import { MODES, PRESETS, STYLES, type ModePref, type Style } from "@/lib/appearance";
import { openNewTodo } from "@/lib/newTodo";
import { THEMES } from "@/lib/wallpapers";
import { PALETTE_EVENT, takePendingPaletteQuery } from "@/lib/useShortcuts";
import "./palette.css";

const MODE_LABELS: Record<ModePref, string> = { dark: "Dark", light: "Light", auto: "Auto" };

interface Item {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

const STYLE_LABELS: Record<Style, string> = { solid: "Solid", glass: "Glass", material: "Material", terminal: "Terminal" };
const MAX_TODO_RESULTS = 8;
// Ctrl+K opens over anything, so the palette sits above the confirm dialog and the image viewer (both 50) as well as
// the tour card (35) and the todo panel (21); Modal's own default of 30 is the design's and would hide it behind them.
const PALETTE_Z = 60;

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [location, navigate] = useLocation();
  const { appearance, setStyle, setWallpaper, setMode, setTheme, setBlur } = useAppearance();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const show = useCallback(() => {
    setQuery(takePendingPaletteQuery());
    setActive(0);
    setOpen(true);
  }, []);

  // Modal puts focus back on whatever held it when the palette opened.
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    window.addEventListener(PALETTE_EVENT, show);
    return () => window.removeEventListener(PALETTE_EVENT, show);
  }, [show]);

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

  // Esc and Tab belong to Modal: it closes on Esc and keeps focus on the input.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length) setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length) setActive((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      runItem(items[active]);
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
    <Modal variant="palette" label="Command palette" initialFocus={inputRef} zIndex={PALETTE_Z} onClose={close}>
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
        onKeyDown={onKeyDown}
        placeholder="Search todos, or type > for commands"
        className="inp pal-input"
      />
      <ul id={listId} role="listbox" aria-label="Results" className="pal-list">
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
            className={i === active ? "mi on" : "mi"}
          >
            <span className="pal-label">{item.label}</span>
            {item.hint && <span className="pal-hint">{item.hint}</span>}
          </li>
        ))}
      </ul>
      {empty && <p className="pal-empty">{empty}</p>}
    </Modal>
  );
}
