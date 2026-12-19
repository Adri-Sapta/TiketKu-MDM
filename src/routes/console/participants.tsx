import {
  createFileRoute,
  Link,
  useNavigate,
  useRouteContext,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Search } from "lucide-react";
import type { FormEvent } from "react";
import { z } from "zod";
import { useAction } from "@/components/common";
import {
  Button,
  EmptyState,
  Input,
  Notice,
  PageHeader,
  Panel,
  StatusBadge,
  Table,
} from "@/components/ui";
import { cn } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import { listParticipants, verifyParticipant } from "@/server/mdm.fns";

const VIEWS = ["all", "issues", "unverified", "merged"] as const;
const VIEW_LABEL = {
  all: "All records",
  issues: "Data issues",
  unverified: "Not verified",
  merged: "Merged",
};

export const Route = createFileRoute("/console/participants")({
  validateSearch: z.object({
    q: z.string().optional(),
    view: z.enum(VIEWS).optional(),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) =>
    listParticipants({ data: { q: deps.q, view: deps.view ?? "all" } }),
  component: ParticipantsPage,
});

function ParticipantsPage() {
  const rows = Route.useLoaderData();
  const search = Route.useSearch();
  const view = search.view ?? "all";
  const navigate = useNavigate({ from: "/console/participants" });
  const { viewer } = useRouteContext({ from: "__root__" });
  const verify = useAction(useServerFn(verifyParticipant));
  const onSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "") || undefined;
    navigate({ search: (s) => ({ ...s, q }) });
  };
  return (
    <>
      <PageHeader
        description="The participant master. Merged records stay for history and point to their golden record."
        title="Participants"
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Participant views" className="flex flex-wrap gap-1">
          {VIEWS.map((v) => (
            <Link
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm",
                view === v
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-surface-2"
              )}
              key={v}
              search={(s) => ({ ...s, view: v })}
              to="/console/participants"
            >
              {VIEW_LABEL[v]}
            </Link>
          ))}
        </nav>
        <form className="relative" key={search.q} onSubmit={onSearch}>
          <Search
            aria-hidden
            className="text-ink-soft pointer-events-none absolute top-3 left-3 size-4"
          />
          <Input
            aria-label="Search participants"
            className="w-64 pl-9"
            defaultValue={search.q}
            name="q"
            placeholder="Name, email or phone"
          />
        </form>
      </div>
      {verify.error ? (
        <Notice className="mb-4" tone="danger">
          {verify.error}
        </Notice>
      ) : null}
      <Panel>
        {rows.length ? (
          <Table
            head={[
              "Name",
              "Contact",
              "Identity",
              "City",
              "Orders",
              "Quality",
              "",
            ]}
          >
            {rows.map((p) => (
              <ParticipantRow
                canVerify={viewer?.role === "steward"}
                key={p.id}
                onVerify={() => verify.run({ data: { id: p.id } })}
                participant={p}
              />
            ))}
          </Table>
        ) : (
          <EmptyState title="No participants in this view" />
        )}
      </Panel>
    </>
  );
}

function QualityCell({
  status,
  issues,
  isVerified,
}: {
  status: string;
  issues: { message: string }[];
  isVerified: boolean;
}) {
  if (status === "MERGED") {
    return <StatusBadge code="MERGED" />;
  }
  if (issues.length) {
    return (
      <ul className="text-danger flex flex-col gap-0.5">
        {issues.map((i) => (
          <li key={i.message}>{i.message}</li>
        ))}
      </ul>
    );
  }
  return (
    <StatusBadge
      code={isVerified ? "VERIFIED" : "PENDING"}
      label={isVerified ? "Verified" : "Valid, not verified"}
    />
  );
}

type Row = Awaited<ReturnType<typeof listParticipants>>[number];

function ParticipantRow({
  participant: p,
  canVerify,
  onVerify,
}: {
  participant: Row;
  canVerify: boolean;
  onVerify: () => void;
}) {
  const { label } = useRefs();
  return (
    <tr className={p.status === "MERGED" ? "opacity-60" : ""}>
      <td>
        <span className="font-medium">{p.fullName}</span>
        <span className="text-ink-soft block text-xs">
          {p.source === "LEGACY_IMPORT" ? "Legacy import" : "Self sign-up"}
          {p.status === "MERGED" ? `, merged into ${p.mergedIntoId}` : ""}
        </span>
      </td>
      <td className="text-sm">
        {p.email}
        <span className="text-ink-soft block text-xs">
          {p.phone ?? "No phone"}
        </span>
      </td>
      <td className="text-sm">
        {p.identityTypeCode
          ? label("IDENTITY_TYPE", p.identityTypeCode)
          : "Not set"}
        <span className="tabular text-ink-soft block text-xs">
          {p.identityNumber}
        </span>
      </td>
      <td className="text-sm">
        {p.cityCode ? label("CITY", p.cityCode) : "Not set"}
      </td>
      <td className="tabular">{p.registrations}</td>
      <td className="text-xs">
        <QualityCell
          issues={p.issues}
          isVerified={p.isVerified}
          status={p.status}
        />
        {p.possibleDuplicate ? (
          <Link
            className="text-warning mt-1 block underline"
            to="/console/duplicates"
          >
            Possible duplicate
          </Link>
        ) : null}
      </td>
      <td className="text-right">
        {canVerify &&
        p.status === "ACTIVE" &&
        !p.isVerified &&
        !p.issues.length ? (
          <Button onClick={onVerify} size="sm" variant="secondary">
            Verify
          </Button>
        ) : null}
      </td>
    </tr>
  );
}
