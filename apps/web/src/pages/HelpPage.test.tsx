import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { beforeEach, describe, expect, it } from "vitest";
import HelpPage from "./HelpPage";

// The design's HELP list (Main.dc.html D:1061): the nav button label and the article's testid suffix.
const TOPICS = [
  ["Todos", "todos"],
  ["Lists and sharing", "lists-sharing"],
  ["Notes", "notes"],
  ["Attachments", "attachments"],
  ["Tags and filters", "tags-filters"],
  ["Priority and subtasks", "priority-subtasks"],
  ["Views", "views"],
  ["Workflow stages", "stages"],
  ["Annotations", "annotations"],
  ["Planning", "planning"],
  ["Comments and activity", "comments-activity"],
  ["Theme and wallpaper", "theme"],
  ["API keys and Claude", "api-keys"],
] as const;

function renderPage() {
  const loc = memoryLocation({ path: "/help", record: true });
  render(
    <Router hook={loc.hook}>
      <HelpPage />
    </Router>,
  );
  return loc;
}

const topicNav = () => screen.getByRole("navigation", { name: "Help topics" });

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "";
});

describe("HelpPage", () => {
  it("lists every topic in the nav and opens the first one", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const buttons = within(topicNav()).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(TOPICS.map(([title]) => title));
    expect(within(topicNav()).getByRole("button", { name: "Todos" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("heading", { level: 2, name: "Todos" })).toBeInTheDocument();
    expect(screen.getByText("Press N or New todo to open the form.")).toBeInTheDocument();
  });

  it("opens the topic named by the URL hash, which is how Settings links to the API keys topic", () => {
    window.location.hash = "#help-api-keys";
    renderPage();
    expect(within(topicNav()).getByRole("button", { name: "API keys and Claude" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("help-api-keys")).toBeInTheDocument();
  });

  it("falls back to the first topic when the hash names none", () => {
    window.location.hash = "#help-nowhere";
    renderPage();
    expect(screen.getByRole("heading", { level: 2, name: "Todos" })).toBeInTheDocument();
  });

  it("shows one article at a time and follows the topic that is picked", async () => {
    renderPage();
    for (const [title, id] of TOPICS) {
      await userEvent.click(within(topicNav()).getByRole("button", { name: title }));
      const article = screen.getByTestId(`help-${id}`);
      expect(within(article).getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
      expect(document.querySelectorAll("section[data-testid^='help-']:not([data-testid='help-shortcuts'])")).toHaveLength(1);
      expect(within(topicNav()).getByRole("button", { name: title })).toHaveAttribute("aria-current", "true");
      expect(within(topicNav()).getAllByRole("button").filter((b) => b.hasAttribute("aria-current"))).toHaveLength(1);
    }
  });

  it("covers the planning fields", async () => {
    renderPage();
    await userEvent.click(within(topicNav()).getByRole("button", { name: "Planning" }));
    const planning = screen.getByTestId("help-planning");
    for (const word of ["Start date", "Expected end", "Actual end", "Planned effort (h)"]) {
      expect(planning.textContent).toContain(word);
    }
  });

  it("points the theme and views topics at the current controls", async () => {
    renderPage();
    await userEvent.click(within(topicNav()).getByRole("button", { name: "Theme and wallpaper" }));
    expect(screen.getByTestId("help-theme").textContent).toContain("Appearance (the palette button) in the rail");
    await userEvent.click(within(topicNav()).getByRole("button", { name: "Views" }));
    expect(screen.getByTestId("help-views").textContent).toContain("view tabs");
  });

  it("filters the topics as you search and moves the article to the first match", async () => {
    renderPage();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search help" }), "wallpaper");
    const buttons = within(topicNav()).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Theme and wallpaper"]);
    expect(screen.getByRole("heading", { level: 2, name: "Theme and wallpaper" })).toBeInTheDocument();
    expect(screen.queryByTestId("help-todos")).toBeNull();
    expect(buttons[0]).toHaveAttribute("aria-current", "true");
  });

  it("searches the steps as well as the titles", async () => {
    renderPage();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search help" }), "mcp");
    expect(within(topicNav()).getAllByRole("button").map((b) => b.textContent)).toEqual(["API keys and Claude"]);
  });

  it("says so when nothing matches, and recovers when the search is cleared", async () => {
    renderPage();
    const search = screen.getByRole("searchbox", { name: "Search help" });
    await userEvent.type(search, "zzzzzz");
    expect(screen.getByText("No topics match. Try another word.")).toBeInTheDocument();
    expect(within(topicNav()).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("heading", { level: 2, name: "Todos" })).toBeNull();
    await userEvent.clear(search);
    expect(within(topicNav()).getAllByRole("button")).toHaveLength(TOPICS.length);
    expect(screen.getByRole("heading", { level: 2, name: "Todos" })).toBeInTheDocument();
  });

  it("puts the keyboard shortcuts after the topics and lists the four keys", () => {
    renderPage();
    const box = screen.getByRole("region", { name: "Keyboard shortcuts" });
    expect(topicNav().compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...box.querySelectorAll("kbd")].map((k) => [k.textContent, k.nextElementSibling?.textContent])).toEqual([
      ["N", "New todo"],
      ["/", "Search todos"],
      ["?", "Open Help"],
      ["Esc", "Close panel or dialog"],
    ]);
  });

  it("turns keyboard shortcuts off and on with the switch", async () => {
    renderPage();
    const toggle = screen.getByRole("switch", { name: "Keyboard shortcuts enabled" });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(window.localStorage.getItem("shortcuts:disabled")).toBe("1");
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(window.localStorage.getItem("shortcuts:disabled")).toBeNull();
    expect(toggle).toBeChecked();
  });

  it("restarts the tour and goes home", async () => {
    const loc = renderPage();
    window.sessionStorage.clear();
    await userEvent.click(screen.getByRole("button", { name: "Take the tour" }));
    expect(window.sessionStorage.getItem("tour:v1:pending")).toBe("1");
    expect(loc.history?.at(-1)).toBe("/");
  });
});
