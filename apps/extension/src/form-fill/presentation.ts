import { copy } from "./copy";
import { SDUI_STEP_CONTENT, stepHeading } from "./linkedin.js";
import type { FieldState, PresentedField } from "./types.js";

const UI_ATTRIBUTE = "data-jh-ff-ui";
const PANEL_ATTRIBUTE = "data-jh-ff-panel";
const MARKER_ATTRIBUTE = "data-jh-ff-marker";
const SHADOW_STYLE_ATTRIBUTE = "data-jh-ff-shadow-styles";

const SYMBOL: Record<FieldState, string> = {
  filled: "✓",
  already: "✓",
  remembered: "◷",
  cleared: "–",
  kept: "–",
  reverted: "↶",
  confirmation: "?",
  differs: "!",
  attention: "!",
  unresolved: "○",
  ignored: "–",
  manual: "◇",
  failed: "!",
  error: "!",
};

function counts(fields: PresentedField[]) {
  return {
    filled: fields.filter((field) => field.state === "filled").length,
    remembered: fields.filter((field) => field.state === "remembered").length,
    cleared: fields.filter((field) => field.state === "cleared").length,
    kept: fields.filter((field) => field.state === "kept").length,
    reverted: fields.filter((field) => field.state === "reverted").length,
    matching: fields.filter((field) => field.state === "already").length,
    attention: fields.filter((field) =>
      ["confirmation", "differs", "attention", "unresolved", "failed", "error"].includes(
        field.state,
      ),
    ).length,
    manual: fields.filter((field) => field.state === "manual" || field.state === "ignored").length,
  };
}

function panelStyles(): string {
  return `
    :host { all: initial; color-scheme: light dark; }
    details { box-sizing: border-box; margin: 12px 0; border: 1px solid #8c9bab; border-radius: 8px;
      background: Canvas; color: CanvasText; font: 13px/1.4 system-ui, sans-serif; }
    summary { cursor: pointer; padding: 10px 12px; font-weight: 650; list-style-position: inside; }
    summary:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid #0a66c2;
      outline-offset: 2px; }
    .summary { margin-left: 8px; color: GrayText; font-weight: 450; }
    .promise { margin: 0; padding: 0 12px 10px; color: GrayText; }
    ol { margin: 0; border-top: 1px solid #c7cdd3; padding: 8px 12px 10px 32px; }
    li { padding: 3px 0; }
    button { border: 0; padding: 1px 3px; background: transparent; color: inherit; font: inherit;
      text-align: left; cursor: pointer; }
    .field { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
    .jump { flex: 1 1 260px; }
    .actions { display: inline-flex; flex-wrap: wrap; gap: 5px; }
    .action, a { border: 1px solid #8c9bab; border-radius: 5px; padding: 2px 7px;
      color: LinkText; text-decoration: none; }
    .action.primary { border-color: #0a66c2; background: #0a66c2; color: white; }
    .global { margin: 0 12px 10px; }
    .symbol { display: inline-block; width: 18px; font-weight: 700; }
    .detail { color: GrayText; }
    @media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; } }
  `;
}

function markerStyles(): string {
  return `
    .jh-ff-marker { display: inline-flex; align-items: center; gap: 5px; margin: 6px 0 0;
      border: 1px solid #8c9bab; border-radius: 999px; padding: 2px 8px;
      background: #f3f6f8; color: #38434f; font: 600 12px/1.5 system-ui, sans-serif; }
    .jh-ff-marker[data-state="filled"], .jh-ff-marker[data-state="already"],
    .jh-ff-marker[data-state="remembered"] { border-color: #4f8f70; background: #edf7f1;
      color: #24583e; }
    .jh-ff-marker[data-state="attention"], .jh-ff-marker[data-state="confirmation"],
    .jh-ff-marker[data-state="differs"], .jh-ff-marker[data-state="failed"],
    .jh-ff-marker[data-state="error"] { border-color: #9b7229; background: #fff8e6;
      color: #694b18; }
    .jh-ff-marker:focus-visible { outline: 2px solid #0a66c2; outline-offset: 2px; }
    .jh-ff-marker__symbol { font-weight: 800; }
  `;
}

