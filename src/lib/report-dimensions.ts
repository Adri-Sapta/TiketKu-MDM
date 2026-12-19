export const REPORT_DIMENSIONS = [
  "event",
  "category",
  "city",
  "method",
] as const;
export type ReportDimension = (typeof REPORT_DIMENSIONS)[number];
