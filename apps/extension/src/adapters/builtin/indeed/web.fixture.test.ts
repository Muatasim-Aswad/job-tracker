// @vitest-environment-options {"url": "https://nl.indeed.com/"}
import { beforeEach, expect, it, vi } from "vitest";
import { setAdapters } from "../../../registry";
import { installFakeChrome } from "../../../test-support/fakeChrome";
import { installCssEscape } from "../../../test-support/cssEscape";
import type { BridgeRequest } from "../../../messages";
import { indeedAdapter } from "./web";

let sequence = 0;
let postingId: string;
let postingUrl: string;

function renderJob(applyControl: string, description = "<p>Build reliable services.</p>") {
  document.body.innerHTML = `
    <main data-testid="viewjob-main-content">
      <header data-testid="desktop-job-header">
        <div data-testid="company-info-title-row">
          <h5 role="heading" data-testid="vj-job-title">Platform Engineer</h5>
        </div>
        <div data-testid="company-info-metadata">
          <div>
            <div><a href="/cmp/Example?from=job">Example Company</a></div>
            <div>Amsterdam</div>
          </div>
        </div>
        <div><div><div>€ 4.500 per maand</div></div></div>
        <div data-testid="job-header-actions">
          <div data-testid="primary-apply-action">${applyControl}</div>
        </div>
      </header>
      <section data-testid="viewjob-job-content">
        <h4 data-testid="vj-job-description-heading">Volledige vacaturetekst</h4>
        <div class="simple-job-description-html"><style>.example { color: red }</style>${description}</div>
      </section>
    </main>
    <aside><button>Apply</button><h2>This job has expired</h2></aside>
  `;
}

function tracker(status = "untracked") {
  let state = { status, hidden: false, starred: false };
  const { onMessage, sendMessage } = installFakeChrome();
  onMessage.addListener((raw) => {
    const request = raw as BridgeRequest;
    switch (request.type) {
      case "listing":
        if (state.status === "untracked") state = { ...state, status: "new" };
        return { ok: true, result: {} };
      case "state-batch":
        return {
          ok: true,
          result: request.platform_ids.map((platform_id) => ({ platform_id, ...state })),
        };
      case "event":
        for (const { event } of request.payload.events) {
          if (event === "starred") state = { ...state, starred: true };
          else if (event === "hidden") state = { ...state, hidden: true };
          else state = { ...state, status: event };
        }
        return { ok: true, result: state };
      case "matches":
        return { ok: true, result: [{}] };
      case "applied-count":
        return { ok: true, result: { count: 0 } };
      default:
        return { ok: true, result: {} };
    }
  });
  return {
    requests: () => sendMessage.mock.calls.map(([request]) => request as BridgeRequest),
  };
}

beforeEach(() => {
  postingId = String(++sequence).padStart(16, "0");
  postingUrl = `https://nl.indeed.com/viewjob?jk=${postingId}`;
  history.replaceState(null, "", postingUrl + "&from=example#job");
  document.head.querySelector('meta[property="og:url"]')?.remove();
  document.body.replaceChildren();
  setAdapters([indeedAdapter]);
  installCssEscape();
});

it("captures the standalone detail and mounts the same tracker controls", async () => {
  const { requests } = tracker();
  renderJob(
    '<a data-testid="viewjob-indeed-apply" href="https://smartapply.indeed.com/example">Solliciteer via Indeed</a>',
  );
  indeedAdapter.scanDetail!();

  const bar = document.querySelector<HTMLElement>(".jh-detail-actions")!;
  expect(bar.dataset.jhJobId).toBe("IN-" + postingId);
  expect(bar.previousElementSibling?.getAttribute("data-testid")).toBe("job-header-actions");
  for (const hook of [
    ".jh-btn-star",
    ".jh-btn-hide",
    ".jh-btn-skip",
    ".jh-btn-open",
    ".jh-btn-block",
    "select",
  ])
    expect(bar.querySelector(hook)).not.toBeNull();
  expect(document.querySelector(".jh-banner-copy")).not.toBeNull();
  expect(document.querySelector("aside .jh-actions")).toBeNull();

  await vi.waitFor(() => {
    expect(requests()).toContainEqual(
      expect.objectContaining({
        type: "event",
        payload: expect.objectContaining({ events: [expect.objectContaining({ event: "seen" })] }),
      }),
    );
    expect(bar.querySelector(".jh-btn-match")).not.toBeNull();
  });
  const listing = requests().find((request) => request.type === "listing");
  expect(listing?.payload).toMatchObject({
    platform: "indeed",
    platform_id: postingId,
    url: postingUrl,
    title: "Platform Engineer",
    company: "Example Company",
    capture_kind: "detail",
    apply_type: "easy_apply",
    availability: "open",
    meta: {
      description: "Build reliable services.",
      location: "Amsterdam",
      company_url: "https://nl.indeed.com/cmp/Example",
      salary: "€ 4.500 per maand",
    },
  });

  bar.querySelector<HTMLButtonElement>(".jh-btn-star")!.click();
  await vi.waitFor(() =>
    expect(
      requests().some(
        (request) => request.type === "event" && request.payload.events[0].event === "starred",
      ),
    ).toBe(true),
  );
  const shortcut = new KeyboardEvent("keydown", { key: "t", altKey: true, cancelable: true });
  await vi.waitFor(() =>
    expect(bar.querySelector(".jh-btn-star")?.classList.contains("jh-on")).toBe(true),
  );
  indeedAdapter.onKeyDown!(shortcut);
  await vi.waitFor(() =>
    expect(
      requests().some(
        (request) => request.type === "event" && request.payload.events[0].event === "to_apply",
      ),
    ).toBe(true),
  );
  expect(shortcut.defaultPrevented).toBe(true);

  indeedAdapter.scanDetail!();
  expect(document.querySelectorAll(".jh-detail-actions")).toHaveLength(1);
  expect(requests().filter((request) => request.type === "listing")).toHaveLength(1);
});

