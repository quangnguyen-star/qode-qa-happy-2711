import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { TagEditor } from "./TagEditor";

test("renders a chip per tag", () => {
  render(<TagEditor title="Milk" tags={["home", "urgent"]} onChange={vi.fn()} />);
  expect(screen.getAllByTestId("todo-tag")).toHaveLength(2);
});

test("Enter adds a trimmed lower-cased tag", async () => {
  const onChange = vi.fn();
  render(<TagEditor title="Milk" tags={["home"]} onChange={onChange} />);
  await userEvent.type(screen.getByTestId("todo-tag-input"), "  Urgent {Enter}");
  expect(onChange).toHaveBeenCalledWith(["home", "urgent"]);
});

test("a duplicate is not added", async () => {
  const onChange = vi.fn();
  render(<TagEditor title="Milk" tags={["home"]} onChange={onChange} />);
  await userEvent.type(screen.getByTestId("todo-tag-input"), "HOME{Enter}");
  expect(onChange).not.toHaveBeenCalled();
});

test("a tag over 30 characters is rejected with an inline error", async () => {
  const onChange = vi.fn();
  render(<TagEditor title="Milk" tags={[]} onChange={onChange} />);
  await userEvent.type(screen.getByTestId("todo-tag-input"), `${"a".repeat(31)}{Enter}`);
  expect(await screen.findByText(/at most 30/)).toBeInTheDocument();
  expect(screen.getByTestId("todo-tag-input").getAttribute("aria-invalid")).toBe("true");
  expect(onChange).not.toHaveBeenCalled();
});

test("the remove button drops that tag", async () => {
  const onChange = vi.fn();
  render(<TagEditor title="Milk" tags={["home", "urgent"]} onChange={onChange} />);
  await userEvent.click(screen.getAllByTestId("todo-tag-remove")[0]);
  expect(onChange).toHaveBeenCalledWith(["urgent"]);
});
