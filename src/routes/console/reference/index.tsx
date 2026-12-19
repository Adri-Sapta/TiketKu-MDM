import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { PageHeader, Panel, Table } from "@/components/ui";
import { listDomains } from "@/server/ref.fns";

export const Route = createFileRoute("/console/reference/")({
  loader: () => listDomains(),
  component: ReferenceIndex,
});

function ReferenceIndex() {
  const domains = Route.useLoaderData();
  const byCode = new Map(domains.map((d) => [d.code, d]));
  return (
    <>
      <PageHeader
        description="One governed home for every code list in TiketKu. Values are never deleted, only deactivated, so old records keep their meaning."
        title="Reference data"
      />
      <Panel>
        <Table
          head={[
            "Code list",
            "Standard source",
            "Values",
            "Parent",
            "Mappings",
          ]}
        >
          {domains.map((d) => (
            <tr key={d.code}>
              <td>
                <Link
                  className="text-accent font-medium hover:underline"
                  params={{ domain: d.code }}
                  to="/console/reference/$domain"
                >
                  {d.name}
                </Link>
                <span className="tabular text-ink-soft block text-xs">
                  {d.code}
                  {d.isSystem ? (
                    <span className="ml-2 inline-flex items-center gap-1">
                      <Lock aria-hidden className="size-3" />
                      drives workflow
                    </span>
                  ) : null}
                </span>
              </td>
              <td className="text-sm">{d.standardSource}</td>
              <td className="tabular text-sm">
                {d.active} active
                {d.total > d.active ? (
                  <span className="text-ink-soft">
                    , {d.total - d.active} inactive
                  </span>
                ) : null}
              </td>
              <td className="text-sm">
                {d.parentDomain ? byCode.get(d.parentDomain)?.name : null}
              </td>
              <td className="tabular text-sm">{d.mappings || null}</td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
