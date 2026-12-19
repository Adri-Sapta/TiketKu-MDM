import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { useState } from "react";
import {
  FormFooter,
  toWibInput,
  useFormSubmit,
  VersionHistory,
} from "@/components/forms";
import {
  Button,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  StatusBadge,
  Table,
  Textarea,
} from "@/components/ui";
import { formatDate, formatMoney, formatTime } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import {
  getHistory,
  listMasterEvents,
  saveEvent,
  saveTicketType,
} from "@/server/master.fns";

export const Route = createFileRoute("/console/events")({
  loader: () => listMasterEvents(),
  component: EventsPage,
});

type Data = Awaited<ReturnType<typeof listMasterEvents>>;
type EventRow = Data["events"][number];
type TicketRow = EventRow["tickets"][number];

function EventsPage() {
  const data = Route.useLoaderData();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        actions={
          creating ? null : (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" />
              New event
            </Button>
          )
        }
        description="Every price or quota change creates a new ticket version, so orders always keep the price they were sold at."
        title="Events and tickets"
      />
      {creating ? (
        <Panel className="mb-6" title="New event">
          <EventForm data={data} onDone={() => setCreating(false)} />
        </Panel>
      ) : null}
      <div className="flex flex-col gap-5">
        {data.events.map((e) => (
          <EventPanel data={data} event={e} key={e.id} />
        ))}
      </div>
    </>
  );
}

function EventPanel({ event, data }: { event: EventRow; data: Data }) {
  const { label } = useRefs();
  const [editing, setEditing] = useState(false);
  const [addingTicket, setAddingTicket] = useState(false);
  const totalQuota = event.tickets.reduce((s, t) => s + t.quota, 0);
  return (
    <Panel
      actions={
        <div className="flex items-center gap-2">
          <StatusBadge
            code={event.statusCode}
            label={label("EVENT_STATUS", event.statusCode)}
          />
          <Button
            onClick={() => setEditing(!editing)}
            size="sm"
            variant="secondary"
          >
            {editing ? "Close" : "Edit event"}
          </Button>
        </div>
      }
      description={`${formatDate(event.startsAt)}, ${formatTime(event.startsAt)} WIB. ${event.venue?.name ?? ""}. Version ${event.version}.`}
      title={event.name}
    >
      {editing ? (
        <div className="mb-6">
          <EventForm
            data={data}
            event={event}
            onDone={() => setEditing(false)}
          />
        </div>
      ) : null}
      <Table head={["Ticket", "Class", "Price", "Sold or held", "Quota", ""]}>
        {event.tickets.map((t) => (
          <TicketRowView event={event} key={t.ticketTypeId} ticket={t} />
        ))}
      </Table>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-ink-soft">
          Total quota <span className="tabular">{totalQuota}</span> of venue
          capacity <span className="tabular">{event.venue?.capacity ?? 0}</span>
        </p>
        {addingTicket ? null : (
          <Button
            onClick={() => setAddingTicket(true)}
            size="sm"
            variant="ghost"
          >
            <Plus aria-hidden className="size-4" />
            Add ticket type
          </Button>
        )}
      </div>
      {addingTicket ? (
        <div className="border-line mt-4 rounded-lg border p-4">
          <TicketForm
            eventId={event.id}
            onDone={() => setAddingTicket(false)}
          />
        </div>
      ) : null}
    </Panel>
  );
}

function TicketRowView({
  ticket: t,
  event,
}: {
  ticket: TicketRow;
  event: EventRow;
}) {
  const { label } = useRefs();
  const fetchHistory = useServerFn(getHistory);
  const [mode, setMode] = useState<"view" | "edit" | "history">("view");
  const [history, setHistory] = useState<Awaited<
    ReturnType<typeof getHistory>
  > | null>(null);
  const showHistory = async () => {
    if (mode === "history") {
      setMode("view");
      return;
    }
    setHistory(
      await fetchHistory({ data: { kind: "ticket_type", id: t.ticketTypeId } })
    );
    setMode("history");
  };
  return (
    <>
      <tr>
        <td className="font-medium">{t.name}</td>
        <td>{label("TICKET_CLASS", t.classCode)}</td>
        <td className="tabular">{formatMoney(t.price, event.currencyCode)}</td>
        <td className="tabular">{t.held}</td>
        <td className="tabular">{t.quota}</td>
        <td className="text-right whitespace-nowrap">
          <Button
            onClick={() => setMode(mode === "edit" ? "view" : "edit")}
            size="sm"
            variant="ghost"
          >
            Edit
          </Button>
          <Button onClick={showHistory} size="sm" variant="ghost">
            History
          </Button>
        </td>
      </tr>
      {mode === "view" ? null : (
        <tr>
          <td colSpan={6}>
            {mode === "edit" ? (
              <TicketForm
                eventId={event.id}
                onDone={() => setMode("view")}
                ticket={t}
              />
            ) : null}
            {mode === "history" && history ? (
              <VersionHistory money={["Price"]} versions={history} />
            ) : null}
          </td>
        </tr>
      )}
    </>
  );
}

