import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Popup } from "./Popup";
import { indeedPostingFromTab } from "./indeedPosting";

const browser = vi.hoisted(() => {
  const query = vi.fn();
  const event = { addListener: vi.fn(), removeListener: vi.fn() };
  const chrome = {
    tabs: { query },
    runtime: {
      getManifest: () => ({}),
      onMessage: event,
      sendMessage: (_message: unknown, callback?: () => void) => {
        callback?.();
        return Promise.resolve();
      },
    },
    storage: {
      onChanged: event,
      local: { get: (_key: string, callback: (data: object) => void) => callback({}) },
    },
  };
  vi.stubGlobal("chrome", chrome);
  return { chrome, query };
});

const postingId = "0000000000000042";
const postingUrl = `https://nl.indeed.com/viewjob?jk=${postingId}`;
const trackedJob = {
  id: "job-1",
  title: "Platform Engineer",
  company: "Example Company",
  status: "applied",
  listings: [{ platform: "indeed", platform_id: postingId, url: postingUrl }],
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("chrome", browser.chrome);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  browser.query.mockImplementation((_filter, callback) =>
    callback([
      {
        url: `${postingUrl}&from=shareddesktop_copy#description`,
        title: "Platform Engineer - Amsterdam - Indeed.com",
      },
    ]),
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function stubTracker(lookupStatus: 200 | 404) {
  const fetcher = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === "/api/meta/note-titles") return Response.json([]);
    if (url.pathname === "/api/listings/lookup") {
      expect(url.searchParams.get("platform")).toBe("indeed");
      expect(url.searchParams.get("platform_id")).toBe(postingId);
      return Response.json({ job_id: trackedJob.id }, { status: lookupStatus });
    }
    if (url.pathname === "/api/jobs/job-1") {
      return Response.json({ ...trackedJob, status: lookupStatus === 200 ? "applied" : "new" });
    }
    if (url.pathname === "/api/listings" && init?.method === "POST") {
      return Response.json({ job_id: trackedJob.id });
    }
    throw new Error(`Unexpected request to ${url.pathname}`);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

async function clickSave() {
  const button = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === "Save Indeed job",
  );
  expect(button).toBeDefined();
  await act(async () => button!.click());
}

it("opens the matching tracked job without writing to it", async () => {
  const fetcher = stubTracker(200);
  await act(async () => root.render(<Popup />));
  await clickSave();

  expect(container.querySelector("#detail")?.textContent).toContain("Platform Engineer");
  expect(container.querySelector("#detail")?.textContent).toContain("Applied");
  expect(fetcher.mock.calls.every(([, init]) => init?.method !== "POST")).toBe(true);
});

it("prefills the add form and saves a new listing under the existing Indeed key format", async () => {
  const fetcher = stubTracker(404);
  await act(async () => root.render(<Popup />));
  await clickSave();

  const title = container.querySelector<HTMLInputElement>("#add-form input");
  const url = container.querySelector<HTMLInputElement>('#add-form input[type="url"]');
  expect(title?.value).toBe("Platform Engineer");
  expect(url?.value).toBe(postingUrl);
  expect(url?.readOnly).toBe(true);
  expect(fetcher.mock.calls.every(([, init]) => init?.method !== "POST")).toBe(true);

  await clickSave();

  const write = fetcher.mock.calls.find(([, init]) => init?.method === "POST");
  const body = write?.[1]?.body;
  if (typeof body !== "string") throw new Error("Expected a JSON listing request");
  expect(JSON.parse(body)).toEqual({
    platform: "indeed",
    platform_id: postingId,
    url: postingUrl,
    capture_kind: "partial",
    via: "manual",
    title: "Platform Engineer",
  });
  expect(container.querySelector("#detail")?.textContent).toContain("New");
});

it("keeps the normal add form on an Indeed search result", async () => {
  browser.query.mockImplementation((_filter, callback) =>
    callback([{ url: `https://nl.indeed.com/jobs?vjk=${postingId}` }]),
  );
  const fetcher = stubTracker(404);
  await act(async () => root.render(<Popup />));
  expect(container.textContent).not.toContain("Save Indeed job");

  await act(async () => container.querySelector<HTMLButtonElement>("#add-toggle")!.click());
  expect(container.querySelector("#add-form")?.textContent).toContain("Add job");
  expect(fetcher.mock.calls.some(([url]) => url.includes("/listings"))).toBe(false);
});

it.each(["www", "ie", "es", "nl"])("keeps the original Indeed host (%s)", (country) => {
  const url = `https://${country}.indeed.com/viewjob?jk=${postingId}`;
  expect(indeedPostingFromTab({ url } as chrome.tabs.Tab)).toMatchObject({
    url,
    platform: "indeed",
    platform_id: postingId,
    suggestedTitle: "",
  });
});

it.each([
  `https://nl.indeed.com/jobs?vjk=${postingId}`,
  `https://nl.indeed.com/rc/clk?jk=${postingId}`,
  `https://nl.indeed.com.example.com/viewjob?jk=${postingId}`,
  `https://nl.indeed.com/viewjob?jk=${postingId}&jk=${postingId}`,
  "https://nl.indeed.com/viewjob",
  "https://nl.indeed.com/viewjob?jk=invalid",
])("ignores unsupported or ambiguous URLs (%s)", (url) => {
  expect(indeedPostingFromTab({ url } as chrome.tabs.Tab)).toBeNull();
});
