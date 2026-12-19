import { createFileRoute, Link } from "@tanstack/react-router";
import { Bar, Notice, PageHeader, Panel, Stat, Table } from "@/components/ui";
import { FIELD_LABELS } from "@/lib/dq";
import { formatPercent } from "@/lib/format";
import { getQualityDashboard } from "@/server/mdm.fns";

export const Route = createFileRoute("/console/quality")({
  loader: () => getQualityDashboard(),
  component: QualityPage,
});

const shareTone = (share: number) => {
  if (share >= 0.95) {
    return "success" as const;
  }
  return share >= 0.8 ? ("warning" as const) : ("danger" as const);
};

function QualityPage() {
  const d = Route.useLoaderData();
  const p = d.participants;
  const ratio = (n: number) => (p.total ? n / p.total : 0);
  return (
    <>
      <PageHeader
        description="Measured on active participant records against the same rules used at sign-up: completeness, format validity, uniqueness and verification."
        title="Data quality"
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Complete and valid"
          note={`${p.complete} of ${p.total} active records`}
          value={formatPercent(ratio(p.complete))}
        />
        <Stat
          label="Invalid values"
          note="Records breaking a format rule"
          value={p.invalid.length}
        />
        <Stat
          label="Possible duplicates"
          note={`${p.openDuplicates} open pairs, ${p.merged} merged so far`}
          value={formatPercent(ratio(p.duplicateRecords))}
        />
        <Stat
          label="Not verified"
          note="Waiting for a steward check"
          value={formatPercent(ratio(p.unverified))}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Panel
          description="Share of active records with each field filled."
          title="Completeness by field"
        >
          <ul className="flex flex-col gap-3">
            {p.completeness.map((c) => {
              const share = c.total ? c.filled / c.total : 0;
              return (
                <li
                  className="grid grid-cols-[9rem_1fr_3.5rem] items-center gap-3 text-sm"
                  key={c.field}
                >
                  <span>{FIELD_LABELS[c.field]}</span>
                  <Bar max={1} tone={shareTone(share)} value={share} />
                  <span className="tabular text-right">
                    {formatPercent(share)}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel
          description="Records that break a format rule."
          title="Invalid records"
        >
          {p.invalid.length ? (
            <Table head={["Participant", "Problem"]}>
              {p.invalid.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.fullName}</td>
                  <td className="text-danger text-sm">{r.issues.join(" ")}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Notice tone="success">
              Every active record passes the format rules.
            </Notice>
          )}
          <Link
            className="text-accent mt-3 inline-block text-sm underline"
            search={{ view: "issues" }}
            to="/console/participants"
          >
            Open records with issues
          </Link>
        </Panel>
        <Panel title="Other master data">
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
            <dt>Organizers not verified</dt>
            <dd className="tabular">
              {d.organizers.unverified} of {d.organizers.total}
            </dd>
            <dt>Organizers with an invalid NPWP</dt>
            <dd className="tabular">{d.organizers.invalidTaxId}</dd>
            <dt>Events whose quota exceeds venue capacity</dt>
            <dd className="tabular">{d.capacityBreaches.length}</dd>
            <dt>Master data changes waiting for approval</dt>
            <dd className="tabular">{d.pendingChanges}</dd>
          </dl>
          {d.capacityBreaches.map((b) => (
            <Notice className="mt-3" key={b.event} tone="danger">
              {b.event}: quota {b.quota} is above capacity {b.capacity}.
            </Notice>
          ))}
        </Panel>
        <Panel title="Rules in force">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
            <li>Email must be a valid address.</li>
            <li>Phone must be an Indonesian mobile number, stored as +628…</li>
            <li>
              KTP number (NIK) must be exactly 16 digits; passport 1 letter and
              7 digits.
            </li>
            <li>
              City, identity type and category must come from active reference
              data.
            </li>
            <li>
              Venue capacity must be at least the total ticket quota of each
              event.
            </li>
            <li>Organizer NPWP must be 15 or 16 digits before verification.</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
