import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { Attachments } from "./Attachments";

afterEach(() => vi.unstubAllGlobals());

const att = (id: string) => ({
  id,
  contentType: "image/png" as const,
  size: 10,
  createdAt: "2026-01-01T00:00:00Z",
});

function setup(attachments = [att("a1")], response?: Response) {
  const fetchMock = vi.fn().mockImplementation(async () => response ?? new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  const onChange = vi.fn();
  render(
    <ToastProvider>
      <Attachments todoId="t1" attachments={attachments} onChange={onChange} />
    </ToastProvider>,
  );
  return { fetchMock, onChange };
}

test("renders a thumbnail per attachment using the attachment URL", () => {
  setup([att("a1"), att("a2")]);
  const thumbs = screen.getAllByTestId("attachment-thumb");
  expect(thumbs).toHaveLength(2);
  expect(thumbs[0].getAttribute("src")).toBe("/api/todos/t1/attachments/a1");
});

test("add control is hidden at three images", () => {
  setup([att("a1"), att("a2"), att("a3")]);
  expect(screen.queryByTestId("attachment-add")).toBeNull();
});

test("rejects a wrong type without a request", async () => {
  const { fetchMock } = setup();
  const input = screen.getByTestId("attachment-add");
  await userEvent.upload(input, new File(["x"], "a.gif", { type: "image/gif" }), { applyAccept: false });
  expect((await screen.findByRole("alert")).textContent).toMatch(/PNG or JPEG/);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("rejects a file over 2 MB without a request", async () => {
  const { fetchMock } = setup();
  const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.png", { type: "image/png" });
  await userEvent.upload(screen.getByTestId("attachment-add"), big);
  expect((await screen.findByRole("alert")).textContent).toMatch(/2 MB/);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("uploads the raw file with its type and no JSON content type", async () => {
  const { fetchMock, onChange } = setup([], new Response(JSON.stringify(att("n1")), { status: 201 }));
  const file = new File(["x"], "a.png", { type: "image/png" });
  await userEvent.upload(screen.getByTestId("attachment-add"), file);
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1/attachments",
    expect.objectContaining({ method: "POST", body: file, headers: { "Content-Type": "image/png" } }),
  );
});

test("shows the server error once, in a toast", async () => {
  setup([], new Response(JSON.stringify({ error: "A todo can have at most 3 images" }), { status: 409 }));
  await userEvent.upload(screen.getByTestId("attachment-add"), new File(["x"], "a.png", { type: "image/png" }));
  expect((await screen.findByTestId("toast-message")).textContent).toBe("A todo can have at most 3 images");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
});

test("lightbox opens and closes with the button and Escape", async () => {
  setup();
  await userEvent.click(screen.getByRole("button", { name: "View full-size image" }));
  expect(screen.getByTestId("attachment-full").getAttribute("src")).toBe("/api/todos/t1/attachments/a1");
  await userEvent.click(screen.getByTestId("attachment-close"));
  expect(screen.queryByTestId("attachment-full")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "View full-size image" }));
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByTestId("attachment-full")).toBeNull();
});

test("delete asks once, hides the image and sends DELETE when the undo window ends", async () => {
  const { fetchMock, onChange } = setup();
  await userEvent.click(screen.getByTestId("attachment-delete"));
  expect(fetchMock).not.toHaveBeenCalled();
  act(() => void window.dispatchEvent(new Event("pagehide")));
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1/attachments/a1",
    expect.objectContaining({ method: "DELETE" }),
  );
});

test("undo restores the image without a request", async () => {
  const { fetchMock } = setup();
  await userEvent.click(screen.getByTestId("attachment-delete"));
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  act(() => void window.dispatchEvent(new Event("pagehide")));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByTestId("attachment-delete")).toBeTruthy();
});

test("shows an empty state without a second add control", () => {
  setup([]);
  expect(screen.getByText("No images yet")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Add image" })).toHaveLength(1);
});

test("the Add image button opens the hidden file picker", async () => {
  setup([]);
  const input = screen.getByTestId("attachment-add") as HTMLInputElement;
  const click = vi.spyOn(input, "click");
  await userEvent.click(screen.getByTestId("image-picker-button"));
  expect(click).toHaveBeenCalled();
});

test("no native file input is visible", () => {
  setup([]);
  const input = screen.getByTestId("attachment-add") as HTMLInputElement;
  expect(input.type).toBe("file");
  expect(input.hidden).toBe(true);
});

test("Add image is the design's small outline button with the image icon, below the empty state", () => {
  setup([]);
  const add = screen.getByTestId("image-picker-button");
  expect(add).toHaveClass("btn", "sm", "out");
  expect(add.querySelector("svg")).not.toBeNull();
  const empty = screen.getByText("No images yet").closest(".empty") as HTMLElement;
  expect(empty).not.toBeNull();
  expect(empty.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("a thumbnail's delete is an icon button and the empty state is gone once an image exists", () => {
  setup([att("a1")]);
  const remove = screen.getByTestId("attachment-delete");
  expect(remove.textContent).toBe("");
  expect(remove.querySelector("svg")).not.toBeNull();
  expect(screen.queryByText("No images yet")).toBeNull();
});
