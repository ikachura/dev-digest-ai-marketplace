import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Markdown } from "./Markdown";

const REPO = { repoUrl: "https://github.com/acme/market", gitRef: "abc123" };
const DOC = { path: "plugins/p/README.md", markdown: "[Go to usage](#usage)\n\n## Usage\n\nText" };

describe("Markdown", () => {
  it("scrolls to the heading of its own document and leaves the address unchanged", async () => {
    history.replaceState(null, "", "/#/plugin/p");
    const scrolled: Element[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      scrolled.push(this);
    });
    render(
      <>
        <Markdown doc={DOC} docId="readme" {...REPO} />
        <Markdown doc={DOC} docId="changelog" {...REPO} />
      </>,
    );
    const steps = history.length;

    await userEvent.click(screen.getAllByRole("link", { name: "Go to usage" })[1]);

    const [first, second] = screen.getAllByRole("heading", { name: "Usage" });
    expect(first.id).not.toBe(second.id);
    expect(scrolled).toEqual([second]);
    expect(document.activeElement).toBe(second);
    expect(location.hash).toBe("#/plugin/p");
    expect(history.length).toBe(steps);
  });

  it("does not open a part link in a new tab with the middle button", () => {
    render(<Markdown doc={DOC} docId="readme" {...REPO} />);
    const link = screen.getByRole("link", { name: "Go to usage" });
    const event = createEvent("auxclick", link, { bubbles: true, cancelable: true, button: 1 });
    fireEvent(link, event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves other links to the browser", () => {
    render(<Markdown doc={{ ...DOC, markdown: "[Site](https://example.com)" }} docId="readme" {...REPO} />);
    const link = screen.getByRole("link", { name: "Site" });
    let prevented = true;
    window.addEventListener("click", (event) => {
      prevented = event.defaultPrevented;
      event.preventDefault(); // jsdom cannot navigate
    }, { once: true });
    fireEvent.click(link);
    expect(prevented).toBe(false);
  });
});
