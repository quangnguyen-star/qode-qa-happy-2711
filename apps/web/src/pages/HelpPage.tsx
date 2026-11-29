import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { requestTour } from "@/lib/tour";
import { useShortcutsEnabled } from "@/lib/useShortcuts";

interface HelpSection {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

const SECTIONS: HelpSection[] = [
  {
    id: "help-todos",
    title: "Todos",
    summary: "Todos are the tasks on your List page.",
    steps: [
      "Type a description in New todo and press Enter.",
      "Tick a todo to mark it done, or open it to see its details.",
      "Delete a todo and use Undo if you change your mind.",
    ],
  },
  {
    id: "help-lists-sharing",
    title: "Lists and sharing",
    summary: "Lists group your todos and can be shared with other people.",
    steps: [
      "Enter a name under New list to create a list.",
      "Pick a list in the Lists panel to see only its todos.",
      "Enter an email in Share with email to give someone access; shared lists appear under Shared with me.",
    ],
  },
  {
    id: "help-notes",
    title: "Notes",
    summary: "Each todo can carry a note written in Markdown.",
    steps: [
      "Open a todo to see its details.",
      "Write in the Description box; Markdown is supported.",
      "Save the note to see it formatted.",
    ],
  },
  {
    id: "help-attachments",
    title: "Attachments",
    summary: "Attach files to a todo to keep related material together.",
    steps: [
      "Open a todo and find Attachments.",
      "Choose a file to upload it.",
      "Download or remove an attachment from the same list.",
    ],
  },
  {
    id: "help-tags-filters",
    title: "Tags and filters",
    summary: "Tags label your todos so you can filter them later.",
    steps: [
      "Type a tag in Add tag, in New todo tags or in a todo's Tags.",
      "Use Filter by tag to narrow the list.",
      "Save a filter under New saved filter name to reuse it.",
    ],
  },
  {
    id: "help-priority-subtasks",
    title: "Priority and subtasks",
    summary: "Priority ranks a todo and subtasks break it into smaller steps.",
    steps: [
      "Set Priority in a todo's details, or use Filter by priority to find the urgent ones.",
      "Add a step under New subtask.",
      "Tick subtasks off as you finish them.",
    ],
  },
  {
    id: "help-views",
    title: "List, Board, Timeline and Progress views",
    summary: "The same todos can be shown in four different views.",
    steps: [
      "Use the primary navigation to switch between List, Board, Timeline and Progress.",
      "Board groups todos by stage and Timeline lays them out by date, with a Zoom control.",
      "Progress shows completion and todos completed per day.",
    ],
  },
  {
    id: "help-stages",
    title: "Workflow stages",
    summary: "Stages describe where a todo is in your process.",
    steps: [
      "Open Settings and choose Edit workflow stages to see your stages.",
      "Create a stage with a name, a category and a colour.",
      "Change a todo's Stage in its details, or move it on the Board.",
    ],
  },
  {
    id: "help-annotations",
    title: "Annotations",
    summary: "An annotation is a remark attached to a todo.",
    steps: [
      "Open a todo and find Annotation.",
      "Write your remark and save it.",
      "Edit or clear it whenever you like.",
    ],
  },
  {
    id: "help-planning",
    title: "Planning",
    summary: "Planning fields record when work starts and ends and how long it takes.",
    steps: [
      "Set Start date for when work is planned to begin and Expected end for when you aim to finish.",
      "Actual end records when the work was really finished.",
      "Enter Planned effort (h) to track how much work it takes.",
    ],
  },
  {
    id: "help-comments-activity",
    title: "Comments and activity",
    summary: "Each todo has a thread of comments and activity.",
    steps: [
      "Open a todo and find Thread.",
      "Write in New comment and choose Post comment.",
      "Use Edit comment to fix a comment; changes to the todo appear in the same thread.",
    ],
  },
  {
    id: "help-dark-mode",
    title: "Dark mode",
    summary: "Switch between light and dark appearance at any time.",
    steps: [
      "Find the theme toggle in the page header.",
      "Select it to change the appearance.",
      "Your choice is remembered on this device.",
    ],
  },
  {
    id: "help-api-keys",
    title: "API keys and Connect Claude",
    summary: "API keys let other tools, including Claude, work with your todos.",
    steps: [
      "Open Settings.",
      "Enter a Key name and create a key; copy it straight away.",
      "Follow Connect Claude on the Settings page to link Claude to your account.",
    ],
  },
];

export default function HelpPage() {
  const [, navigate] = useLocation();
  const [shortcuts, setShortcuts] = useShortcutsEnabled();

  function retakeTour() {
    requestTour();
    navigate("/");
  }

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Help</h1>
        <p className="text-[var(--color-muted-foreground)]">How each part of the app works, step by step.</p>
        <div>
          <Button type="button" variant="outline" onClick={retakeTour}>
            Take the tour again
          </Button>
        </div>
      </header>
      <nav aria-label="Help contents" className="card p-4">
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                {s.title}
              </a>
            </li>
          ))}
          <li>
            <a href="#help-shortcuts" className="inline-flex min-h-11 items-center underline underline-offset-4">
              Keyboard shortcuts
            </a>
          </li>
        </ul>
      </nav>
      <section data-testid="help-shortcuts" aria-labelledby="help-shortcuts" className="card flex flex-col gap-2 p-4">
        <h2 id="help-shortcuts" className="scroll-mt-4 text-lg font-semibold">
          Keyboard shortcuts
        </h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>Press n to start a new todo.</li>
          <li>Press / to search your todos.</li>
          <li>Press ? to open this Help page.</li>
        </ul>
        <label className="inline-flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={shortcuts} onChange={(e) => setShortcuts(e.target.checked)} />
          Enable keyboard shortcuts
        </label>
      </section>
      {SECTIONS.map((s) => (
        <section key={s.id} data-testid={s.id} aria-labelledby={s.id} className="card flex flex-col gap-2 p-4">
          <h2 id={s.id} className="scroll-mt-4 text-lg font-semibold">
            {s.title}
          </h2>
          <p>{s.summary}</p>
          <ol className="list-decimal space-y-1 pl-6">
            {s.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {s.id === "help-stages" && (
            <p>
              <Link href="/workflow" className="underline underline-offset-4">
                Edit workflow stages
              </Link>{" "}
              (also under <Link href="/settings" className="underline underline-offset-4">Settings</Link>)
            </p>
          )}
          {s.id === "help-api-keys" && (
            <p>
              <Link href="/settings" className="underline underline-offset-4">
                Go to Settings
              </Link>
            </p>
          )}
        </section>
      ))}
    </article>
  );
}
