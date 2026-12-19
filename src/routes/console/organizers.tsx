import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useAction } from "@/components/common";
import { FormFooter, useFormSubmit } from "@/components/forms";
import {
  Button,
  Field,
  Input,
  Notice,
  PageHeader,
  Panel,
  Select,
  StatusBadge,
  Table,
} from "@/components/ui";
import { isValidTaxId } from "@/lib/dq";
import { cityGroups, useRefs } from "@/lib/refs";
import {
  listOrganizers,
  saveOrganizer,
  verifyOrganizer,
} from "@/server/master.fns";

export const Route = createFileRoute("/console/organizers")({
  loader: () => listOrganizers(),
  component: OrganizersPage,
});

type Organizer = Awaited<ReturnType<typeof listOrganizers>>[number];

function OrganizersPage() {
  const organizers = Route.useLoaderData();
  const { viewer } = useRouteContext({ from: "__root__" });
  const { label } = useRefs();
  const verify = useAction(useServerFn(verifyOrganizer));
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        actions={
          creating ? null : (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" />
              New organizer
            </Button>
          )
        }
        description="An organizer's identity (NPWP) is validated and verified by a data steward before their events can be published."
        title="Organizers"
      />
      {creating ? (
        <Panel className="mb-6" title="New organizer">
          <OrganizerForm onDone={() => setCreating(false)} />
        </Panel>
      ) : null}
      {verify.error ? (
        <Notice className="mb-4" tone="danger">
          {verify.error}
        </Notice>
      ) : null}
      <Panel>
        <Table head={["Organizer", "NPWP", "Contact", "City", "Identity", ""]}>
          {organizers.map((o) => (
            <OrganizerRows
              editing={editing === o.id}
              key={o.id}
              label={label}
              onEdit={() => setEditing(editing === o.id ? null : o.id)}
              onVerify={() => verify.run({ data: { id: o.id } })}
              organizer={o}
              steward={viewer?.role === "steward"}
            />
          ))}
        </Table>
      </Panel>
    </>
  );
}

function OrganizerRows({
  organizer: o,
  editing,
  onEdit,
  onVerify,
  steward,
  label,
}: {
  organizer: Organizer;
  editing: boolean;
  onEdit: () => void;
  onVerify: () => void;
  steward: boolean;
  label: (d: string, c: string | null | undefined) => string;
}) {
  const taxOk = Boolean(o.taxId && isValidTaxId(o.taxId));
  return (
    <>
      <tr>
        <td className="font-medium">{o.name}</td>
        <td className="tabular">
          {o.taxId}
          {taxOk ? null : (
            <span className="text-danger block text-xs">
              Invalid: needs 15 or 16 digits
            </span>
          )}
        </td>
        <td className="text-sm">
          {o.email}
          <span className="text-ink-soft block text-xs">{o.phone}</span>
        </td>
        <td>{label("CITY", o.cityCode)}</td>
        <td>
          <StatusBadge
            code={o.isVerified ? "VERIFIED" : "PENDING"}
            label={o.isVerified ? "Verified" : "Not verified"}
          />
        </td>
        <td className="text-right whitespace-nowrap">
          <Button onClick={onEdit} size="sm" variant="ghost">
            Edit
          </Button>
          {o.isVerified || !steward ? null : (
            <Button
              disabled={!taxOk}
              onClick={onVerify}
              size="sm"
              variant="secondary"
            >
              Verify
            </Button>
          )}
        </td>
      </tr>
      {editing ? (
        <tr>
          <td colSpan={6}>
            <OrganizerForm onDone={onEdit} organizer={o} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function OrganizerForm({
  organizer,
  onDone,
}: {
  organizer?: Organizer;
  onDone: () => void;
}) {
  const { refs } = useRefs();
  const form = useFormSubmit(
    useServerFn(saveOrganizer),
    (f) => ({
      id: organizer?.id,
      name: String(f.get("name")),
      taxId: String(f.get("taxId")),
      email: String(f.get("email")),
      phone: String(f.get("phone")),
      cityCode: String(f.get("cityCode")),
    }),
    onDone
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={form.onSubmit}
    >
      <Field error={form.errors.name} label="Organizer name">
        {(p) => <Input {...p} defaultValue={organizer?.name} name="name" />}
      </Field>
      <Field
        error={form.errors.taxId}
        hint="Changing the NPWP removes the verified status."
        label="NPWP"
      >
        {(p) => (
          <Input {...p} defaultValue={organizer?.taxId ?? ""} name="taxId" />
        )}
      </Field>
      <Field error={form.errors.email} label="Email">
        {(p) => (
          <Input
            {...p}
            defaultValue={organizer?.email ?? ""}
            name="email"
            type="email"
          />
        )}
      </Field>
      <Field error={form.errors.phone} label="Phone">
        {(p) => (
          <Input {...p} defaultValue={organizer?.phone ?? ""} name="phone" />
        )}
      </Field>
      <Field error={form.errors.cityCode} label="City">
        {(p) => (
          <Select
            {...p}
            defaultValue={organizer?.cityCode ?? ""}
            name="cityCode"
          >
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
        submitLabel={organizer ? "Save organizer" : "Create organizer"}
      />
    </form>
  );
}