function ensureShadowMarkerStyles(root: HTMLElement): void {
  const tree = root.getRootNode();
  if (!(tree instanceof ShadowRoot) || tree.querySelector(`[${SHADOW_STYLE_ATTRIBUTE}]`)) return;
  const style = root.ownerDocument.createElement("style");
  style.setAttribute(UI_ATTRIBUTE, "");
  style.setAttribute(SHADOW_STYLE_ATTRIBUTE, "");
  style.textContent = markerStyles();
  tree.prepend(style);
}

function ensurePanel(root: HTMLElement): ShadowRoot {
  let host = root.querySelector<HTMLElement>(`[${PANEL_ATTRIBUTE}]`);
  if (!host) {
    host = root.ownerDocument.createElement("div");
    host.setAttribute(UI_ATTRIBUTE, "");
    host.setAttribute(PANEL_ATTRIBUTE, "");
    const heading = stepHeading(root);
    const stepContent = root.querySelector(SDUI_STEP_CONTENT);
    // A direct child of the SDUI dialog competes with the form for width.
    if (heading) heading.after(host);
    else if (stepContent) stepContent.prepend(host);
    else (root.firstElementChild ?? root).after(host);
  }
  return host.shadowRoot ?? host.attachShadow({ mode: "open" });
}

function marker(field: PresentedField): HTMLElement {
  let element = field.container.querySelector<HTMLElement>(`:scope > [${MARKER_ATTRIBUTE}]`);
  if (!element) {
    element = field.container.ownerDocument.createElement("span");
    element.setAttribute(UI_ATTRIBUTE, "");
    element.setAttribute(MARKER_ATTRIBUTE, "");
    element.className = "jh-ff-marker";
    element.tabIndex = 0;
    field.container.appendChild(element);
  }
  element.dataset.state = field.state;
  element.setAttribute("role", "note");
  element.setAttribute(copy.presentation.ariaLabel, copy.presentation.jobTracker(field.label));
  element.replaceChildren(
    Object.assign(field.container.ownerDocument.createElement("span"), {
      className: "jh-ff-marker__symbol",
      textContent: SYMBOL[field.state],
    }),
    Object.assign(field.container.ownerDocument.createElement("span"), {
      textContent: field.label,
    }),
  );
  return element;
}

