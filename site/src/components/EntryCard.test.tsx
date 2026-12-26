import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { strings } from "../strings.ts";
import { makeAgent, makePlugin, makeSiteFiles, makeSkill, stubSite } from "../test/fixtures.ts";

const plugin = makePlugin({ name: "alpha-tools", version: "2.1.0", tagged: false, status: "experimental" });
const skill = makeSkill({ name: "code-review", description: "Reviews the architecture of a change." });
const agent = makeAgent({ name: "reader" });

async function searchFor(query: string) {
  stubSite(makeSiteFiles([plugin, skill, agent]));
  window.history.replaceState(null, "", `#/search?q=${encodeURIComponent(query)}`);
  render(<App />);
  await screen.findByRole("heading", { name: strings.search.resultsHeading });
}

const cardOf = (name: string) => screen.getByRole("link", { name }).closest("li")!;
const marked = (card: HTMLElement) => [...card.querySelectorAll("mark")].map((mark) => mark.textContent);

describe("EntryCard", () => {
  it.each([["code-review", "skill", "skill"], ["reader", "agent", "agent"]] as const)("%s names its plugin, with that plugin's version, status and command", async (name, type, id) => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    await searchFor("");
    const card = cardOf(name);
    expect(card.textContent).toContain(strings.types[type]);
    expect(card.textContent).toContain(strings.card.partOf("alpha-tools"));
    expect(card.textContent).toContain(strings.install.installs("alpha-tools"));
    expect(card.textContent).toContain("2.1.0");
    expect(card.textContent).toContain(strings.common.notTaggedYet);
    expect(card.textContent).toContain(strings.statuses.experimental);
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(`#/artifact/${id}:alpha-tools:${name}`);

    await user.click(card.querySelector("button")!);
    expect(writeText).toHaveBeenCalledExactlyOnceWith("/plugin install alpha-tools@dev-digest-ai-marketplace");
    expect(window.location.hash).toBe("#/search?q=");
  });

  it("has no mark for a tagged version", async () => {
    stubSite(makeSiteFiles([makePlugin()]));
    window.history.replaceState(null, "", "#/search");
    render(<App />);
    await screen.findByRole("link", { name: "alpha-tools" });
    expect(screen.queryByText(strings.common.notTaggedYet)).toBeNull();
  });

  it.each([
    ["an exact word", "review", ["review", "Reviews"]],
    ["the beginning of a word", "archi", ["architecture"]],
    ["a mistyped word", "architecure", ["architecture"]],
    ["two words", "code change", ["code", "change"]],
  ])("highlights %s", async (_, query, expected) => {
    await searchFor(query);
    expect(marked(cardOf("code-review"))).toEqual(expected);
  });
});
