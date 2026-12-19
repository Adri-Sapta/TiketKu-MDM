import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { z } from "zod";
import {
  Button,
  EmptyState,
  Input,
  PageHeader,
  Panel,
  Select,
  Table,
} from "@/components/ui";
import { formatDateTime, humanize } from "@/lib/format";
import { listAudit } from "@/server/mdm.fns";

export const Route = createFileRoute("/console/audit")({
  validateSearch: z.object({
    entityType: z.string().optional(),
    q: z.string().optional(),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) =>
    listAudit({ data: { entityType: deps.entityType, q: deps.q, limit: 150 } }),
  component: AuditPage,
});

const show = (value: unknown) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "object") {
    return String(value);
  }
  return Object.entries(value as Record<string, unknown>)
    .map(
      ([k, v]) =>
        `${k}: ${typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}`
    )
    .join("\n");
};

function AuditPage() {
  const { rows, types } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/console/audit" });
  const onFilter = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    navigate({
      search: {
        entityType: (f.get("entityType") as string) || undefined,
        q: (f.get("q") as string) || undefined,
      },
    });
  };
  return (
    <>
      <PageHeader
        description="Who changed what, when, with the old and new values. Entries cannot be edited."
        title="Audit trail"
      />
      <form
        className="mb-5 flex flex-wrap gap-2"
        key={JSON.stringify(search)}
        onSubmit={onFilter}
      >
        <Select
          aria-label="Entity type"
          className="w-52"
          defaultValue={search.entityType ?? ""}
          name="entityType"
        >
          <option value="">All entities</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {humanize(t)}
            </option>
          ))}
        </Select>
        <Input
          aria-label="Search"
          className="w-64"
          defaultValue={search.q}
          name="q"
          placeholder="Record id or person"
        />
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>
      <Panel>
        {rows.length ? (
          <Table
            head={["When", "Who", "Entity", "Action", "Old value", "New value"]}
          >
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="text-xs whitespace-nowrap">
                  {formatDateTime(r.createdAt)}
                </td>
                <td className="text-sm">{r.actorName}</td>
                <td className="text-sm">
                  {humanize(r.entityType)}
                  <span className="tabular text-ink-soft block text-xs">
                    {r.entityId}
                  </span>
                </td>
                <td className="text-sm font-medium">{humanize(r.action)}</td>
                <td className="text-ink-soft text-xs whitespace-pre-line">
                  {show(r.oldValue)}
                </td>
                <td className="text-xs whitespace-pre-line">
                  {show(r.newValue)}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title="No entries match" />
        )}
      </Panel>
    </>
  );
}
