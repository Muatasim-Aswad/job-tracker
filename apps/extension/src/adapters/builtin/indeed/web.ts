import type { Adapter } from "../../types";
import type { ListingRecord } from "../../../messages";
import { JobFunnel } from "@job-tracker/shared/funnel";
import { copy } from "../../../engine/copy";
import {
  autoEmit,
  captureListingOnce,
  checkMatches,
  closeMatchPopover,
  elementToText,
  handleDetailShortcut,
  injectDetailButtons,
  isCompanyBlocked,
  keywordFindings,
  markListingClosed,
  refreshStates,
  renderDetailTools,
  renderJob,
  stateOf,
} from "../../../engine";
import { postedFromExact } from "../../posted";

const PLATFORM = "indeed";
const PREFIX = "IN-";
const JOB_ID = /^[a-f0-9]{16}$/;
const MODERN_ROOT = '[data-testid="viewjob-main-content"]';
const MODERN_HEADER = '[data-testid="desktop-job-header"]';
const MODERN_DESCRIPTION = '[data-testid="viewjob-job-content"] .simple-job-description-html';
const CLASSIC_HEADER = ".jobsearch-JobInfoHeader";
const CLASSIC_TITLE =
  '[data-testid="jobsearch-JobInfoHeader-title"], .jobsearch-JobInfoHeader-title';
const EXPIRED =
  /^(?:this job has expired|this job is no longer available|deze vacature is verlopen|deze vacature is niet meer beschikbaar|esta oferta (?:ha caducado|ya no está disponible))[.!]?$/i;
const APPLIED = /^(?:applied|gesolliciteerd|ya te has postulado|solicitud enviada)[.!]?$/i;

const isIndeedHost = (host: string) => host === "indeed.com" || host.endsWith(".indeed.com");

function postingAddress(url: URL) {
  if (url.protocol !== "https:" || !isIndeedHost(url.hostname) || url.pathname !== "/viewjob") {
    return null;
  }
  const [id, ...extras] = url.searchParams.getAll("jk");
  if (!id || extras.length || !JOB_ID.test(id)) return null;
  return {
    platform: PLATFORM,
    platform_id: id,
    url: `${url.origin}/viewjob?jk=${id}`,
  };
}

function currentPosting() {
  const posting = postingAddress(new URL(location.href));
  if (!posting) return null;
  // Indeed publishes this URL with the rendered posting. A mismatched key means
  // the old content is still on screen after a client-side navigation.
  const published = document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content;
  if (published) {
    const url = URL.parse(published, location.href);
    const rendered = url && postingAddress(url);
    if (rendered && rendered.platform_id !== posting.platform_id) return null;
  }
  return posting;
}

function visible(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (
      node.matches('[hidden], [aria-hidden="true"]') ||
      style.display === "none" ||
      style.visibility === "hidden"
    )
      return false;
  }
  return true;
}

const text = (node: Node | null | undefined) => node?.textContent?.trim() || null;

function expirationNotice(scope: Document | Element) {
  const candidates = scope.querySelectorAll(
    '[role="alert"], [data-testid*="expired" i], h1, h2, h3, [role="heading"]',
  );
  return (
    [...candidates]
      .map((element) => (visible(element) ? text(element) : null))
      .find((value) => value && EXPIRED.test(value)) ?? null
  );
}

function webLink(link: HTMLAnchorElement | null) {
  if (!link || !link.matches("[href]")) return null;
  const url = URL.parse(link.href);
  return url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
    ? url
    : null;
}