it("uses the applied button state as evidence and leaves availability unknown", async () => {
  const { requests } = tracker();
  renderJob('<button data-testid="viewjob-indeed-apply" disabled>Gesolliciteerd</button>');
  indeedAdapter.scanDetail!();
  await vi.waitFor(() =>
    expect(
      requests().some(
        (request) => request.type === "event" && request.payload.events[0].event === "applied",
      ),
    ).toBe(true),
  );
  expect(
    requests().find((request) => request.type === "listing")?.payload.availability,
  ).toBeUndefined();
  expect(
    requests().some(
      (request) => request.type === "event" && request.payload.events[0].event === "seen",
    ),
  ).toBe(false);
});

it("waits for lazy details and preserves the external application link", async () => {
  const { requests } = tracker();
  const destination = "https://example.com/careers/42";
  renderJob(`<a href="${destination}">Apply on company site</a>`, "");
  indeedAdapter.scanDetail!();
  expect(requests().some((request) => request.type === "listing" || request.type === "event")).toBe(
    false,
  );

  document.querySelector(".simple-job-description-html")!.append("Maintain the build.");
  indeedAdapter.scanDetail!();
  await vi.waitFor(() => {
    const listing = requests().find((request) => request.type === "listing");
    expect(listing?.payload).toMatchObject({
      apply_type: "external",
      meta: { description: "Maintain the build.", apply_url: destination },
    });
  });
});

it("records an explicit closure for an existing posting without capturing the error page", async () => {
  const { requests } = tracker("to_apply");
  document.body.innerHTML = "<main><h1>Deze vacature is verlopen</h1></main>";
  indeedAdapter.scanDetail!();
  await vi.waitFor(() => {
    const listing = requests().find((request) => request.type === "listing");
    expect(listing?.payload).toMatchObject({
      platform: "indeed",
      platform_id: postingId,
      capture_kind: "partial",
      availability: "closed",
      availability_message: "Deze vacature is verlopen",
    });
  });
  expect(document.querySelector(".jh-detail-actions")).toBeNull();
  expect(requests().some((request) => request.type === "event")).toBe(false);
});

it.each(["/jobs?vjk=", "/rc/clk?jk=", "/viewjob-extra?jk="])("leaves %s untouched", (path) => {
  const { requests } = tracker();
  history.replaceState(null, "", path + postingId);
  renderJob('<button data-testid="viewjob-indeed-apply">Apply</button>');
  indeedAdapter.scanDetail!();
  expect(document.querySelector(".jh-detail-actions")).toBeNull();
  expect(requests()).toHaveLength(0);
});

it("clears the previous job's controls and waits for matching rendered identity", () => {
  const { requests } = tracker();
  renderJob('<button data-testid="viewjob-indeed-apply">Apply</button>');
  indeedAdapter.scanDetail!();
  expect(document.querySelector(".jh-detail-actions")).not.toBeNull();

  const meta = document.createElement("meta");
  meta.setAttribute("property", "og:url");
  meta.content = postingUrl;
  document.head.append(meta);
  history.replaceState(null, "", "/viewjob?jk=0000000000000099");
  indeedAdapter.scanDetail!();
  expect(document.querySelector(".jh-detail-actions, .jh-detail-head")).toBeNull();
  expect(requests().filter((request) => request.type === "listing")).toHaveLength(1);
});
