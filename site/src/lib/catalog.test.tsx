import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  BUILD_ID,
  makeBody,
  makePlugin,
  makeSiteFiles,
  makeSkill,
  sampleEntries,
  stubSite,
  type SiteFiles,
} from "../test/fixtures.ts";
import type { Entry } from "../types.ts";
import { CatalogProvider, commitUrl, sourceUrl, useBody, useCatalog, type Catalog } from "./catalog.tsx";

const first = makeSkill({ name: "first" });
const second = makeSkill({ name: "second" });

function Probe({ entryId }: { entryId?: string }) {
  const state = useCatalog();
  if (state.status === "error") return <button onClick={state.retry}>retry catalog</button>;
  if (state.status !== "ready") return <p>catalog {state.status}</p>;
  const entry = entryId === undefined ? undefined : state.catalog.byId.get(entryId);
  return entry ? <BodyProbe entry={entry} /> : <p>catalog ready: {state.catalog.stats.skills}</p>;
}

function BodyProbe({ entry }: { entry: Entry }) {
  const state = useBody(entry);
  if (state.status === "error") return <button onClick={state.retry}>retry text</button>;
  if (state.status !== "ready") return <p>text {state.status}</p>;
  return <p>{"doc" in state.body ? state.body.doc.markdown : state.body.readme?.markdown}</p>;
}

const show = (entryId?: string) => (
  <CatalogProvider>
    <Probe entryId={entryId} />
  </CatalogProvider>
);

const otherBuild = (file: unknown) => ({ ...(file as object), buildId: "other-build" });

describe("useCatalog", () => {
  it("goes from loading to ready and asks for this build, past the cache", async () => {
    const fetchMock = stubSite();
    render(show());
    expect(screen.getByText("catalog loading")).toBeTruthy();
    expect(await screen.findByText("catalog ready: 1")).toBeTruthy();
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(
      ["index", "releases", "stats"].map((name) => `${name}.json?v=${BUILD_ID}`),
    );
    for (const [, init] of fetchMock.mock.calls) expect(init?.cache).toBe("no-cache");
  });

  it.each(["index.json", "releases.json", "stats.json"])("shows an error without %s, and Retry loads again", async (file) => {
    const files = makeSiteFiles();
    const saved = files[file];
    delete files[file];
    stubSite(files);
    render(show());
    const retry = await screen.findByRole("button", { name: "retry catalog" });
    files[file] = saved;
    await userEvent.click(retry);
    expect(await screen.findByText("catalog ready: 1")).toBeTruthy();
  });

  it("shows an error when the network fails or the answer is not JSON of ours", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const { unmount } = render(show());
    expect(await screen.findByRole("button", { name: "retry catalog" })).toBeTruthy();
    unmount();
    stubSite({ ...makeSiteFiles(), "index.json": null });
    render(show());
    expect(await screen.findByRole("button", { name: "retry catalog" })).toBeTruthy();
  });

  it.each(["index.json", "releases.json", "stats.json"])("is updated when %s comes from another build", async (file) => {
    const files = makeSiteFiles();
    stubSite({ ...files, [file]: otherBuild(files[file]) });
    render(show());
    expect(await screen.findByText("catalog updated")).toBeTruthy();
  });

  it("is updated, not failed, when one file is of another build and another is missing", async () => {
    const files = makeSiteFiles();
    stubSite({ "index.json": otherBuild(files["index.json"]) });
    render(show());
    expect(await screen.findByText("catalog updated")).toBeTruthy();
  });
});

describe("useBody", () => {
  const files = () => makeSiteFiles([makePlugin(), first, second]);

  it("loads the text of the entry", async () => {
    stubSite(files());
    render(show(first.id));
    expect(await screen.findByText("Text of first.")).toBeTruthy();
  });

  it("shows an error for the text only, and Retry loads it again", async () => {
    const site = files();
    delete site[first.body];
    stubSite(site);
    render(show(first.id));
    const retry = await screen.findByRole("button", { name: "retry text" });
    site[first.body] = makeBody(first);
    await userEvent.click(retry);
    expect(await screen.findByText("Text of first.")).toBeTruthy();
  });

  it("changes the whole catalog to updated when the text comes from another build", async () => {
    stubSite({ ...files(), [first.body]: otherBuild(makeBody(first)) });
    render(show(first.id));
    expect(await screen.findByText("catalog updated")).toBeTruthy();
  });

  it("changes to updated when the text is gone after a new build", async () => {
    const site: SiteFiles = files();
    stubSite(site);
    const { rerender } = render(show());
    await screen.findByText("catalog ready: 2");
    delete site[first.body];
    site["index.json"] = otherBuild(site["index.json"]);
    rerender(show(first.id));
    expect(await screen.findByText("catalog updated")).toBeTruthy();
  });

  it("does not show a text with the right build and a wrong id", async () => {
    stubSite({ ...files(), [first.body]: makeBody(second) });
    render(show(first.id));
    expect(await screen.findByRole("button", { name: "retry text" })).toBeTruthy();
    expect(screen.queryByText("Text of second.")).toBeNull();
  });

  /** Text requests answer only when the test says so, also after they were aborted. */
  function stubSlowTexts() {
    const site = files();
    const answers: { path: string; signal: AbortSignal; answer: (response: Response) => void }[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      const path = url.split("?", 1)[0]!;
      if (!path.startsWith("bodies/")) return Promise.resolve(Response.json(site[path]));
      return new Promise<Response>((answer) => answers.push({ path, signal: init.signal!, answer }));
    });
    return answers;
  }

  it("ignores a late answer for an entry that was left", async () => {
    const answers = stubSlowTexts();
    const { rerender } = render(show(first.id));
    await screen.findByText("text loading");
    rerender(show(second.id));
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(answers[0]!.signal.aborted).toBe(true);

    await act(async () => answers[1]!.answer(Response.json(makeBody(second))));
    expect(await screen.findByText("Text of second.")).toBeTruthy();
    await act(async () => answers[0]!.answer(Response.json(makeBody(first))));
    expect(screen.getByText("Text of second.")).toBeTruthy();

    // Back on the first entry the old text is not shown while the new request runs.
    rerender(show(first.id));
    expect(screen.getByText("text loading")).toBeTruthy();
  });

  it("ignores a late answer of an attempt before Retry", async () => {
    const answers = stubSlowTexts();
    const { rerender } = render(show(first.id));
    await screen.findByText("text loading");
    await act(async () => answers[0]!.answer(new Response("", { status: 500 })));
    await userEvent.click(await screen.findByRole("button", { name: "retry text" }));
    await vi.waitFor(() => expect(answers).toHaveLength(2));

    rerender(show(second.id)); // leaves while the second attempt is still open
    await vi.waitFor(() => expect(answers).toHaveLength(3));
    await act(async () => answers[2]!.answer(Response.json(makeBody(second))));
    await act(async () => answers[1]!.answer(new Response("", { status: 500 })));
    expect(screen.getByText("Text of second.")).toBeTruthy();
    expect(answers[1]!.signal.aborted).toBe(true);
  });
});

it("makes GitHub addresses at the catalog commit", () => {
  const { "index.json": index } = makeSiteFiles(sampleEntries()) as { "index.json": Catalog["index"] };
  expect(sourceUrl(index, "plugins/a b/README.md", "blob")).toBe(
    `${index.repoUrl}/blob/${index.commit.sha}/plugins/a%20b/README.md`,
  );
  expect(commitUrl(index)).toBe(`${index.repoUrl}/commit/${index.commit.sha}`);
});
