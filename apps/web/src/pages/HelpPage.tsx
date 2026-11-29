import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Switch } from "@/components/ui/switch";
import { requestTour } from "@/lib/tour";
import { useShortcutsEnabled } from "@/lib/useShortcuts";
import "./help.css";

interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

// The topics and their copy are the design's HELP list (docs/design/whole-app/Main.dc.html, D:1061). The id is the
// article's testid suffix: `help-<id>`.
const TOPICS: HelpTopic[] = [
  {
    id: "todos",
    title: "Todos",
    summary: "Todos are the tasks on your List.",
    steps: [
      "Press N or New todo to open the form.",
      "Tick a todo to mark it done, or click it for details.",
      "Delete a todo, then Undo within a few seconds.",
    ],
  },
  {
    id: "lists-sharing",
    title: "Lists and sharing",
    summary: "Lists group todos and can be shared.",
    steps: [
      "Choose New list next to the list tabs.",
      "Pick a list tab to see only its todos.",
      "Use Share in the list menu to invite someone by email.",
    ],
  },
  {
    id: "notes",
    title: "Notes",
    summary: "Each todo can carry a Markdown note.",
    steps: ["Open a todo to see its details.", "Write in Description; Markdown works.", "Save to see it formatted."],
  },
  {
    id: "attachments",
    title: "Attachments",
    summary: "Keep files next to the todo they belong to.",
    steps: [
      "Open a todo and find Attachments.",
      "Choose a file to upload it.",
      "Download or remove it from the same list.",
    ],
  },
  {
    id: "tags-filters",
    title: "Tags and filters",
    summary: "Label todos, then filter by label.",
    steps: [
      "Add tags in New todo or a todo’s details; Enter adds one.",
      "Open Filters to narrow by tag, priority or stage.",
      "Save the current filters to reuse them.",
    ],
  },
  {
    id: "priority-subtasks",
    title: "Priority and subtasks",
    summary: "Rank todos and split them into steps.",
    steps: [
      "Click the flag on a todo to set its priority.",
      "Add steps under New subtask.",
      "Tick subtasks off as you go.",
    ],
  },
  {
    id: "views",
    title: "Views",
    summary: "The same todos, shown three ways.",
    steps: [
      "Switch List, Board and Timeline with the view tabs.",
      "Open Progress from the rail for trends.",
      "Search and filters carry over between views.",
    ],
  },
  {
    id: "stages",
    title: "Workflow stages",
    summary: "Stages show where a todo is in your process.",
    steps: [
      "Open Settings, then Workflow.",
      "Add a stage with a name, category and colour.",
      "Move todos between stages on the Board.",
    ],
  },
  {
    id: "annotations",
    title: "Annotations",
    summary: "A short remark pinned to a todo.",
    steps: ["Open a todo and find Annotation.", "Write your remark and save it.", "Edit or clear it any time."],
  },
  {
    id: "planning",
    title: "Planning",
    summary: "When work starts, ends and how long it takes.",
    steps: [
      "Set Start date and Expected end.",
      "Actual end is filled when you finish.",
      "Add Planned effort (h) to track workload.",
    ],
  },
  {
    id: "comments-activity",
    title: "Comments and activity",
    summary: "Every todo has its own thread.",
    steps: [
      "Open a todo and find Thread.",
      "Write a comment and post it.",
      "Changes to the todo show up in the same thread.",
    ],
  },
  {
    id: "theme",
    title: "Theme and wallpaper",
    summary: "Colours follow your wallpaper.",
    steps: [
      "Choose Appearance (the palette button) in the rail.",
      "Pick a theme, or set wallpaper, style and mode one by one.",
      "Every colour in the app follows the wallpaper.",
    ],
  },
  {
    id: "api-keys",
    title: "API keys and Claude",
    summary: "Let Claude and other tools work with your todos.",
    steps: [
      "Open Settings and create an API key.",
      "Copy the key straight away; it is shown once.",
      "Follow Connect Claude to add the MCP server.",
    ],
  },
];

const SHORTCUTS = [
  { key: "N", action: "New todo" },
  { key: "/", action: "Search todos" },
  { key: "?", action: "Open Help" },
  { key: "Esc", action: "Close panel or dialog" },
];

// Settings links to /help#help-api-keys: the hash names the topic that opens first, by its article testid.
function topicFromHash(): string {
  const wanted = window.location.hash.replace(/^#help-/, "");
  return (TOPICS.find((t) => t.id === wanted) ?? TOPICS[0]).id;
}

function matches(topic: HelpTopic, needle: string): boolean {
  if (needle === "") return true;
  return [topic.title, topic.summary, ...topic.steps].join(" ").toLowerCase().includes(needle);
}

export default function HelpPage() {
  const [, navigate] = useLocation();
  const [shortcuts, setShortcuts] = useShortcutsEnabled();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(topicFromHash);

  const needle = query.trim().toLowerCase();
  const visible = TOPICS.filter((t) => matches(t, needle));
  // A search can filter the open topic out of the nav; the article then follows the first topic that is left.
  const current = visible.find((t) => t.id === selected) ?? visible[0];

  function retakeTour() {
    requestTour();
    navigate("/");
  }

  return (
    <article className="plain hp">
      <header className="hp-hero">
        <h1 className="h hp-h1">Help</h1>
        <label className="hp-search">
          <Icon name="search" size={18} />
          <span className="sr-only">Search help</span>
          <input type="search" placeholder="Search help" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <Button type="button" variant="secondary" onClick={retakeTour}>
          Take the tour
        </Button>
      </header>
      <div className="hp-body">
        <nav className="hp-nav" aria-label="Help topics">
          {visible.map((t) => (
            <button
              key={t.id}
              type="button"
              className={t === current ? "hp-link on" : "hp-link"}
              aria-current={t === current ? "true" : undefined}
              data-testid={`help-link-${t.id}`}
              onClick={() => setSelected(t.id)}
            >
              {t.title}
            </button>
          ))}
        </nav>
        <div className="hp-art" aria-live="polite">
          {current ? (
            <section key={current.id} data-testid={`help-${current.id}`} aria-labelledby={`help-${current.id}-title`}>
              <h2 id={`help-${current.id}-title`}>{current.title}</h2>
              <p>{current.summary}</p>
              <ol>
                {current.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          ) : (
            <p className="hp-none">No topics match. Try another word.</p>
          )}
        </div>
      </div>
      <section className="hp-keys" data-testid="help-shortcuts" aria-labelledby="help-shortcuts-title">
        <div className="hp-kh">
          <h2 id="help-shortcuts-title">Keyboard shortcuts</h2>
          <Switch
            label="Enabled"
            aria-label="Keyboard shortcuts enabled"
            checked={shortcuts}
            onChange={(e) => setShortcuts(e.target.checked)}
          />
        </div>
        <ul className="hp-kl">
          {SHORTCUTS.map((s) => (
            <li key={s.key} className="hp-key">
              <kbd>{s.key}</kbd>
              <span>{s.action}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
