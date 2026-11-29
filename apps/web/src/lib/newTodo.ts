import { useEffect, useRef } from "react";
import { useLocation } from "wouter";

/** Fired by every openNewTodo() so the shell can bring the list page up when the request was made on another page. */
export const NEW_TODO_EVENT = "app:new-todo";

// The list page mounts the New todo modal and registers the function that opens it. A request made while nothing is
// registered (the user is on Board, or the list page is still loading) waits here until the handler mounts.
let handler: (() => void) | null = null;
let held = false;

/** Opens the New todo modal. Off the list page it takes the user to "/" first; the page then replays the request. */
export function openNewTodo(): void {
  if (handler) handler();
  else held = true;
  window.dispatchEvent(new Event(NEW_TODO_EVENT));
}

/** The list page's side: registers what opens the modal, and replays a request that arrived before it mounted. */
export function useNewTodoRequest(onRequest: () => void): void {
  const latest = useRef(onRequest);
  useEffect(() => {
    latest.current = onRequest;
  });
  useEffect(() => {
    const call = () => latest.current();
    handler = call;
    if (held) {
      held = false;
      call();
    }
    return () => {
      if (handler === call) handler = null;
    };
  }, []);
}

/** The shell's side: a request made anywhere but the list page navigates there so the list page can answer it. */
export function useNewTodoNavigation(): void {
  const [location, navigate] = useLocation();
  const at = useRef(location);
  useEffect(() => {
    at.current = location;
  });
  useEffect(() => {
    const onRequest = () => {
      if (at.current !== "/") navigate("/");
    };
    window.addEventListener(NEW_TODO_EVENT, onRequest);
    return () => window.removeEventListener(NEW_TODO_EVENT, onRequest);
  }, [navigate]);
}

export function resetNewTodoForTests(): void {
  handler = null;
  held = false;
}
