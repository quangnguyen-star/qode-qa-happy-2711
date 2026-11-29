import { act, render, screen } from "@testing-library/react";
import { Router, useLocation } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openNewTodo, resetNewTodoForTests, useNewTodoNavigation, useNewTodoRequest } from "./newTodo";

afterEach(resetNewTodoForTests);

function Handler({ onRequest }: { onRequest: () => void }) {
  useNewTodoRequest(onRequest);
  return null;
}

describe("useNewTodoRequest", () => {
  it("runs the handler straight away while it is mounted", () => {
    const onRequest = vi.fn();
    render(<Handler onRequest={onRequest} />);
    act(() => openNewTodo());
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it("holds a request made before the handler mounts and replays it once on mount", () => {
    const onRequest = vi.fn();
    act(() => openNewTodo());
    expect(onRequest).not.toHaveBeenCalled();
    const { unmount } = render(<Handler onRequest={onRequest} />);
    expect(onRequest).toHaveBeenCalledTimes(1);
    unmount();
    render(<Handler onRequest={onRequest} />);
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it("holds several early requests as one", () => {
    const onRequest = vi.fn();
    act(() => {
      openNewTodo();
      openNewTodo();
    });
    render(<Handler onRequest={onRequest} />);
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it("calls the latest handler without registering again", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Handler onRequest={first} />);
    rerender(<Handler onRequest={second} />);
    act(() => openNewTodo());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("stops answering once unmounted and holds the next request for the next mount", () => {
    const onRequest = vi.fn();
    const { unmount } = render(<Handler onRequest={onRequest} />);
    unmount();
    act(() => openNewTodo());
    expect(onRequest).not.toHaveBeenCalled();
    const later = vi.fn();
    render(<Handler onRequest={later} />);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("keeps a newer handler when an older one unmounts", () => {
    const older = vi.fn();
    const newer = vi.fn();
    const first = render(<Handler onRequest={older} />);
    render(<Handler onRequest={newer} />);
    first.unmount();
    act(() => openNewTodo());
    expect(newer).toHaveBeenCalledTimes(1);
    expect(older).not.toHaveBeenCalled();
  });
});

function Where() {
  const [location] = useLocation();
  useNewTodoNavigation();
  return <p data-testid="where">{location}</p>;
}

function renderAt(path: string) {
  const { hook, navigate } = memoryLocation({ path });
  render(
    <Router hook={hook}>
      <Where />
    </Router>,
  );
  return navigate;
}

describe("useNewTodoNavigation", () => {
  it("takes the user to the list page when a request is made elsewhere", () => {
    renderAt("/board");
    act(() => openNewTodo());
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  it("stays put on the list page", () => {
    renderAt("/");
    act(() => openNewTodo());
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  it("answers from the page the user is on now, not the one it mounted on", () => {
    const navigate = renderAt("/");
    act(() => navigate("/timeline"));
    expect(screen.getByTestId("where")).toHaveTextContent("/timeline");
    act(() => openNewTodo());
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  it("does not move the user while nothing has asked for a new todo", () => {
    renderAt("/progress");
    expect(screen.getByTestId("where")).toHaveTextContent("/progress");
  });
});
