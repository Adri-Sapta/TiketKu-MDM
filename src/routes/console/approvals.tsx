import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useAction } from "@/components/common";
import {
  Button,
  EmptyState,
  Notice,
  PageHeader,
  Panel,
  StatusBadge,
  Table,
  Textarea,
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import { listChangeRequests, reviewChangeRequest } from "@/server/master.fns";

export const Route = createFileRoute("/console/approvals")({
  loader: () => listChangeRequests(),
  component: ApprovalsPage,
});

type Request = Awaited<ReturnType<typeof listChangeRequests>>[number];

const ACTION_TITLE: Record<string, string> = {
  CREATE: "New",
  UPDATE: "Change to",
  DEACTIVATE: "Deactivate",
};

const FIELD_NAMES: Record<string, string> = {
  bankCode: "Bank",
  accountNumber: "Account number",
  accountHolder: "Account holder",
  isActive: "Active",
};

function ApprovalsPage() {
  const requests = Route.useLoaderData();
  const open = requests.filter((r) => r.status === "SUBMITTED");
  const done = requests.filter((r) => r.status !== "SUBMITTED");
  return (
    <>
      <PageHeader
        description="Sensitive master data changes wait here until a data steward who did not submit them approves or rejects them."
        title="Approvals"
      />
      {open.length ? (
        <div className="flex flex-col gap-4">
          {open.map((r) => (
            <RequestCard key={r.id} request={r} />
          ))}
        </div>
      ) : (
        <EmptyState title="No changes waiting for approval" />
      )}
      {done.length ? (
        <Panel className="mt-8" title="Decided">
          <Table
            head={[
              "Submitted",
              "Entity",
              "Action",
              "By",
              "Decision",
              "Reviewer",
            ]}
          >
            {done.map((r) => (
              <tr key={r.id}>
                <td className="text-xs whitespace-nowrap">
                  {formatDateTime(r.createdAt)}
                </td>
                <td>{r.entityType.replace("_", " ")}</td>
                <td>{r.action.toLowerCase()}</td>
                <td className="text-xs">{r.requestedBy}</td>
                <td>
                  <StatusBadge code={r.status} />
                </td>
                <td className="text-ink-soft text-xs">
                  {r.reviewedBy}
                  {r.reviewNote ? `: ${r.reviewNote}` : ""}
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      ) : null}
    </>
  );
}

function RequestCard({ request: r }: { request: Request }) {
  const { viewer } = useRouteContext({ from: "__root__" });
  const { label } = useRefs();
  const review = useAction(useServerFn(reviewChangeRequest));
  const [note, setNote] = useState("");
  const isSteward = viewer?.role === "steward";
  const ownRequest = viewer?.name === r.requestedBy;
  const before = (r.previous ?? {}) as Record<string, unknown>;
  const after = r.payload as Record<string, unknown>;
  const keys = [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ].filter((k) => k in after);
  const show = (k: string, v: unknown) => {
    if (v === undefined || v === null) {
      return "Not set";
    }
    if (k === "bankCode") {
      return `${v} ${label("BANK", String(v))}`;
    }
    if (typeof v === "boolean") {
      return v ? "Yes" : "No";
    }
    return String(v);
  };
  return (
    <Panel
      actions={<StatusBadge code={r.status} label="Waiting for review" />}
      description={`Submitted by ${r.requestedBy} on ${formatDateTime(r.createdAt)}`}
      title={`${ACTION_TITLE[r.action] ?? r.action} ${r.entityType.replace("_", " ")}`}
    >
      <p className="mb-4 text-sm">
        <span className="text-ink-soft">Reason: </span>
        {r.reason}
      </p>
      <Table head={["Field", "Current", "Requested"]}>
        {keys.map((k) => {
          const changed = show(k, before[k]) !== show(k, after[k]);
          return (
            <tr key={k}>
              <td className="text-ink-soft">{FIELD_NAMES[k] ?? k}</td>
              <td className="tabular">
                {r.previous ? show(k, before[k]) : "New record"}
              </td>
              <td
                className={
                  changed ? "tabular text-accent font-semibold" : "tabular"
                }
              >
                {show(k, after[k])}
              </td>
            </tr>
          );
        })}
      </Table>
      {review.error ? (
        <Notice className="mt-4" tone="danger">
          {review.error}
        </Notice>
      ) : null}
      {isSteward && !ownRequest ? (
        <div className="mt-4 flex flex-col gap-3">
          <label className="sr-only" htmlFor={`note-${r.id}`}>
            Review note
          </label>
          <Textarea
            className="min-h-16"
            id={`note-${r.id}`}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note for the requester (required when rejecting)"
            value={note}
          />
          <div className="flex gap-2">
            <Button
              onClick={() =>
                review.run({ data: { id: r.id, decision: "APPROVED", note } })
              }
              pending={review.pending}
            >
              Approve change
            </Button>
            <Button
              onClick={() =>
                review.run({ data: { id: r.id, decision: "REJECTED", note } })
              }
              variant="danger"
            >
              Reject
            </Button>
          </div>
        </div>
      ) : (
        <Notice className="mt-4">
          {ownRequest
            ? "You submitted this change, so another data steward must review it."
            : "Only a data steward can approve or reject changes."}
        </Notice>
      )}
    </Panel>
  );
}
