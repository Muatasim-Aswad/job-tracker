export const copy = {
  jobAlerts: {
    open: (count: number) => `Open new jobs (${count})`,
  },
  gmail: {
    openTheUnaffectedJobsInBackgroundTabs: "Open the unaffected jobs in background tabs",
  },
  web: {
    posted: "Posted ",
    closedToApplications: "closed to applications",
    applicationsUnavailable: "Applications unavailable",
    blockedCompany: "blocked company",
    applicationsHaveSaturatedLinkedInStopsCountingAt: (APPLY_CLICK_CAP: number) =>
      `Applications have saturated — LinkedIn stops counting at ${APPLY_CLICK_CAP}`,
    peopleClickedApply: (count: number | string) => `${count} people clicked apply`,
  },
} as const;
