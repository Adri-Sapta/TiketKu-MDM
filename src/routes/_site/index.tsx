import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MapPin, Search } from "lucide-react";
import type { FormEvent } from "react";
import { z } from "zod";
import { DateBlock, EventWhen, Price, TicketStub } from "@/components/common";
import {
  Button,
  buttonClass,
  EmptyState,
  Input,
  Select,
} from "@/components/ui";
import { cityGroups, useRefs } from "@/lib/refs";
import type { CatalogEvent } from "@/server/catalog.fns";
import { listEvents } from "@/server/catalog.fns";

const searchSchema = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  city: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const Route = createFileRoute("/_site/")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => listEvents({ data: deps }),
  component: CatalogPage,
});

const STEPS = [
  ["Reserve a seat", "Your seat is held while you pay, up to 24 hours."],
  ["Pay your way", "Bank transfer, virtual account, QRIS or e-wallet."],
  ["Scan at the gate", "A QR e-ticket appears the moment payment is verified."],
] as const;

function CatalogPage() {
  const events = Route.useLoaderData();
  const search = Route.useSearch();
  const featured = events.find((e) => e.remaining > 0) ?? events[0];
  const filtered = Object.values(search).some(Boolean);

  return (
    <>
      {filtered ? null : (
        <section className="border-line bg-surface border-b">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:py-16">
            <div>
              <h1 className="max-w-xl text-4xl font-black sm:text-5xl">
                Book a seat, pay with confidence, walk in with a QR code.
              </h1>
              <ol className="mt-8 flex flex-col gap-4">
                {STEPS.map(([title, body], i) => (
                  <li className="flex gap-4" key={title}>
                    <span
                      aria-hidden
                      className="tabular border-line flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold"
                    >
                      {i + 1}
                    </span>
                    <div>
                      <p className="font-semibold">{title}</p>
                      <p className="text-ink-soft text-sm">{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            {featured ? <FeaturedTicket event={featured} /> : null}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6" id="events">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-2xl font-bold">
            {filtered ? "Matching events" : "Upcoming events"}
          </h2>
          <p className="text-ink-soft text-sm" data-testid="event-count">
            {events.length} {events.length === 1 ? "event" : "events"}
          </p>
        </div>
        <Filters />
        {events.length ? (
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {events.map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-6">
            <EmptyState title="No events match these filters">
              Try another city or category, or{" "}
              <Link className="text-accent underline" to="/">
                clear the filters
              </Link>
              .
            </EmptyState>
          </div>
        )}
      </section>
    </>
  );
}

function FeaturedTicket({ event }: { event: CatalogEvent }) {
  const { label } = useRefs();
  return (
    <Link
      className="group block rounded-[14px] shadow-[0_24px_48px_-24px_rgb(19_33_63/0.35)]"
      params={{ eventId: event.id }}
      to="/events/$eventId"
    >
      <TicketStub
        cutAt="68%"
        main={
          <div className="flex flex-col gap-5 py-2">
            <p className="text-accent text-sm">
              {label("EVENT_CATEGORY", event.categoryCode)} in{" "}
              {label("CITY", event.cityCode)}
            </p>
            <p className="group-hover:text-accent text-2xl font-bold sm:text-3xl">
              {event.name}
            </p>
            <div className="text-ink-soft flex flex-col gap-1 text-sm">
              <EventWhen startsAt={event.startsAt} />
              <span>{event.venueName}</span>
            </div>
          </div>
        }
        stub={
          <div className="flex flex-col items-start gap-1">
            <span className="text-ink-soft text-xs">From</span>
            <Price
              amount={event.fromPrice}
              className="text-lg"
              currency={event.currencyCode}
            />
            <span className="text-ink-soft mt-3 text-xs">Seats left</span>
            <span className="tabular font-semibold">
              {event.remaining.toLocaleString("en-US")}
            </span>
          </div>
        }
      />
    </Link>
  );
}

const availabilityClass = (soldOut: boolean, low: boolean) => {
  if (soldOut) {
    return "font-medium text-danger";
  }
  return low ? "font-medium text-warning" : "text-ink-soft";
};

function EventCard({ event }: { event: CatalogEvent }) {
  const { label } = useRefs();
  const soldOut = event.remaining === 0;
  const low =
    !soldOut && event.remaining <= Math.max(5, event.totalQuota * 0.1);
  return (
    <Link
      className="group block h-full"
      data-testid="event-card"
      params={{ eventId: event.id }}
      to="/events/$eventId"
    >
      <TicketStub
        className="group-hover:border-accent h-full transition-colors"
        main={
          <div className="flex gap-4">
            <DateBlock date={event.startsAt} />
            <div className="min-w-0">
              <p className="group-hover:text-accent text-lg leading-snug font-semibold">
                {event.name}
              </p>
              <p className="text-ink-soft mt-1 flex items-center gap-1 text-sm">
                <MapPin aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">
                  {event.venueName}, {label("CITY", event.cityCode)}
                </span>
              </p>
              <p className="text-ink-soft mt-2 text-xs">
                {label("EVENT_CATEGORY", event.categoryCode)}
                {event.subcategoryCode
                  ? ` / ${label("EVENT_SUBCATEGORY", event.subcategoryCode)}`
                  : ""}
              </p>
            </div>
          </div>
        }
        stub={
          <div className="flex flex-col gap-1 text-sm">
            <Price amount={event.fromPrice} currency={event.currencyCode} />
            <span className={availabilityClass(soldOut, low)}>
              {soldOut
                ? "Sold out"
                : `${event.remaining.toLocaleString("en-US")} left`}
            </span>
          </div>
        }
      />
    </Link>
  );
}

function Filters() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const { refs, options } = useRefs();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (k: string) => (form.get(k) as string) || undefined;
    navigate({
      search: {
        q: value("q"),
        category: value("category"),
        city: value("city"),
        from: value("from"),
        to: value("to"),
      },
      hash: "events",
    });
  };
  return (
    <form
      aria-label="Filter events"
      className="border-line bg-surface grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_0.9fr_0.9fr_auto]"
      key={JSON.stringify(search)}
      onSubmit={onSubmit}
    >
      <label className="relative">
        <span className="sr-only">Search events</span>
        <Search
          aria-hidden
          className="text-ink-soft pointer-events-none absolute top-3 left-3 size-4"
        />
        <Input
          className="pl-9"
          defaultValue={search.q}
          name="q"
          placeholder="Search events or venues"
        />
      </label>
      <label>
        <span className="sr-only">Category</span>
        <Select
          aria-label="Category"
          defaultValue={search.category ?? ""}
          name="category"
        >
          <option value="">All categories</option>
          {options("EVENT_CATEGORY").map((o) => (
            <option key={o.code} value={o.code}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      <label>
        <span className="sr-only">City</span>
        <Select aria-label="City" defaultValue={search.city ?? ""} name="city">
          <option value="">All cities</option>
          {cityGroups(refs).map(({ province, cities }) => (
            <optgroup key={province.code} label={province.label}>
              {cities.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </label>
      <label>
        <span className="sr-only">From date</span>
        <Input
          aria-label="From date"
          defaultValue={search.from}
          name="from"
          type="date"
        />
      </label>
      <label>
        <span className="sr-only">To date</span>
        <Input
          aria-label="To date"
          defaultValue={search.to}
          name="to"
          type="date"
        />
      </label>
      <div className="flex gap-2">
        <Button className="flex-1" type="submit">
          Apply
        </Button>
        {Object.values(search).some(Boolean) ? (
          <Link className={buttonClass("ghost")} to="/">
            Reset
          </Link>
        ) : null}
      </div>
    </form>
  );
}
