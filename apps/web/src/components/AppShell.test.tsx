import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { describe, expect, it, vi } from "vitest";
import type { ProfileUser } from "@/lib/api";
import { AppShell } from "./AppShell";

const user = { id: "u1", email: "a@example.com", displayName: "Ada" } as ProfileUser;

function renderShell(path: string, onSignOut = vi.fn()) {
  const { hook } = memoryLocation({ path });
  render(
    <Router hook={hook}>
      <AppShell user={user} onSignOut={onSignOut}>
        <h1>Content</h1>
      </AppShell>
    </Router>,
  );
  return onSignOut;
}

describe("AppShell", () => {
  it("marks the current page and keeps the header testids", () => {
    renderShell("/board");
    expect(screen.getByRole("link", { name: "Board" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "List" })).not.toHaveAttribute("aria-current");
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ada");
    expect(screen.getByTestId("user-email")).toHaveTextContent("a@example.com");
    expect(screen.getByTestId("theme-toggle")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Shared with me" })).toBeInTheDocument();
  });

  it("offers a skip link to the main landmark", () => {
    renderShell("/");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("signs out via the logout button", async () => {
    const onSignOut = renderShell("/settings");
    await userEvent.click(screen.getByTestId("logout"));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("lists Help last in the primary nav and tags it for the tour", () => {
    renderShell("/help");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(nav).toHaveAttribute("data-tour", "view-switcher");
    const links = screen.getAllByRole("link").filter((l) => nav.contains(l));
    expect(links.at(-1)).toHaveTextContent("Help");
    expect(links.at(-1)).toHaveAttribute("href", "/help");
    expect(links.at(-1)).toHaveAttribute("aria-current", "page");
  });

  it("toggles the mobile menu with aria-expanded and sets the title", async () => {
    renderShell("/profile");
    const toggle = screen.getByTestId("menu-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.title).toBe("Profile - qa-happy-2711");
  });
});