function readDetail() {
  const modern = document.querySelector(MODERN_ROOT);
  const classicTitle = modern ? null : document.querySelector(CLASSIC_TITLE);
  const header = modern?.querySelector(MODERN_HEADER) ?? classicTitle?.closest(CLASSIC_HEADER);
  const heading = modern?.querySelector('[data-testid="vj-job-title"]') ?? classicTitle;
  const title = text(heading);
  if (!header || !heading || !title || !visible(heading)) return null;

  const descriptionElement =
    modern?.querySelector(MODERN_DESCRIPTION) ?? document.querySelector("#jobDescriptionText");
  const description =
    descriptionElement && visible(descriptionElement) ? elementToText(descriptionElement) : null;
  // Classic markup also puts a screen-reader suffix in its title's child span.
  const name =
    classicTitle && heading.firstChild instanceof Text ? text(heading.firstChild) : title;
  const companyArea = header.querySelector(
    '[data-testid="company-info-metadata"], [data-testid="inlineHeader-companyName"], [data-company-name]',
  );
  const companyLink = companyArea?.querySelector<HTMLAnchorElement>('a[href*="/cmp/"]') ?? null;
  const companyRow = modern ? companyArea?.firstElementChild?.firstElementChild : companyArea;
  const company = text(companyLink) ?? text(companyRow);
  const companyUrl = webLink(companyLink);
  const location =
    text(
      header.querySelector(
        '[data-testid="inlineHeader-companyLocation"], [data-testid="jobsearch-JobInfoHeader-companyLocation"]',
      ),
    ) ?? (modern ? text(companyRow?.nextElementSibling) : null);
  const topSalary = text(companyArea?.nextElementSibling?.firstElementChild?.firstElementChild);
  const salary =
    text(document.querySelector("#salaryInfoAndJobType")) ??
    (topSalary && /\p{Sc}/u.test(topSalary) ? topSalary : null);

  const actions = header.querySelector('[data-testid="job-header-actions"]');
  const primary =
    header.querySelector('[data-testid="primary-apply-action"]') ??
    (!modern ? document.getElementById("applyButtonLinkContainer") : null);
  const indeedApply = (primary ?? header).querySelector(
    '[data-testid="viewjob-indeed-apply"], #indeedApplyButton, #indeedApplyButtonContainer button',
  );
  const externalApply = [...(primary?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])].find(
    (link) => {
      const url = webLink(link);
      return url && !isIndeedHost(url.hostname) && text(link) && visible(link);
    },
  );
  const control = indeedApply ?? externalApply ?? primary?.querySelector("button");
  const applied =
    !!control &&
    visible(control) &&
    [control.getAttribute("aria-label"), text(control)].some(
      (label) => label && APPLIED.test(label),
    );
  const closed = expirationNotice(header);
  const open =
    !!control &&
    !applied &&
    visible(control) &&
    !control.matches(':disabled, [aria-disabled="true"]');

  return {
    title: name || title,
    company,
    companyUrl: companyUrl ? companyUrl.origin + companyUrl.pathname : null,
    location,
    salary,
    descriptionElement,
    description,
    actions,
    heading,
    applied,
    closed,
    open,
    applyType: indeedApply ? "easy_apply" : externalApply ? "external" : undefined,
    applyUrl: externalApply?.href,
    posted: postedFromExact(header.querySelector("time[datetime]")?.getAttribute("datetime")),
  };
}

function clearTools(jobId: string | null) {
  const bar = document.querySelector<HTMLElement>(".jh-detail-actions");
  if (jobId && bar?.dataset.jhJobId === jobId) return;
  bar?.remove();
  document.querySelector(".jh-detail-head")?.remove();
  closeMatchPopover();
}

export const indeedAdapter: Adapter = {
  matches: isIndeedHost,
  findCards: () => [],
  naturalKey(id) {
    const platformId = id.slice(PREFIX.length);
    return id.startsWith(PREFIX) && JOB_ID.test(platformId)
      ? { platform: PLATFORM, platform_id: platformId }
      : null;
  },
  onKeyDown(event) {
    const posting = currentPosting();
    handleDetailShortcut(event, posting ? PREFIX + posting.platform_id : null);
  },
  scanDetail() {
    const posting = currentPosting();
    const jobId = posting && PREFIX + posting.platform_id;
    clearTools(jobId);
    if (!posting || !jobId) return;

    const detail = readDetail();
    if (!detail) {
      clearTools(null);
      const notice = expirationNotice(document);
      if (notice) {
        void refreshStates([jobId])
          .then(async (loaded) => {
            if (loaded && stateOf(jobId).status !== "untracked")
              await markListingClosed(jobId, notice);
          })
          .catch(() => {});
      }
      return;
    }

    const { title, company, description, descriptionElement, closed, applied } = detail;
    injectDetailButtons(
      jobId,
      detail.actions ?? detail.heading,
      "afterend",
      "jh-detail-actions--block",
    );
    void checkMatches(jobId, title, company);

    const capture = captureListingOnce(jobId, (): ListingRecord => ({
      ...posting,
      title,
      company,
      apply_type: detail.applyType,
      ...(closed || detail.open
        ? {
            availability: closed ? "closed" : "open",
            availability_message: closed,
            availability_observed_at: new Date().toISOString(),
          }
        : {}),
      meta: {
        description,
        location: detail.location,
        company_url: detail.companyUrl,
        salary: detail.salary,
        apply_url: detail.applyUrl,
        posted_at: detail.posted.at,
        posted_precision: detail.posted.precision,
      },
    }));

    void (async () => {
      const captured = await capture;
      if (!(await refreshStates([jobId], { force: captured }))) return;
      if (currentPosting()?.platform_id !== posting.platform_id) return;
      renderJob(jobId);
      const { status } = stateOf(jobId);
      if (status === "untracked") return;
      if (closed && !description) await markListingClosed(jobId, closed).catch(() => {});
      if (applied && JobFunnel.isForwardMove(status, "applied")) await autoEmit(jobId, "applied");
      else if (description && !closed && status === "new") await autoEmit(jobId, "seen");
    })();

    if (description && descriptionElement) {
      const alerts: string[] = [];
      if (closed) alerts.push(copy.detail.closedToApplications);
      if (isCompanyBlocked(company, PLATFORM)) alerts.push(copy.detail.blockedCompany);
      renderDetailTools(
        { findings: keywordFindings(description), alerts },
        (head) => descriptionElement.before(head),
        () => {
          const live = readDetail();
          if (!live?.description || currentPosting()?.platform_id !== posting.platform_id)
            return null;
          const heading = [live.title, live.company].filter(Boolean).join(" — ");
          return [heading, posting.url, "", live.description].join("\n");
        },
      );
    }
  },
};
