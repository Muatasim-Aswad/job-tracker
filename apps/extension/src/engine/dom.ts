// Pure DOM/text helpers depend only on keyword logic, avoiding engine/adapter cycles.
import { type KeywordFinding, getPolicyRevision } from "./keywords.js";
import { ICON } from "../icons.js";
import { copy } from "./copy.js";

// Null-safe text reader for a selector — used across sites when scraping detail.
export function detailText(sel: string) {
  return document.querySelector(sel)?.textContent?.trim() || null;
}

// Block boundaries need newlines: adjacent p/li textContent otherwise joins unrelated words.
const BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "LI",
  "UL",
  "OL",
  "TR",
  "SECTION",
  "ARTICLE",
  "BLOCKQUOTE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
]);

// Flatten an element to readable text: block boundaries become newlines, and any
// collapse toggle (a <button>/[role=button] "show more" control) is dropped so its
// label isn't appended. The trailing-token strip is an ellipsis-anchored safety net
// for an SDUI "…more" that slips through. Operates on a clone, never the live page.
export function elementToText(root: Element | null) {
  if (!root) return null;
  const clone = root.cloneNode(true) as Element;
  clone
    .querySelectorAll('button, [role="button"], script, style, template')
    .forEach((el) => el.remove());
  let out = "";
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.nodeValue!.replace(/\s+/g, " ");
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if ((child as Element).tagName === "BR") {
          out += "\n";
          continue;
        }
        const block = BLOCK_TAGS.has((child as Element).tagName);
        if (block && out && !out.endsWith("\n")) out += "\n";
        walk(child);
        if (block && out && !out.endsWith("\n")) out += "\n";
      }
    }
  };
  walk(clone);
  return (
    out
      .replace(/ *\n */g, "\n")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/\s*(?:…|\.{3})\s*(?:see |show )?more\s*$/i, "")
      .trim() || null
  );
}

// A banner is a function of two things — the job on screen and the policy that matched
// it — so both belong in the cache key any caller reuses one by.
export function bannerFingerprint() {
  return `${location.href}#p${getPolicyRevision()}`;
}

// Include scraped findings in the cache key because detail facts arrive across multiple scans.
export function bannerSignature(content: BannerContent) {
  return `${bannerFingerprint()}#${bannerKey(content)}`;
}

// What the banner shows, flattened. A finding is identified by its rule and matched
// word, so shifting context around the same match is not a change worth rebuilding for.
function bannerKey(content: BannerContent) {
  const chips = (content.chips ?? []).map((c) => `${c.tone ?? ""}:${c.text}`);
  const findings = (content.findings ?? []).map((f) => `${f.ruleId}:${f.match}`);
  return [...chips, ...findings, ...(content.alerts ?? [])].join("|");
}

// Banner dedup: true if a still-valid banner is already up, so the caller can skip
// rebuilding. Otherwise clears the superseded one. Passing the scraped content checks
// against the stricter bannerSignature key; omitting it asks only about the job and
// policy, which is all a caller that has not scraped yet can answer for.
export function bannerCurrent(content?: BannerContent) {
  const existing = document.querySelector(".jh-detail-banner") as HTMLElement | null;
  const current =
    existing?.dataset.jhFingerprint === bannerFingerprint() &&
    (!content || existing?.dataset.jhContent === bannerKey(content));
  if (current) return true;
  existing?.remove();
  return false;
}

// Tone requires directional evidence; title holds the full wording behind a compact label.
export interface BannerChip {
  text: string;
  tone?: "good" | "warn" | "faded";
  title?: string;
}

// The three things a banner can say, each rendered as its own box:
//   chips    — routine facts, present on every job (posting age, apply clicks)
//   findings — the keyword matches the user asked to be shown, with JD context
//   alerts   — something is genuinely wrong; ⚠ appears here and nowhere else
// Separate boxes because one warning frame around all three would flag every job.
export interface BannerContent {
  chips?: BannerChip[];
  findings?: KeywordFinding[];
  alerts?: string[];
}

