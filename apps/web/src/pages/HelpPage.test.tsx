import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { describe, expect, it } from "vitest";
import HelpPage from "./HelpPage";

const IDS = [
  "help-todos",
  "help-lists-sharing",
  "help-notes",
  "help-attachments",
  "help-tags-filters",
  "help-priority-subtasks",
  "help-views",
  "help-stages",
  "help-annotations",
  "help-planning",
  "help-comments-activity",
  "help-dark-mode",
  "help-api-keys",
  "help-shortcuts",
];

function renderPage() {
  const loc = memoryLocation({ path: "/help", record: true });
  render(
    <Router hook={loc.hook}>
      <HelpPage />
    </Router>,
  );
  return loc;
}

describe("HelpPage", () => {
  it("renders one h1 and an h2 with an anchor for every section", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const id of IDS) {
      expect(document.getElementById(id)?.tagName).toBe("H2");
      expect(document.querySelector(`a[href="#${id}"]`)).not.toBeNull();
    }
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(IDS.length);
  });

  it("covers the planning fields and links to Settings", () => {
    renderPage();
    const planning = document.getElementById("help-planning")!.parentElement!;
    for (const word of ["Start date", "Expected end", "Actual end", "Planned effort (h)"]) {
      expect(planning.textContent).toContain(word);
    }
    expect(screen.getByRole("link", { name: "Go to Settings" })).toHaveAttribute("href", "/settings");
  });

  it("restarts the tour and goes home", async () => {
    const loc = renderPage();
    window.sessionStorage.clear();
    await userEvent.click(screen.getByRole("button", { name: "Take the tour again" }));
    expect(window.sessionStorage.getItem("tour:v1:pending")).toBe("1");
    expect(loc.history?.at(-1)).toBe("/");
  });
});
