import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { strings } from "../strings.ts";
import { GettingStartedPage } from "./GettingStartedPage.tsx";

const COMMANDS = [
  ["Terminal", "claude plugin marketplace add ikachura/dev-digest-ai-marketplace --scope project"],
  ["Terminal", "claude plugin install sdd-engineering@dev-digest-ai-marketplace --scope project"],
  ["Claude Code session", "/reload-plugins"],
  ["Terminal", "claude plugin marketplace update dev-digest-ai-marketplace"],
  ["Terminal", "claude plugin update sdd-engineering@dev-digest-ai-marketplace --scope project"],
];

describe("Getting started", () => {
  it("has the five commands in order, each marked with the place where it runs", () => {
    render(<GettingStartedPage />);
    const blocks = [...document.querySelectorAll("figure")].map((figure) => [
      figure.querySelector("figcaption span")!.textContent!.replace("Run in: ", ""),
      figure.querySelector("code")!.textContent,
    ]);
    expect(blocks).toEqual(COMMANDS);
  });

  it("copies each command exactly", async () => {
    const user = userEvent.setup();
    render(<GettingStartedPage />);
    const buttons = screen.getAllByRole("button", { name: strings.gettingStarted.copy });
    expect(buttons).toHaveLength(COMMANDS.length);
    for (const [i, button] of buttons.entries()) {
      await user.click(button);
      expect(await navigator.clipboard.readText()).toBe(COMMANDS[i]![1]);
    }
  });

  it("explains the two updates and links to the release notes of the repository", () => {
    render(<GettingStartedPage />);
    expect(document.body.textContent).toContain("Updating the catalog and updating a plugin are different steps");
    const link = screen.getByRole("link", { name: /stable version/ });
    expect(link.getAttribute("href")).toBe("https://github.com/ikachura/dev-digest-ai-marketplace/blob/main/docs/RELEASES.md");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
