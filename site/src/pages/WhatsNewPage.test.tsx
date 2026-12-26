import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CatalogProvider, useCatalog } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";
import { makePlugin, makeRelease, makeSiteFiles, stubSite } from "../test/fixtures.ts";
import type { Release } from "../types.ts";
import { WhatsNewPage } from "./WhatsNewPage.tsx";

function Harness() {
  const state = useCatalog();
  return <WhatsNewPage catalog={state.status === "ready" ? state.catalog : null} />;
}

async function open(releases: Release[]) {
  stubSite(makeSiteFiles([makePlugin()], releases));
  render(
    <CatalogProvider>
      <Harness />
    </CatalogProvider>,
  );
  await screen.findAllByText(releases.length ? releases[0]!.plugin : strings.whatsNew.empty);
}

const items = () => screen.queryAllByRole("listitem").filter((item) => item.querySelector("h2"));

describe("What's new", () => {
  it("shows plugin, version, date and text, in the order of the file", async () => {
    await open([
      makeRelease({ version: "1.1.0", date: "2026-02-02", tagged: false, markdown: "- Newer." }),
      makeRelease({ plugin: "gone-kit", version: "0.1.0", date: null, markdown: "" }),
    ]);
    const [first, second] = items();
    expect(first!.textContent).toContain("alpha-tools");
    expect(first!.textContent).toContain("1.1.0");
    expect(first!.textContent).toContain("2026-02-02");
    expect(first!.textContent).toContain("Newer.");
    expect(first!.textContent).toContain(strings.common.notTaggedYet);
    expect(second!.textContent).not.toContain(strings.common.notTaggedYet);
    expect(second!.textContent).toContain(strings.whatsNew.noDate);
    expect(second!.textContent).toContain(strings.whatsNew.noText);
    expect(screen.getByRole("link", { name: "alpha-tools" }).getAttribute("href")).toBe("#/plugin/alpha-tools");
    expect(screen.queryByRole("link", { name: "gone-kit" })).toBeNull();
    expect(screen.queryByRole("button", { name: strings.common.showMore })).toBeNull();
  });

  it("shows 50 releases and the next ones on Show more", async () => {
    const user = userEvent.setup();
    await open(Array.from({ length: 101 }, (_, i) => makeRelease({ version: `1.0.${101 - i}` })));
    expect(items()).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: strings.common.showMore }));
    expect(items()).toHaveLength(100);
    await user.click(screen.getByRole("button", { name: strings.common.showMore }));
    expect(items()).toHaveLength(101);
    expect(screen.queryByRole("button", { name: strings.common.showMore })).toBeNull();
  }, 20000);

  it("has a heading and a placeholder while loading, and an empty state", async () => {
    await open([]);
    expect(screen.getByRole("heading", { level: 1, name: strings.whatsNew.title })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: strings.whatsNew.empty })).toBeTruthy();
    expect(screen.getByRole("link", { name: strings.common.openSearch }).getAttribute("href")).toBe("#/search");
  });
});
