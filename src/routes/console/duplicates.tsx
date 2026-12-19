import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useAction } from "@/components/common";
import { Button, EmptyState, Notice, PageHeader, Panel } from "@/components/ui";
import { FIELD_LABELS, PARTICIPANT_FIELDS } from "@/lib/dq";
import { cn } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import {
  dismissCandidate,
  listMatchCandidates,
  mergeCandidate,
  scanForDuplicates,
} from "@/server/mdm.fns";

export const Route = createFileRoute("/console/duplicates")({
  loader: () => listMatchCandidates({ data: { status: "OPEN" } }),
  component: DuplicatesPage,
});

type Candidate = Awaited<ReturnType<typeof listMatchCandidates>>[number];
type Person = NonNullable<Candidate["a"]>;

/** Default survivor: the record with a login, else the one with more orders. */
const pickSurvivor = (a: Person, b: Person): "a" | "b" => {
  if (a.userId) {
    return "a";
  }
  if (b.userId) {
    return "b";
  }
  return a.registrations >= b.registrations ? "a" : "b";
};

function DuplicatesPage() {
  const candidates = Route.useLoaderData();
  const { viewer } = useRouteContext({ from: "__root__" });
  const scan = useAction(useServerFn(scanForDuplicates));
  const [scanResult, setScanResult] = useState<number | null>(null);
  const steward = viewer?.role === "steward";
  return (
    <>
      <PageHeader
        actions={
          steward ? (
            <Button
              onClick={async () => {
                const r = await scan.run();
                setScanResult(r?.created ?? null);
              }}
              pending={scan.pending}
              variant="secondary"
            >
              Scan for duplicates
            </Button>
          ) : null
        }
        description="Pairs are scored on identity number, email, phone and name similarity (Levenshtein). Review each pair, choose the best value per field, and merge into one golden record."
        title="Duplicate participants"
      />
      {scanResult === null ? null : (
        <Notice className="mb-4" tone="info">
          Scan finished: {scanResult} new {scanResult === 1 ? "pair" : "pairs"}{" "}
          found.
        </Notice>
      )}
      {steward ? null : (
        <Notice className="mb-4">
          Only a data steward can merge or dismiss pairs.
        </Notice>
      )}
      {candidates.length ? (
        <div className="flex flex-col gap-5">
          {candidates.map((c) => (
            <CandidateCard candidate={c} key={c.id} steward={steward} />
          ))}
        </div>
      ) : (
        <EmptyState title="No duplicates waiting">
          New sign-ups are checked automatically. Run a full scan after
          importing records.
        </EmptyState>
      )}
    </>
  );
}

function CandidateCard({
  candidate: c,
  steward,
}: {
  candidate: Candidate;
  steward: boolean;
}) {
  const { label } = useRefs();
  const merge = useAction(useServerFn(mergeCandidate));
  const dismiss = useAction(useServerFn(dismissCandidate));
  const a = c.a as NonNullable<Candidate["a"]>;
  const b = c.b as NonNullable<Candidate["b"]>;
  // Default survivor: the record with a login, else the one with more orders.
  const defaultSurvivor = pickSurvivor(a, b);
  const [survivor, setSurvivor] = useState<"a" | "b">(defaultSurvivor);
  const [fields, setFields] = useState<Record<string, "a" | "b">>(() =>
    Object.fromEntries(
      PARTICIPANT_FIELDS.map((f) => {
        const preferred = defaultSurvivor === "a" ? a : b;
        const other = defaultSurvivor === "a" ? "b" : "a";
        return [f, preferred[f] ? defaultSurvivor : other];
      })
    )
  );
  const display = (field: string, value: string | null) => {
    if (!value) {
      return <span className="text-ink-soft italic">empty</span>;
    }
    if (field === "cityCode") {
      return label("CITY", value);
    }
    if (field === "identityTypeCode") {
      return label("IDENTITY_TYPE", value);
    }
    return value;
  };
  return (
    <Panel
      actions={
        <span className="tabular bg-warning-soft text-warning rounded-full px-3 py-1 text-sm font-semibold">
          Match score {c.score}
        </span>
      }
      description={c.reasons.join(", ")}
      title={`${a.fullName} and ${b.fullName}`}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="merge-table">
          <thead>
            <tr className="text-ink-soft text-left">
              <th className="py-2 pr-4 font-medium">Field</th>
              {(["a", "b"] as const).map((k) => {
                const p = k === "a" ? a : b;
                return (
                  <th className="py-2 pr-4 font-medium" key={k}>
                    <label className="flex items-center gap-2">
                      <input
                        checked={survivor === k}
                        disabled={!steward}
                        name={`survivor-${c.id}`}
                        onChange={() => setSurvivor(k)}
                        type="radio"
                      />
                      <span>
                        Keep record {k.toUpperCase()}
                        <span className="block text-xs">
                          {p.source === "LEGACY_IMPORT"
                            ? "Legacy import"
                            : "Self sign-up"}
                          {p.userId ? ", has login" : ""}, {p.registrations}{" "}
                          orders
                        </span>
                      </span>
                    </label>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {PARTICIPANT_FIELDS.map((f) => (
              <tr className="border-line border-t" key={f}>
                <td className="text-ink-soft py-2 pr-4">{FIELD_LABELS[f]}</td>
                {(["a", "b"] as const).map((k) => {
                  const p = k === "a" ? a : b;
                  const chosen = fields[f] === k;
                  return (
                    <td className="py-2 pr-4" key={k}>
                      <label
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1",
                          chosen && "bg-accent-soft"
                        )}
                      >
                        <input
                          checked={chosen}
                          disabled={!steward}
                          name={`${c.id}-${f}`}
                          onChange={() => setFields((x) => ({ ...x, [f]: k }))}
                          type="radio"
                        />
                        <span className="tabular">{display(f, p[f])}</span>
                      </label>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(merge.error ?? dismiss.error) ? (
        <Notice className="mt-4" tone="danger">
          {merge.error ?? dismiss.error}
        </Notice>
      ) : null}
      {steward ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            onClick={() =>
              merge.run({ data: { candidateId: c.id, survivor, fields } })
            }
            pending={merge.pending}
          >
            Merge into golden record
          </Button>
          <Button
            onClick={() => dismiss.run({ data: { id: c.id } })}
            pending={dismiss.pending}
            variant="ghost"
          >
            Not the same person
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}
