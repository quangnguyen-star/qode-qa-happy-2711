import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError, type Annotation } from "../lib/api";
import { ToastProvider } from "@/components/ui/toast";
import { AnnotateControl } from "./Annotation";

const mocks = vi.hoisted(() => ({
  listAnnotations: vi.fn(),
  saveAnnotation: vi.fn(),
  deleteAnnotation: vi.fn(),
}));

vi.mock("../lib/api", async (orig) => ({
  ...(await orig<typeof import("../lib/api")>()),
  api: mocks,
}));

const ann = (body: string): Annotation => ({
  id: "a1",
  todoId: "t1",
  view: "list",
  body,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

function setup(existing: Annotation[] = [], onParentClick = vi.fn()) {
  mocks.listAnnotations.mockResolvedValue(existing);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <div onClick={onParentClick} onPointerDown={onParentClick}>
          <AnnotateControl todoId="t1" todoTitle="Buy milk" view="list" />
        </div>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onParentClick };
}

beforeEach(() => vi.resetAllMocks());

test("opens the editor, saves, and shows the marker", async () => {
  setup();
  mocks.saveAnnotation.mockResolvedValue(ann("two litres"));
  await userEvent.click(screen.getByRole("button", { name: 'Annotate "Buy milk"' }));
  await userEvent.type(screen.getByRole("textbox", { name: 'Annotation text for "Buy milk"' }), "two litres");
  await userEvent.click(screen.getByTestId("annotation-save"));
  expect(await screen.findByTestId("annotation-marker")).toHaveAccessibleName('Annotation for "Buy milk"');
  expect(mocks.saveAnnotation).toHaveBeenCalledWith("t1", "list", "two litres");
  expect(screen.queryByTestId("annotation-editor")).toBeNull();
});

test("marker opens the note; edit saves a changed body", async () => {
  setup([ann("old")]);
  mocks.saveAnnotation.mockResolvedValue(ann("new"));
  await userEvent.click(await screen.findByTestId("annotation-marker"));
  expect(screen.getByRole("group", { name: 'Note for "Buy milk"' })).toHaveTextContent("old");
  await userEvent.click(screen.getByTestId("annotation-edit"));
  const input = screen.getByTestId("annotation-input");
  expect(input).toHaveValue("old");
  await userEvent.clear(input);
  await userEvent.type(input, "new");
  await userEvent.click(screen.getByTestId("annotation-save"));
  await waitFor(() => expect(mocks.saveAnnotation).toHaveBeenCalledWith("t1", "list", "new"));
});

test("annotate button on an existing annotation opens it", async () => {
  setup([ann("old")]);
  await screen.findByTestId("annotation-marker");
  await userEvent.click(screen.getByTestId("annotate-button"));
  expect(screen.getByTestId("annotation-note")).toBeInTheDocument();
});

test("delete removes the marker", async () => {
  setup([ann("old")]);
  mocks.deleteAnnotation.mockResolvedValue(undefined);
  await userEvent.click(await screen.findByTestId("annotation-marker"));
  await userEvent.click(screen.getByRole("button", { name: 'Delete annotation for "Buy milk"' }));
  await waitFor(() => expect(screen.queryByTestId("annotation-marker")).toBeNull());
  expect(mocks.deleteAnnotation).not.toHaveBeenCalled();
  act(() => void window.dispatchEvent(new Event("pagehide")));
  await waitFor(() => expect(mocks.deleteAnnotation).toHaveBeenCalledWith("t1", "list"));
});

test("undo brings the annotation back without a server call", async () => {
  setup([ann("old")]);
  await userEvent.click(await screen.findByTestId("annotation-marker"));
  await userEvent.click(screen.getByRole("button", { name: 'Delete annotation for "Buy milk"' }));
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(screen.getByTestId("annotation-marker")).toBeInTheDocument();
  act(() => void window.dispatchEvent(new Event("pagehide")));
  expect(mocks.deleteAnnotation).not.toHaveBeenCalled();
});

test("Escape closes the editor", async () => {
  setup();
  await userEvent.click(screen.getByTestId("annotate-button"));
  expect(screen.getByTestId("annotation-editor")).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByTestId("annotation-editor")).toBeNull();
});

test("outside click closes the editor", async () => {
  setup();
  await userEvent.click(screen.getByTestId("annotate-button"));
  await userEvent.click(document.body);
  expect(screen.queryByTestId("annotation-editor")).toBeNull();
});

test("a failed save shows an inline alert and keeps the editor", async () => {
  setup();
  mocks.saveAnnotation.mockRejectedValue(new ApiError(500, "Server exploded"));
  await userEvent.click(screen.getByTestId("annotate-button"));
  await userEvent.type(screen.getByTestId("annotation-input"), "x");
  await userEvent.click(screen.getByTestId("annotation-save"));
  expect((await screen.findByRole("alert")).textContent).toBe("Server exploded");
  expect(screen.getByTestId("annotation-editor")).toBeInTheDocument();
});

test("rejects empty and over-long bodies without a request", async () => {
  setup();
  await userEvent.click(screen.getByTestId("annotate-button"));
  await userEvent.type(screen.getByTestId("annotation-input"), "   ");
  await userEvent.click(screen.getByTestId("annotation-save"));
  const input = screen.getByTestId("annotation-input");
  expect((await screen.findByText(/empty/)).id).toBe("annotation-field-t1-error");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await userEvent.clear(screen.getByTestId("annotation-input"));
  await userEvent.click(screen.getByTestId("annotation-input"));
  await userEvent.paste("a".repeat(501));
  await userEvent.click(screen.getByTestId("annotation-save"));
  expect(await screen.findByText("Annotation must be at most 500 characters.")).toBeInTheDocument();
  expect(mocks.saveAnnotation).not.toHaveBeenCalled();
});

test("clicks and pointer events do not bubble to a parent", async () => {
  const { onParentClick } = setup([ann("old")]);
  await userEvent.click(await screen.findByTestId("annotation-marker"));
  await userEvent.click(screen.getByTestId("annotate-button"));
  await userEvent.click(screen.getByTestId("annotate-button"));
  expect(onParentClick).not.toHaveBeenCalled();
});

test("the note and the editor are design popovers, and a Claude note carries the pill", async () => {
  setup([{ ...ann("old"), source: "claude" }]);
  await userEvent.click(await screen.findByTestId("annotation-marker"));
  expect(screen.getByTestId("annotation-note")).toHaveClass("pop", "pad");
  expect(screen.getByTestId("annotation-claude-a1")).toHaveClass("pill");
  await userEvent.click(screen.getByTestId("annotation-edit"));
  expect(screen.getByTestId("annotation-editor")).toHaveClass("pop", "pad");
  expect(screen.getByTestId("annotation-input")).toHaveClass("inp");
});
