import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { useState } from "react";
import { FormFooter, useFormSubmit, VersionHistory } from "@/components/forms";
import {
  Button,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Table,
} from "@/components/ui";
import { cityGroups, useRefs } from "@/lib/refs";
import { getHistory, listVenues, saveVenue } from "@/server/master.fns";

export const Route = createFileRoute("/console/venues")({
  loader: () => listVenues(),
  component: VenuesPage,
});

type Venue = Awaited<ReturnType<typeof listVenues>>[number];

function VenuesPage() {
  const venues = Route.useLoaderData();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        actions={
          creating ? null : (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" />
              New venue
            </Button>
          )
        }
        description="Addresses use the standard city list. Capacity must cover the ticket quota of every event at the venue. Changes keep full history."
        title="Venues"
      />
      {creating ? (
        <Panel className="mb-6" title="New venue">
          <VenueForm onDone={() => setCreating(false)} />
        </Panel>
      ) : null}
      <Panel>
        <Table head={["Venue", "City", "Capacity", "Versions", ""]}>
          {venues.map((v) => (
            <VenueRow key={v.venueId} venue={v} />
          ))}
        </Table>
      </Panel>
    </>
  );
}

function VenueRow({ venue: v }: { venue: Venue }) {
  const { label } = useRefs();
  const fetchHistory = useServerFn(getHistory);
  const [mode, setMode] = useState<"view" | "edit" | "history">("view");
  const [history, setHistory] = useState<Awaited<
    ReturnType<typeof getHistory>
  > | null>(null);
  return (
    <>
      <tr>
        <td>
          <span className="font-medium">{v.name}</span>
          <span className="text-ink-soft block text-xs">{v.address}</span>
        </td>
        <td>{label("CITY", v.cityCode)}</td>
        <td className="tabular">{v.capacity.toLocaleString("en-US")}</td>
        <td className="tabular">{v.versions}</td>
        <td className="text-right whitespace-nowrap">
          <Button
            onClick={() => setMode(mode === "edit" ? "view" : "edit")}
            size="sm"
            variant="ghost"
          >
            Edit
          </Button>
          <Button
            onClick={async () => {
              if (mode === "history") {
                setMode("view");
                return;
              }
              setHistory(
                await fetchHistory({ data: { kind: "venue", id: v.venueId } })
              );
              setMode("history");
            }}
            size="sm"
            variant="ghost"
          >
            History
          </Button>
        </td>
      </tr>
      {mode === "view" ? null : (
        <tr>
          <td colSpan={5}>
            {mode === "edit" ? (
              <VenueForm onDone={() => setMode("view")} venue={v} />
            ) : null}
            {mode === "history" && history ? (
              <VersionHistory versions={history} />
            ) : null}
          </td>
        </tr>
      )}
    </>
  );
}

function VenueForm({ venue, onDone }: { venue?: Venue; onDone: () => void }) {
  const { refs } = useRefs();
  const form = useFormSubmit(
    useServerFn(saveVenue),
    (f) => ({
      venueId: venue?.venueId,
      name: String(f.get("name")),
      address: String(f.get("address")),
      cityCode: String(f.get("cityCode")),
      capacity: Number(f.get("capacity")),
    }),
    onDone
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={form.onSubmit}
    >
      <Field error={form.errors.name} label="Venue name">
        {(p) => <Input {...p} defaultValue={venue?.name} name="name" />}
      </Field>
      <Field error={form.errors.capacity} label="Capacity">
        {(p) => (
          <Input
            {...p}
            defaultValue={venue?.capacity}
            min={1}
            name="capacity"
            type="number"
          />
        )}
      </Field>
      <Field error={form.errors.address} label="Street address">
        {(p) => <Input {...p} defaultValue={venue?.address} name="address" />}
      </Field>
      <Field error={form.errors.cityCode} label="City">
        {(p) => (
          <Select {...p} defaultValue={venue?.cityCode ?? ""} name="cityCode">
            <option disabled value="">
              Choose a city
            </option>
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
        )}
      </Field>
      <FormFooter
        failure={form.failure}
        onCancel={onDone}
        pending={form.pending}
        submitLabel={venue ? "Save new version" : "Create venue"}
      />
    </form>
  );
}
