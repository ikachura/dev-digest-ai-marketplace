import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyCommand } from "./CopyCommand";

const COMMAND = "/plugin install sample-tools@sample-market";
const props = { command: COMMAND, label: "Copy install", copiedLabel: "Copied", failedText: "Copy it by hand" };

function clipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });
}
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("CopyCommand", () => {
  it("copies exactly the command and says Copied for 2 seconds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard({ writeText });
    const { container } = render(<CopyCommand {...props} />);
    const live = container.querySelector("[aria-live='polite']")!;
    expect(live.textContent).toBe("");
    await press("Copy install");
    expect(writeText.mock.calls).toEqual([[COMMAND]]);
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(live.textContent).toBe("Copied");
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("button", { name: "Copy install" })).toBeTruthy();
    expect(live.textContent).toBe("");
  });

  it("a second press starts the 2 seconds again", async () => {
    clipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    render(<CopyCommand {...props} />);
    await press("Copy install");
    act(() => vi.advanceTimersByTime(1500));
    await press("Copied");
    act(() => vi.advanceTimersByTime(1500));
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it.each([
    ["refused", { writeText: () => Promise.reject(new DOMException("no", "NotAllowedError")) }],
    ["missing", undefined],
  ])("shows the command as text when the clipboard is %s", async (_, value) => {
    clipboard(value);
    render(<CopyCommand {...props} />);
    await press("Copy install");
    expect(screen.getByRole("alert").textContent).toBe("Copy it by hand");
    const text = screen.getByText(COMMAND);
    expect(text.tagName).toBe("CODE");
    expect(text.textContent).toBe(COMMAND);
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByText(COMMAND)).toBeTruthy();
  });
});