export interface PresentationOptions {
  undoAll?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function renderPresentation(
  root: HTMLElement,
  fields: PresentedField[],
  options: PresentationOptions = {},
): void {
  ensureShadowMarkerStyles(root);
  const liveIds = new Set(fields.map((field) => field.clientFieldId));
  for (const old of root.querySelectorAll<HTMLElement>(`[${MARKER_ATTRIBUTE}]`)) {
    if (!old.dataset.fieldId || !liveIds.has(old.dataset.fieldId)) old.remove();
  }
  for (const field of fields) marker(field).dataset.fieldId = field.clientFieldId;

  if (fields.length === 0) {
    root.querySelector<HTMLElement>(`[${PANEL_ATTRIBUTE}]`)?.remove();
    return;
  }

  const shadow = ensurePanel(root);
  const summary = counts(fields);
  const details = root.ownerDocument.createElement("details");
  details.open = options.open ?? (summary.attention > 0 || summary.manual > 0);
  const heading = root.ownerDocument.createElement("summary");
  heading.append(copy.presentation.jobTracker2);
  heading.addEventListener("click", (event) => {
    event.preventDefault();
    const open = !details.open;
    if (options.onOpenChange) options.onOpenChange(open);
    else details.open = open;
  });
  const tally = root.ownerDocument.createElement("span");
  tally.className = "summary";
  tally.setAttribute("aria-live", "polite");
  tally.textContent = copy.summary.tally(summary);
  heading.append(tally);
  details.append(heading);
  const promise = root.ownerDocument.createElement("p");
  promise.className = "promise";
  promise.textContent = copy.presentation.jobTrackerNeverContinuesOrSubmitsThisApplication;
  details.append(promise);
  if (options.undoAll) {
    const undo = root.ownerDocument.createElement("button");
    undo.type = "button";
    undo.className = "action global";
    undo.textContent = copy.presentation.undoAllFills;
    undo.addEventListener("click", options.undoAll);
    details.append(undo);
  }
  const list = root.ownerDocument.createElement("ol");
  const priority: Record<FieldState, number> = {
    confirmation: 0,
    differs: 0,
    attention: 0,
    failed: 0,
    error: 0,
    unresolved: 1,
    manual: 2,
    ignored: 2,
    remembered: 3,
    cleared: 3,
    kept: 3,
    reverted: 3,
    filled: 3,
    already: 3,
  };
  const listedFields = fields
    .map((field, index) => ({ field, index }))
    .sort((a, b) => priority[a.field.state] - priority[b.field.state] || a.index - b.index)
    .map(({ field }) => field);
  for (const field of listedFields) {
    const item = root.ownerDocument.createElement("li");
    const row = root.ownerDocument.createElement("div");
    row.className = "field";
    const button = root.ownerDocument.createElement("button");
    button.type = "button";
    button.className = "jump";
    button.addEventListener("click", () => {
      field.container.scrollIntoView({ block: "center", behavior: "auto" });
    });
    const symbol = root.ownerDocument.createElement("span");
    symbol.className = "symbol";
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = SYMBOL[field.state];
    button.append(symbol, copy.summary.field(field.prompt, field.label));
    if (field.detail) {
      const detail = root.ownerDocument.createElement("span");
      detail.className = "detail";
      detail.textContent = copy.summary.detail(field.detail);
      button.append(detail);
    }
    row.append(button);
    if (field.actions?.length || field.dashboardUrl) {
      const actions = root.ownerDocument.createElement("span");
      actions.className = "actions";
      for (const action of field.actions ?? []) {
        const actionButton = root.ownerDocument.createElement("button");
        actionButton.type = "button";
        actionButton.className = `action ${action.kind === "primary" ? "primary" : ""}`;
        actionButton.textContent = action.label;
        actionButton.addEventListener("click", action.run);
        actions.append(actionButton);
      }
      if (field.dashboardUrl) {
        const link = root.ownerDocument.createElement("a");
        link.href = field.dashboardUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = copy.presentation.openInDashboard;
        actions.append(link);
      }
      row.append(actions);
    }
    item.append(row);
    list.append(item);
  }
  details.append(list);
  shadow.replaceChildren(
    Object.assign(root.ownerDocument.createElement("style"), {
      textContent: panelStyles(),
    }),
    details,
  );
}

export function clearPresentation(tree: Document | ShadowRoot): void {
  const shadows = [...tree.querySelectorAll("*")]
    .map((element) => element.shadowRoot)
    .filter((root): root is ShadowRoot => root !== null);
  tree.querySelectorAll(`[${UI_ATTRIBUTE}]`).forEach((element) => element.remove());
  for (const shadow of shadows) clearPresentation(shadow);
}

export function isPresentationMutation(mutation: MutationRecord): boolean {
  if (
    mutation.target instanceof Element &&
    (mutation.target.hasAttribute(UI_ATTRIBUTE) || mutation.target.closest(`[${UI_ATTRIBUTE}]`))
  ) {
    return true;
  }
  const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
  return (
    mutation.type === "childList" &&
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        node instanceof Element &&
        (node.hasAttribute(UI_ATTRIBUTE) || !!node.closest(`[${UI_ATTRIBUTE}]`)),
    )
  );
}
