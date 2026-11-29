import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Card } from "./card";
import { Checkbox } from "./checkbox";
import { Chip } from "./chip";
import { ConfirmInline } from "./confirm-inline";
import { EmptyState } from "./empty-state";
import { ErrorNotice } from "./error-notice";
import { Field } from "./field";
import { Flag } from "./flag";
import { ICON_NAMES, Icon } from "./icon";
import { Input } from "./input";
import { Radio, RadioGroup, Segmented } from "./segmented";
import { ListSkeleton } from "./skeleton";
import { Switch } from "./switch";
import { Tag } from "./tag";
import { ToastProvider, useToast } from "./toast";
import { useUndoableDelete } from "./use-undoable-delete";

afterEach(() => {
  vi.useRealTimers();
});

describe("Field", () => {
  it("links the label, hint and error to the control", () => {
    render(
      <Field id="title" label="Title" hint="Short and clear" error="Title is required">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Title");
    expect(input).toHaveAttribute("id", "title");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toBe("title-hint title-error");
    expect(screen.getByText("Title is required")).toHaveAttribute("id", "title-error");
  });

  it("is not invalid without an error", () => {
    render(
      <Field id="x" label="X">
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText("X")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("X")).not.toHaveAttribute("aria-describedby");
  });
});

describe("ListSkeleton, EmptyState, ErrorNotice", () => {
  it("shows a labelled busy region instead of bare Loading text", () => {
    render(<ListSkeleton rows={2} label="Loading todos" />);
    expect(screen.getByRole("status", { name: "Loading todos" })).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText(/^Loading/)).toBeNull();
  });

  it("empty state has one primary button that calls onClick", async () => {
    const onClick = vi.fn();
    render(<EmptyState title="No todos" body="Add your first todo." action={{ label: "Add todo", onClick }} />);
    await userEvent.click(screen.getByRole("button", { name: "Add todo" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("empty state renders a link when given an href", () => {
    render(<EmptyState title="Gone" body="Nothing here." action={{ label: "Home", href: "/" }} />);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });

  it("error notice is an alert with retry", async () => {
    const retry = vi.fn();
    render(<ErrorNotice message="Check your connection." retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Check your connection.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("ConfirmInline", () => {
  it("focuses confirm, cancels on Escape and confirms on click", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmInline message="Delete this todo?" onConfirm={onConfirm} onCancel={onCancel} />);
    const confirm = screen.getByRole("button", { name: "Delete" });
    expect(confirm).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

function Harness({ commit }: { commit: () => Promise<void> }) {
  const [hidden, setHidden] = useState(false);
  const { remove } = useUndoableDelete({
    label: "Todo",
    commit,
    onHide: () => setHidden(true),
    onRestore: () => setHidden(false),
  });
  return (
    <div>
      {!hidden && <span>item</span>}
      <button type="button" onClick={remove}>
        remove
      </button>
    </div>
  );
}

function renderHarness(commit: () => Promise<void>) {
  return render(
    <ToastProvider>
      <Harness commit={commit} />
    </ToastProvider>,
  );
}

async function clickRemove() {
  await act(async () => {
    screen.getByRole("button", { name: "remove" }).click();
  });
}

describe("useUndoableDelete", () => {
  it("hides, toasts, and commits after 5 seconds", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockResolvedValue(undefined);
    renderHarness(commit);
    await clickRemove();
    expect(screen.queryByText("item")).toBeNull();
    expect(screen.getByText("Todo deleted")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(commit).toHaveBeenCalledOnce();
    expect(screen.queryByText("Todo deleted")).toBeNull();
  });

  it("Undo cancels the commit and restores the item", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockResolvedValue(undefined);
    renderHarness(commit);
    await clickRemove();
    await act(async () => {
      screen.getByRole("button", { name: "Undo" }).click();
    });
    expect(screen.getByText("item")).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it("commits on pagehide and on unmount", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockResolvedValue(undefined);
    const view = renderHarness(commit);
    await clickRemove();
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(commit).toHaveBeenCalledOnce();

    await clickRemove();
    view.unmount();
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it("restores the item and reports when the delete fails", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockRejectedValue(new Error("server said no"));
    renderHarness(commit);
    await clickRemove();
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    vi.useRealTimers();
    await waitFor(() => expect(screen.getByText("item")).toBeInTheDocument());
    expect(screen.getByText(/Could not delete Todo/)).toBeInTheDocument();
  });
});

describe("ToastProvider", () => {
  it("renders messages in a polite live region", async () => {
    function Show() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.show({ message: "Saved", tone: "success" })}>
          go
        </button>
      );
    }
    render(
      <ToastProvider>
        <Show />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
});

describe("block classes on the updated primitives", () => {
  it("Field is a .fld column with .hint and .err lines", () => {
    const { container } = render(
      <Field id="t" label="T" hint="A hint" error="A problem">
        <Input />
      </Field>,
    );
    expect(container.firstElementChild).toHaveClass("fld");
    expect(screen.getByText("A hint")).toHaveClass("hint");
    expect(screen.getByText("A problem")).toHaveClass("err");
  });

  it("Input is .inp, and sm gives the compact field", () => {
    render(
      <>
        <Input aria-label="Regular" />
        <Input aria-label="Compact" sm />
      </>,
    );
    expect(screen.getByLabelText("Regular")).toHaveClass("inp");
    expect(screen.getByLabelText("Regular")).not.toHaveClass("sm");
    expect(screen.getByLabelText("Compact")).toHaveClass("inp", "sm");
  });

  it("Card, EmptyState, ConfirmInline and ErrorNotice render the card, empty, confirm and notice blocks", () => {
    const { container } = render(
      <>
        <Card data-testid="card">Body</Card>
        <EmptyState title="Nothing" body="Add one." />
        <ConfirmInline message="Delete it?" onConfirm={() => {}} onCancel={() => {}} />
        <ErrorNotice message="Try later." />
      </>,
    );
    expect(screen.getByTestId("card")).toHaveClass("card");
    expect(container.querySelector(".empty")).toHaveTextContent("Nothing");
    expect(screen.getByRole("group", { name: "Confirm action" })).toHaveClass("confirm");
    expect(screen.getByRole("button", { name: "Delete" })).toHaveClass("btn", "danger", "sm");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass("btn", "sec", "sm");
    expect(screen.getByRole("alert")).toHaveClass("notice");
  });
});

describe("Icon", () => {
  it("covers the design's glyph list and renders each as a decorative svg", () => {
    const glyphs = [
      "done_all", "menu", "close", "checklist", "view_kanban", "view_timeline", "trending_up", "group", "hub",
      "help", "palette", "notifications", "logout", "keyboard_arrow_up", "keyboard_arrow_down", "more_horiz",
      "edit", "share", "delete", "add", "check", "flag", "swap_horiz", "chevron_left", "chevron_right", "search",
      "person", "shield", "lock", "warning", "content_copy", "upload", "image", "send", "check_circle", "error",
      "info",
    ];
    expect(ICON_NAMES).toEqual(expect.arrayContaining(glyphs));
    const { container } = render(
      <>
        {ICON_NAMES.map((name) => (
          <Icon key={name} name={name} />
        ))}
      </>,
    );
    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(ICON_NAMES.length);
    for (const svg of svgs) expect(svg).toHaveAttribute("aria-hidden", "true");
  });

  it("is 20px by default and takes a size", () => {
    const { container } = render(
      <>
        <Icon name="add" />
        <Icon name="add" size={16} />
      </>,
    );
    const [plain, small] = Array.from(container.querySelectorAll("svg"));
    expect(plain).toHaveAttribute("width", "20");
    expect(small).toHaveAttribute("width", "16");
    expect(small).toHaveAttribute("height", "16");
  });

  it("fills a closed glyph and thickens an open one when filled", () => {
    const { container } = render(
      <>
        <Icon name="flag" filled />
        <Icon name="flag" />
        <Icon name="checklist" filled />
      </>,
    );
    const [filledFlag, plainFlag, filledList] = Array.from(container.querySelectorAll("svg"));
    expect(filledFlag).toHaveAttribute("fill", "currentColor");
    expect(plainFlag).toHaveAttribute("fill", "none");
    expect(filledList).toHaveAttribute("fill", "none");
    expect(filledList).toHaveAttribute("stroke-width", "2.5");
  });
});

describe("Chip, Tag and Flag", () => {
  it("Chip is a pressed toggle only when on is given", async () => {
    const onClick = vi.fn();
    render(
      <>
        <Chip on onClick={onClick}>
          Overdue (2)
        </Chip>
        <Chip on={false}>Show done</Chip>
        <Chip>Remove</Chip>
      </>,
    );
    const on = screen.getByRole("button", { name: "Overdue (2)" });
    expect(on).toHaveClass("chipt", "on");
    expect(on).toHaveAttribute("aria-pressed", "true");
    const off = screen.getByRole("button", { name: "Show done" });
    expect(off).not.toHaveClass("on");
    expect(off).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Remove" })).not.toHaveAttribute("aria-pressed");
    await userEvent.click(on);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("Tag is a .tag, with a remove button only when onRemove is given", async () => {
    const onRemove = vi.fn();
    render(
      <>
        <Tag>home</Tag>
        <Tag onRemove={onRemove}>work</Tag>
      </>,
    );
    expect(screen.getByText("home")).toHaveClass("tag");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Remove tag work" }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("Flag is a priority-coloured button, or a hidden span when decorative", async () => {
    const onClick = vi.fn();
    const { container } = render(
      <>
        <Flag priority="high" aria-label="Priority: High" onClick={onClick} />
        <Flag priority="none" decorative />
      </>,
    );
    const button = screen.getByRole("button", { name: "Priority: High" });
    expect(button).toHaveClass("flag", "p-high");
    expect(button.querySelector("svg")).toHaveAttribute("fill", "currentColor");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();

    const decorative = container.querySelector("span.flag");
    expect(decorative).toHaveClass("p-none");
    expect(decorative).toHaveAttribute("aria-hidden", "true");
    expect(decorative?.querySelector("svg")).toHaveAttribute("fill", "none");
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("Checkbox and Switch", () => {
  it("Checkbox is a native .ck checkbox with the sm and sq modifiers", async () => {
    const onChange = vi.fn();
    render(
      <>
        <Checkbox aria-label="Done" onChange={onChange} />
        <Checkbox aria-label="Small" size="sm" square />
      </>,
    );
    const done = screen.getByRole("checkbox", { name: "Done" });
    expect(done).toHaveClass("ck");
    expect(done).not.toHaveClass("sm");
    expect(screen.getByRole("checkbox", { name: "Small" })).toHaveClass("ck", "sm", "sq");
    await userEvent.click(done);
    expect(onChange).toHaveBeenCalledOnce();
    expect(done).toBeChecked();
  });

  it("Switch is a role=switch checkbox inside .hp-sw and toggles", async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <Switch label="Glass blur" checked={on} onChange={(e) => setOn(e.target.checked)} />;
    }
    render(<Harness />);
    const toggle = screen.getByRole("switch", { name: "Glass blur" });
    expect(toggle.closest("label")).toHaveClass("hp-sw");
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).toBeChecked();
  });

  it("Switch can be named by a separate label and disabled", () => {
    render(
      <>
        <label htmlFor="blur">Glass blur</label>
        <Switch id="blur" disabled />
      </>,
    );
    expect(screen.getByRole("switch", { name: "Glass blur" })).toBeDisabled();
  });
});

describe("Segmented and Radio", () => {
  it("Segmented is a .vseg tablist whose selected tab is .on", async () => {
    const onChange = vi.fn();
    render(
      <Segmented<string>
        label="Todo views"
        value="list"
        onChange={onChange}
        options={[
          { value: "list", label: "List", icon: "checklist" },
          { value: "board", label: "Board", icon: "view_kanban" },
          { value: "timeline", label: "Timeline", icon: "view_timeline" },
        ]}
      />,
    );
    expect(screen.getByRole("tablist", { name: "Todo views" })).toHaveClass("vseg");
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    const selected = screen.getByRole("tab", { name: "List" });
    expect(selected).toHaveAttribute("aria-selected", "true");
    expect(selected).toHaveClass("on");
    const board = screen.getByRole("tab", { name: "Board" });
    expect(board).toHaveAttribute("aria-selected", "false");
    expect(board).not.toHaveClass("on");
    await userEvent.click(board);
    expect(onChange).toHaveBeenCalledWith("board");
  });

  it("Radio reports its state inside a labelled RadioGroup", async () => {
    const onPick = vi.fn();
    render(
      <RadioGroup label="Mode" columns={3}>
        <Radio on>Dark</Radio>
        <Radio onClick={onPick}>Light</Radio>
        <Radio disabled>Auto</Radio>
      </RadioGroup>,
    );
    expect(screen.getByRole("radiogroup", { name: "Mode" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    const dark = screen.getByRole("radio", { name: "Dark" });
    expect(dark).toHaveClass("radio", "on");
    expect(dark).toHaveAttribute("aria-checked", "true");
    const light = screen.getByRole("radio", { name: "Light" });
    expect(light).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: "Auto" })).toBeDisabled();
    await userEvent.click(light);
    expect(onPick).toHaveBeenCalledOnce();
  });
});

describe("blocks.css", () => {
  // Read as plain text: a ?raw import of a stylesheet comes back empty under this test setup.
  const withoutComments = () =>
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "blocks.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("defines every block class and keyframe of the contract inside the components layer", () => {
    const css = withoutComments();
    expect(css).toMatch(/@layer components \{/);
    const classes = [
      "card", "plain", "dbox", "dsec", "btn", "sm", "sec", "out", "ghost", "danger", "sel", "tall", "ib", "inp",
      "fld", "hint", "err", "chipt", "on", "pill", "k-overdue", "k-today", "k-soon", "k-upcoming", "k-doneLate",
      "tag", "flag", "p-urgent", "p-high", "p-medium", "p-low", "p-none", "ck", "sq", "radio", "vseg", "hp-sw",
      "empty", "confirm", "item",
    ];
    for (const name of classes) expect(css, `.${name}`).toMatch(new RegExp(`\\.${name}(?![\\w-])`));
    for (const frames of ["m-slide", "m-pop", "m-drop", "m-up", "m-fade", "ck-pop", "ck-ring", "row-settle"]) {
      expect(css, frames).toContain(`@keyframes ${frames}`);
    }
  });

  it("leaves the popover, menu and scrim to overlays.css", () => {
    expect(withoutComments()).not.toMatch(/\.(pop|mi|scrim)(?![\w-])/);
  });

  it("turns animation and transition off under reduced motion", () => {
    expect(withoutComments()).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*\*::before,\s*\*::after\s*\{\s*animation: none !important;\s*transition: none !important;/,
    );
  });

  it("restates the 44px touch floor on coarse pointers and narrow screens", () => {
    expect(withoutComments()).toMatch(
      /@media \(pointer: coarse\), \(max-width: 767px\)\s*\{[^}]*\.btn,[^}]*min-height: 44px/,
    );
  });
});
