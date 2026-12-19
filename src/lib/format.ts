import type { ClassValue } from "clsx";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const currencyFormatters = new Map<string, Intl.NumberFormat>();

export const formatMoney = (amount: number, currency = "IDR") => {
  let formatter = currencyFormatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-ID", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "IDR" ? 0 : 2,
    });
    currencyFormatters.set(currency, formatter);
  }
  return formatter.format(amount);
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

const toDate = (value: Date | number | string) =>
  value instanceof Date ? value : new Date(value);

export const formatDate = (value: Date | number | string) =>
  dateFormatter.format(toDate(value));
export const formatTime = (value: Date | number | string) =>
  timeFormatter.format(toDate(value));
export const formatDateTime = (value: Date | number | string) =>
  `${dateTimeFormatter.format(toDate(value))} WIB`;

export const formatPercent = (value: number) =>
  `${Math.round(value * 1000) / 10}%`;

export const humanize = (code: string) =>
  code
    .toLowerCase()
    .split("_")
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