function TicketForm({
  eventId,
  ticket,
  onDone,
}: {
  eventId: string;
  ticket?: TicketRow;
  onDone: () => void;
}) {
  const { options } = useRefs();
  const form = useFormSubmit(
    useServerFn(saveTicketType),
    (f) => ({
      eventId,
      ticketTypeId: ticket?.ticketTypeId,
      classCode: String(f.get("classCode")),
      name: String(f.get("name")),
      price: Number(f.get("price")),
      quota: Number(f.get("quota")),
    }),
    onDone
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-4"
      noValidate
      onSubmit={form.onSubmit}
    >
      <Field error={form.errors.name} label="Ticket name">
        {(p) => <Input {...p} defaultValue={ticket?.name} name="name" />}
      </Field>
      <Field error={form.errors.classCode} label="Class">
        {(p) => (
          <Select
            {...p}
            defaultValue={ticket?.classCode ?? "REGULAR"}
            name="classCode"
          >
            {options("TICKET_CLASS").map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field error={form.errors.price} label="Price (IDR)">
        {(p) => (
          <Input
            {...p}
            defaultValue={ticket?.price}
            inputMode="numeric"
            min={0}
            name="price"
            type="number"
          />
        )}
      </Field>
      <Field error={form.errors.quota} label="Quota">
        {(p) => (
          <Input
            {...p}
            defaultValue={ticket?.quota}
            inputMode="numeric"
            min={1}
            name="quota"
            type="number"
          />
        )}
      </Field>
      <FormFooter
        failure={form.failure}
        onCancel={onDone}
        pending={form.pending}
        submitLabel={ticket ? "Save new version" : "Add ticket type"}
      />
    </form>
  );
}

function EventForm({
  data,
  event,
  onDone,
}: {
  data: Data;
  event?: EventRow;
  onDone: () => void;
}) {
  const { options } = useRefs();
  const [category, setCategory] = useState(event?.categoryCode ?? "");
  const form = useFormSubmit(
    useServerFn(saveEvent),
    (f) => ({
      id: event?.id,
      name: String(f.get("name")),
      description: String(f.get("description")),
      categoryCode: String(f.get("categoryCode")),
      subcategoryCode: String(f.get("subcategoryCode") ?? "") || undefined,
      venueId: String(f.get("venueId")),
      organizerId: String(f.get("organizerId")),
      startsAt: String(f.get("startsAt")),
      endsAt: String(f.get("endsAt")),
      statusCode: String(f.get("statusCode")),
    }),
    onDone
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={form.onSubmit}
    >
      <Field
        className="sm:col-span-2"
        error={form.errors.name}
        label="Event name"
      >
        {(p) => <Input {...p} defaultValue={event?.name} name="name" />}
      </Field>
      <Field className="sm:col-span-2" label="Description">
        {(p) => (
          <Textarea
            {...p}
            defaultValue={event?.description}
            name="description"
          />
        )}
      </Field>
      <Field error={form.errors.categoryCode} label="Category">
        {(p) => (
          <Select
            {...p}
            name="categoryCode"
            onChange={(e) => setCategory(e.target.value)}
            value={category}
          >
            <option disabled value="">
              Choose a category
            </option>
            {options("EVENT_CATEGORY").map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field error={form.errors.subcategoryCode} label="Subcategory">
        {(p) => (
          <Select
            {...p}
            defaultValue={event?.subcategoryCode ?? ""}
            key={category}
            name="subcategoryCode"
          >
            <option value="">None</option>
            {options("EVENT_SUBCATEGORY", category || "__none__").map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field error={form.errors.venueId} label="Venue">
        {(p) => (
          <Select {...p} defaultValue={event?.venueId ?? ""} name="venueId">
            <option disabled value="">
              Choose a venue
            </option>
            {data.venues.map((v) => (
              <option key={v.venueId} value={v.venueId}>
                {v.name} (capacity {v.capacity})
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field error={form.errors.organizerId} label="Organizer">
        {(p) => (
          <Select
            {...p}
            defaultValue={event?.organizerId ?? ""}
            name="organizerId"
          >
            <option disabled value="">
              Choose an organizer
            </option>
            {data.organizers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.isVerified ? "" : " (not verified)"}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field error={form.errors.startsAt} label="Starts (WIB)">
        {(p) => (
          <Input
            {...p}
            defaultValue={event ? toWibInput(event.startsAt) : ""}
            name="startsAt"
            type="datetime-local"
          />
        )}
      </Field>
      <Field error={form.errors.endsAt} label="Ends (WIB)">
        {(p) => (
          <Input
            {...p}
            defaultValue={event ? toWibInput(event.endsAt) : ""}
            name="endsAt"
            type="datetime-local"
          />
        )}
      </Field>
      <Field error={form.errors.statusCode} label="Status">
        {(p) => (
          <Select
            {...p}
            defaultValue={event?.statusCode ?? "DRAFT"}
            name="statusCode"
          >
            {options("EVENT_STATUS").map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <FormFooter
        failure={form.failure}
        onCancel={onDone}
        pending={form.pending}
        submitLabel={event ? "Save event" : "Create event"}
      />
    </form>
  );
}
