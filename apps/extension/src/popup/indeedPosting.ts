import type { PopupListing } from "./types";

export interface IndeedPosting extends PopupListing {
  platform: "indeed";
  url: string;
  suggestedTitle: string;
}

export function indeedPostingFromTab(tab: chrome.tabs.Tab | undefined): IndeedPosting | null {
  if (!tab?.url) return null;

  let url: URL;
  try {
    url = new URL(tab.url);
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    !/^(?:(?:www|[a-z]{2})\.)?indeed\.com$/.test(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    url.pathname !== "/viewjob"
  ) {
    return null;
  }

  const [key, ...duplicates] = url.searchParams.getAll("jk");
  if (!key || duplicates.length || !/^[a-f0-9]{16}$/.test(key)) return null;

  return {
    platform: "indeed",
    platform_id: key,
    url: `${url.origin}/viewjob?jk=${key}`,
    suggestedTitle: tab.title?.match(/^(.+) - .+ - Indeed\.com$/)?.[1]?.trim() ?? "",
  };
}