export function renderDetailTools(
  content: BannerContent,
  place: (head: HTMLElement) => void,
  readCopyText: () => string | null,
) {
  const signature = bannerSignature(content);
  const existing = document.querySelector<HTMLElement>(".jh-detail-head");
  if (existing?.dataset.jhSignature === signature) return;
  existing?.remove();

  const head = document.createElement("div");
  head.className = "jh-detail-head";
  head.dataset.jhSignature = signature;
  placeBanner(content, head, { position: "append" });
  head.appendChild(makeCopyButton(readCopyText));
  place(head);
}

function makeCopyButton(readCopyText: () => string | null): HTMLElement {
  const labelText = copy.detail.copyDescription;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "jh-banner-copy";
  button.title = copy.detail.copyDetails;
  button.innerHTML = `${ICON.copy}<span class="jh-banner-copy-label">${labelText}</span>`;
  const label = button.querySelector(".jh-banner-copy-label")!;
  let resetTimer: number | undefined;
  const flash = (message: string) => {
    label.textContent = message;
    button.classList.add("jh-copy-flashing");
    clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      label.textContent = labelText;
      button.classList.remove("jh-copy-flashing");
    }, 1500);
  };
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const text = readCopyText();
    if (!text) {
      flash(copy.detail.nothingToCopy);
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => flash(copy.detail.copied),
      () => flash(copy.detail.copyFailed),
    );
  });
  return button;
}

// Place before anchor or append inside it. Empty banners and missing anchors are no-ops.
// Keep stats, findings, and alerts in fixed order so routine facts do not shift.
export function placeBanner(
  content: BannerContent,
  anchor: Element | null,
  opts?: { position?: "before" | "append" },
) {
  const chips = content.chips ?? [];
  const findings = content.findings ?? [];
  const alerts = content.alerts ?? [];
  if ((!chips.length && !findings.length && !alerts.length) || !anchor) return;

  const banner = document.createElement("div");
  banner.dataset.jhBanner = "1";
  banner.dataset.jhFingerprint = bannerFingerprint();
  banner.dataset.jhContent = bannerKey(content);
  banner.className = "jh-detail-banner";

  if (chips.length) banner.appendChild(statsStrip(chips));
  if (findings.length) banner.appendChild(findingsBox(findings));
  if (alerts.length) banner.appendChild(alertBox(alerts));

  if (opts?.position === "append") anchor.appendChild(banner);
  else anchor.parentNode!.insertBefore(banner, anchor);
}

function statsStrip(chips: BannerChip[]): HTMLElement {
  const strip = document.createElement("div");
  strip.className = "jh-banner-stats";
  for (const c of chips) {
    const chip = document.createElement("span");
    chip.className = "jh-banner-chip" + (c.tone ? ` jh-banner-chip--${c.tone}` : "");
    chip.textContent = c.text;
    if (c.title) chip.title = c.title;
    strip.appendChild(chip);
  }
  return strip;
}

function findingsBox(findings: KeywordFinding[]): HTMLElement {
  const box = document.createElement("div");
  box.className = "jh-banner-findings";
  for (const f of findings) box.appendChild(findingRow(f));
  return box;
}

function alertBox(alerts: string[]): HTMLElement {
  const box = document.createElement("div");
  box.className = "jh-banner-alert";
  const icon = document.createElement("span");
  icon.className = "jh-banner-icon";
  icon.textContent = "⚠";
  const text = document.createElement("span");
  text.textContent = alerts.join(" · ");
  box.append(icon, text);
  return box;
}

// One finding line: a normalized label chip, then the JD context with the matched
// keyword wrapped in <mark>. Built with textContent/createElement only — the JD is
// untrusted page text, so it never touches innerHTML.
function findingRow(f: KeywordFinding): HTMLElement {
  const row = document.createElement("div");
  row.className = "jh-banner-finding";

  const label = document.createElement("span");
  label.className = "jh-banner-label";
  label.textContent = f.label;

  const ctx = document.createElement("span");
  ctx.className = "jh-banner-ctx";
  const mark = document.createElement("mark");
  mark.textContent = f.match;
  ctx.append(document.createTextNode(f.before), mark, document.createTextNode(f.after));

  row.append(label, ctx);
  return row;
}
