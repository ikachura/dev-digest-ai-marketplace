import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { App } from "./App.tsx";
import { strings } from "./strings.ts";
import { BUILD_ID } from "./test/fixtures.ts";
import type { CatalogIndex, Releases, Stats } from "./types.ts";

const SCRIPTS = resolve(import.meta.dirname, "../../scripts");

/** The real index script on the sample repository: its files must load and show in the real site. */
describe("files of build-index.mjs", () => {
  let folder: string;
  let out: string;
  const read = <T>(path: string) => JSON.parse(readFileSync(join(out, path), "utf8")) as T;

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "catalog-contract-"));
    const repo = join(folder, "repo");
    out = join(folder, "public");
    execFileSync(process.execPath, [join(SCRIPTS, "build-index.fixture.mjs"), repo], { stdio: "pipe" });
    execFileSync(process.execPath, [join(SCRIPTS, "build-index.mjs"), "--root", repo, "--out", out], { stdio: "pipe" });
  }, 60_000);
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  function openSite(hash: string) {
    const { buildId } = read<CatalogIndex>("index.json");
    // The tests compile the page code with their own build ID; only files of the script's one build get it
    vi.stubGlobal("fetch", async (url: string) => {
      const path = url.split("?", 1)[0]!;
      if (!existsSync(join(out, path))) return new Response("", { status: 404 });
      const data = read<{ buildId: string }>(path);
      return Response.json(data.buildId === buildId ? { ...data, buildId: BUILD_ID } : data);
    });
    window.history.replaceState(null, "", hash);
    render(createElement(App));
  }

  it("show the home screen", async () => {
    const stats = read<Stats>("stats.json");
    const newest = read<Releases>("releases.json").items[0]!;
    openSite("#/");
    const plugins = within(await screen.findByRole("region", { name: strings.home.plugins }));
    expect(await plugins.findByRole("link", { name: "review-kit" })).toBeTruthy();
    expect(plugins.getAllByRole("heading", { level: 3 })).toHaveLength(stats.plugins);
    expect(screen.getByRole("link", { name: `${stats.skills} ${strings.typeGroups.skill}` })).toBeTruthy();
    const news = within(screen.getByRole("region", { name: strings.home.whatsNew })).getAllByRole("listitem");
    expect(news[0]!.textContent).toContain(newest.plugin);
    expect(news[0]!.textContent).toContain(newest.version);
  });

  it("show the search screen with every entry and find one", async () => {
    const { entries } = read<CatalogIndex>("index.json");
    expect(readdirSync(join(out, "bodies"))).toEqual(expect.arrayContaining(["agent", "plugin", "skill"]));
    openSite("#/search");
    expect(await screen.findByText(strings.search.results(entries.length))).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(entries.length);
  });
});
