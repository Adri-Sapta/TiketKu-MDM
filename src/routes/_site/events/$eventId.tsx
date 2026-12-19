import {
  createFileRoute,
  Link,
  useNavigate,
  useRouteContext,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Building2, CalendarDays, MapPin } from "lucide-react";
import { useState } from "react";
import { DateBlock, EventWhen, Price, useAction } from "@/components/common";
import { Button, buttonClass, Notice } from "@/components/ui";
import { cn, formatTime } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import { createRegistration } from "@/server/booking.fns";
import { getEvent } from "@/server/catalog.fns";

export const Route = createFileRoute("/_site/events/$eventId")({
  loader: ({ params }) => getEvent({ data: { id: params.eventId } }),
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.event.name ?? "Event"} | TiketKu` }],
  }),
  component: EventPage,
});

function EventPage() {
  const { event, venue, organizer, tickets } = Route.useLoaderData();
  const { viewer } = useRouteContext({ from: "__root__" });
  const { label } = useRefs();
  const navigate = useNavigate();
  const book = useAction(useServerFn(createRegistration), {
    invalidate: false,
  });
  const firstAvailable = tickets.find((t) => t.remaining > 0)?.ticketTypeId;
  const [selected, setSelected] = useState(firstAvailable ?? "");
  const salesOpen = event.statusCode === "PUBLISHED";

  const onBook = async () => {
    const result = await book.run({ data: { ticketTypeId: selected } });
    if (result) {
      await navigate({ to: "/my/$code", params: { code: result.code } });
    }
  };

  const redirect = `/events/${event.id}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link className="text-ink-soft hover:text-ink text-sm" to="/">
        All events
      </Link>
      <div className="mt-4 grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <article>
          <p className="text-accent text-sm">
            {label("EVENT_CATEGORY", event.categoryCode)}
            {event.subcategoryCode
              ? ` / ${label("EVENT_SUBCATEGORY", event.subcategoryCode)}`
              : ""}
          </p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">{event.name}</h1>
          <p className="text-ink-soft mt-4 max-w-prose text-lg">
            {event.description}
          </p>
          <dl className="mt-8 grid gap-5 sm:grid-cols-2">
            <div className="flex gap-3">
              <CalendarDays aria-hidden className="text-accent mt-0.5 size-5" />
              <div>
                <dt className="text-ink-soft text-sm">When</dt>
                <dd className="font-medium">
                  <EventWhen startsAt={event.startsAt} /> to{" "}
                  <span className="tabular">{formatTime(event.endsAt)}</span>
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <MapPin aria-hidden className="text-accent mt-0.5 size-5" />
              <div>
                <dt className="text-ink-soft text-sm">Where</dt>
                <dd className="font-medium">{venue?.name}</dd>
                <dd className="text-ink-soft text-sm">
                  {venue?.address}, {label("CITY", venue?.cityCode)}
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Building2 aria-hidden className="text-accent mt-0.5 size-5" />
              <div>
                <dt className="text-ink-soft text-sm">Organizer</dt>
                <dd className="font-medium">{organizer?.name}</dd>
              </div>
            </div>
          </dl>
        </article>

        <aside
          aria-labelledby="tickets-heading"
          className="lg:sticky lg:top-24 lg:self-start"
        >
          <div
            className="ticket"
            style={{ "--cut-at": "100%" } as React.CSSProperties}
          >
            <div className="border-line flex items-center gap-4 border-b border-dashed p-5">
              <DateBlock date={event.startsAt} />
              <h2 className="text-lg font-semibold" id="tickets-heading">
                Choose a ticket
              </h2>
            </div>
            <fieldset className="flex flex-col gap-2 p-5">
              <legend className="sr-only">Ticket type</legend>
              {tickets.map((t) => {
                const soldOut = t.remaining === 0;
                return (
                  <label
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-lg border p-3",
                      selected === t.ticketTypeId
                        ? "border-accent bg-accent-soft/50"
                        : "border-line",
                      soldOut && "cursor-not-allowed opacity-60"
                    )}
                    key={t.ticketTypeId}
                  >
                    <input
                      checked={selected === t.ticketTypeId}
                      className="accent-[var(--accent)]"
                      disabled={soldOut || !salesOpen}
                      name="ticket"
                      onChange={() => setSelected(t.ticketTypeId)}
                      type="radio"
                      value={t.ticketTypeId}
                    />
                    <span className="flex-1">
                      <span className="block font-medium">{t.name}</span>
                      <span className="text-ink-soft text-xs">
                        {label("TICKET_CLASS", t.classCode)},{" "}
                        {soldOut
                          ? "Sold out"
                          : `${t.remaining} of ${t.quota} left`}
                      </span>
                    </span>
                    <Price amount={t.price} currency={event.currencyCode} />
                  </label>
                );
              })}
            </fieldset>
            <div className="border-line flex flex-col gap-3 border-t p-5">
              {book.error ? <Notice tone="danger">{book.error}</Notice> : null}
              {salesOpen ? null : (
                <Notice tone="warning">
                  Ticket sales for this event are closed.
                </Notice>
              )}
              {!viewer && salesOpen ? (
                <Link
                  className={buttonClass()}
                  search={{ redirect }}
                  to="/sign-in"
                >
                  Sign in to book
                </Link>
              ) : null}
              {viewer && viewer.role !== "participant" ? (
                <Notice>
                  You are signed in as {viewer.role}. Use a participant account
                  to book tickets.
                </Notice>
              ) : null}
              {viewer?.role === "participant" && !viewer.hasProfile ? (
                <Link
                  className={buttonClass()}
                  search={{ redirect }}
                  to="/profile"
                >
                  Complete your profile to book
                </Link>
              ) : null}
              {viewer?.role === "participant" &&
              viewer.hasProfile &&
              salesOpen ? (
                <Button
                  disabled={!selected}
                  onClick={onBook}
                  pending={book.pending}
                >
                  Continue to order
                </Button>
              ) : null}
              <p className="text-ink-soft text-xs">
                Your seat is held for 24 hours once you confirm the order.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
