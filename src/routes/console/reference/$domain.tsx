import { createFileRoute, Link, useRouteContext } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, Plus } from "lucide-react";
import type { ChangeEvent } from "react";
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
import { cn } from "@/lib/format";
import type { ImportRow } from "@/server/ref.fns";
import {
  getDomain,
  importRefCsv,
  saveCrosswalk,
  saveRefValue,
  setCrosswalkActive,
  setRefValueActive,
} from "@/server/ref.fns";

export const Route = createFileRoute("/console/reference/$domain")({
  loader: ({ params }) => getDomain({ data: { code: params.domain } }),
  component: DomainPage,
});

type Data = Awaited<ReturnType<typeof getDomain>>;
type Value = Data["values"][number];
const TABS = ["values", "hierarchy", "crosswalk", "import"] as const;
const TAB_LABEL = {
  values: "Values",
  hierarchy: "Hierarchy",
  crosswalk: "Crosswalk",
  import: "Import CSV",
};

function DomainPage() {
  const data = Route.useLoaderData();
  const { viewer } = useRouteContext({ from: "__root__" });
  const steward = viewer?.role === "steward";
  const hasHierarchy = Boolean(
    data.domain.parentDomain || data.children.length
  );
  const [tab, setTab] = useState<(typeof TABS)[number]>("values");
  return (
    <>
      <Link
        className="text-ink-soft hover:text-ink text-sm"
        to="/console/reference"
      >
        Reference data
      </Link>
      <PageHeader
        description={`${data.domain.description ?? ""} Source: ${data.domain.standardSource}.`}
        title={data.domain.name}
      />
      {steward ? null : (
        <Notice className="mb-4">
          You can view reference data. Only a data steward can change it.
        </Notice>
      )}
      <div className="mb-5 flex flex-wrap gap-1" role="tablist">
        {TABS.filter((t) => t !== "hierarchy" || hasHierarchy)
          .filter((t) => t !== "import" || steward)
          .map((t) => (
            <button
              aria-selected={tab === t}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm",
                tab === t
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-surface-2"
              )}
              key={t}
              onClick={() => setTab(t)}
              role="tab"
              type="button"
            >
              {TAB_LABEL[t]}
              {t === "crosswalk" && data.crosswalks.length
                ? ` (${data.crosswalks.length})`
                : ""}
            </button>
          ))}
      </div>
      {tab === "values" ? <ValuesTab data={data} steward={steward} /> : null}
      {tab === "hierarchy" ? <HierarchyTab data={data} /> : null}
      {tab === "crosswalk" ? (
        <CrosswalkTab data={data} steward={steward} />
      ) : null}
      {tab === "import" ? <ImportTab data={data} /> : null}
    </>
  );
}

function ValuesTab({ data, steward }: { data: Data; steward: boolean }) {
  const toggle = useAction(useServerFn(setRefValueActive));
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const parentLabel = (code: string | null) =>
    data.parents.find((p) => p.code === code)?.label ?? code;
  return (
    <Panel
      actions={
        steward && editing !== "new" ? (
          <Button onClick={() => setEditing("new")} size="sm">
            <Plus aria-hidden className="size-4" />
            Add value
          </Button>
        ) : null
      }
      title={`${data.values.length} values`}
    >
      {editing === "new" ? (
        <div className="border-line mb-4 rounded-lg border p-4">
          <ValueForm data={data} onDone={() => setEditing(null)} />
        </div>
      ) : null}
      {toggle.error ? (
        <Notice className="mb-3" tone="danger">
          {toggle.error}
        </Notice>
      ) : null}
      <Table
        head={[
          "Code",
          "Label",
          ...(data.domain.parentDomain ? ["Parent"] : []),
          "Used by",
          "Status",
          "",
        ]}
      >
        {data.values.map((v) => (
          <ValueRows
            data={data}
            editing={editing === v.id}
            key={v.id}
            onEdit={() => setEditing(editing === v.id ? null : v.id)}
            onToggle={() =>
              toggle.run({ data: { id: v.id, isActive: !v.isActive } })
            }
            parentLabel={parentLabel}
            steward={steward}
            value={v}
          />
        ))}
      </Table>
    </Panel>
  );
}

function ValueRows({
  value: v,
  data,
  editing,
  onEdit,
  onToggle,
  parentLabel,
  steward,
}: {
  value: Value;
  data: Data;
  editing: boolean;
  onEdit: () => void;
  onToggle: () => void;
  parentLabel: (c: string | null) => string | null;
  steward: boolean;
}) {
  const cols = data.domain.parentDomain ? 6 : 5;
  return (
    <>
      <tr className={v.isActive ? "" : "text-ink-soft"}>
        <td className="tabular font-medium">{v.code}</td>
        <td>
          {v.label}
          {v.description ? (
            <span className="text-ink-soft block text-xs">{v.description}</span>
          ) : null}
        </td>
        {data.domain.parentDomain ? (
          <td className="text-sm">{parentLabel(v.parentCode)}</td>
        ) : null}
        <td className="tabular text-sm">
          {v.usage ? `${v.usage} records` : null}
        </td>
        <td>
          <StatusBadge
            code={v.isActive ? "ACTIVE" : "CLOSED"}
            label={v.isActive ? "Active" : "Inactive"}
          />
        </td>
        <td className="text-right whitespace-nowrap">
          {steward ? (
            <>
              <Button onClick={onEdit} size="sm" variant="ghost">
                Edit
              </Button>
              <Button onClick={onToggle} size="sm" variant="ghost">
                {v.isActive ? "Deactivate" : "Reactivate"}
              </Button>
            </>
          ) : null}
        </td>
      </tr>
      {editing ? (
        <tr>
          <td colSpan={cols}>
            <ValueForm data={data} onDone={onEdit} value={v} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function ValueForm({
  data,
  value,
  onDone,
}: {
  data: Data;
  value?: Value;
  onDone: () => void;
}) {
  const form = useFormSubmit(
    useServerFn(saveRefValue),
    (f) => ({
      domain: data.domain.code,
      id: value?.id,
      code: String(f.get("code") ?? value?.code ?? ""),
      label: String(f.get("label")),
      description: String(f.get("description") ?? ""),
      parentCode: String(f.get("parentCode") ?? "") || undefined,
      sortOrder: Number(f.get("sortOrder") ?? 0),
    }),
    onDone
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-4"
      noValidate
      onSubmit={form.onSubmit}
    >
      <Field
        error={form.errors.code}
        hint={value ? "Codes are permanent." : undefined}
        label="Code"
      >
        {(p) => (
          <Input
            {...p}
            defaultValue={value?.code}
            disabled={Boolean(value)}
            name="code"
          />
        )}
      </Field>
      <Field error={form.errors.label} label="Label">
        {(p) => <Input {...p} defaultValue={value?.label} name="label" />}
      </Field>
      {data.domain.parentDomain ? (
        <Field error={form.errors.parentCode} label="Parent">
          {(p) => (
            <Select
              {...p}
              defaultValue={value?.parentCode ?? ""}
              name="parentCode"
            >
              <option disabled value="">
                Choose a parent
              </option>
              {data.parents
                .filter((x) => x.isActive)
                .map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.code} {x.label}
                  </option>
                ))}
            </Select>
          )}
        </Field>
      ) : null}
      <Field label="Sort order">
        {(p) => (
          <Input
            {...p}
            defaultValue={value?.sortOrder ?? data.values.length + 1}
            name="sortOrder"
            type="number"
          />
        )}
      </Field>
      <Field className="sm:col-span-4" label="Description">
        {(p) => (
          <Input
            {...p}
            defaultValue={value?.description ?? ""}
            name="description"
          />
        )}
      </Field>
      <FormFooter
        failure={form.failure}
        onCancel={onDone}
        pending={form.pending}
        submitLabel={value ? "Save value" : "Add value"}
      />
    </form>
  );
}

function HierarchyTab({ data }: { data: Data }) {
  const isChild = Boolean(data.domain.parentDomain);
  const parents = isChild ? data.parents : data.values;
  return (
    <Panel
      description={
        isChild
          ? "Each value belongs to a parent. Deactivate children before their parent."
          : `Child list: ${data.children.map((c) => c.name).join(", ")}.`
      }
      title="Hierarchy"
    >
      {isChild ? (
        <ul className="flex flex-col gap-4">
          {parents.map((p) => {
            const kids = data.values.filter((v) => v.parentCode === p.code);
            return (
              <li key={p.code}>
                <p className="font-medium">
                  <span className="tabular text-ink-soft">{p.code}</span>{" "}
                  {p.label}
                </p>
                <ul className="border-line mt-1 ml-3 flex flex-col gap-1 border-l pl-4 text-sm">
                  {kids.length ? (
                    kids.map((k) => (
                      <li
                        className={
                          k.isActive ? "" : "text-ink-soft line-through"
                        }
                        key={k.code}
                      >
                        <span className="tabular text-ink-soft">{k.code}</span>{" "}
                        {k.label}
                      </li>
                    ))
                  ) : (
                    <li className="text-ink-soft">No child values</li>
                  )}
                </ul>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm">
          Open{" "}
          {data.children.map((c) => (
            <Link
              className="text-accent underline"
              key={c.code}
              params={{ domain: c.code }}
              to="/console/reference/$domain"
            >
              {c.name}
            </Link>
          ))}{" "}
          to see values grouped under each {data.domain.name.toLowerCase()}.
        </p>
      )}
    </Panel>
  );
}

function CrosswalkTab({ data, steward }: { data: Data; steward: boolean }) {
  const toggle = useAction(useServerFn(setCrosswalkActive));
  const [adding, setAdding] = useState(false);
  const form = useFormSubmit(
    useServerFn(saveCrosswalk),
    (f) => ({
      domain: data.domain.code,
      sourceSystem: String(f.get("sourceSystem")),
      externalCode: String(f.get("externalCode")),
      internalCode: String(f.get("internalCode")),
      note: String(f.get("note") ?? ""),
    }),
    () => setAdding(false)
  );
  const internal = (code: string) =>
    data.values.find((v) => v.code === code)?.label ?? code;
  return (
    <Panel
      actions={
        steward && !adding ? (
          <Button onClick={() => setAdding(true)} size="sm">
            <Plus aria-hidden className="size-4" />
            Add mapping
          </Button>
        ) : null
      }
      description="Maps codes from outside systems to TiketKu codes. For example, the payment gateway's settlement becomes Verified."
      title="Crosswalk"
    >
      {adding ? (
        <form
          className="border-line mb-4 grid gap-4 rounded-lg border p-4 sm:grid-cols-4"
          noValidate
          onSubmit={form.onSubmit}
        >
          <Field error={form.errors.sourceSystem} label="Source system">
            {(p) => <Input {...p} name="sourceSystem" placeholder="MOCKPAY" />}
          </Field>
          <Field error={form.errors.externalCode} label="External code">
            {(p) => <Input {...p} name="externalCode" />}
          </Field>
          <Field error={form.errors.internalCode} label="Internal code">
            {(p) => (
              <Select {...p} defaultValue="" name="internalCode">
                <option disabled value="">
                  Choose
                </option>
                {data.values
                  .filter((v) => v.isActive)
                  .map((v) => (
                    <option key={v.code} value={v.code}>
                      {v.code} {v.label}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <Field label="Note">{(p) => <Input {...p} name="note" />}</Field>
          <FormFooter
            failure={form.failure}
            onCancel={() => setAdding(false)}
            pending={form.pending}
            submitLabel="Add mapping"
          />
        </form>
      ) : null}
      {toggle.error ? (
        <Notice className="mb-3" tone="danger">
          {toggle.error}
        </Notice>
      ) : null}
      {data.crosswalks.length ? (
        <Table
          head={["Source", "External code", "Maps to", "Note", "Status", ""]}
        >
          {data.crosswalks.map((c) => (
            <tr className={c.isActive ? "" : "text-ink-soft"} key={c.id}>
              <td className="tabular text-sm">{c.sourceSystem}</td>
              <td className="tabular">{c.externalCode}</td>
              <td>
                <span className="tabular font-medium">{c.internalCode}</span>{" "}
                <span className="text-ink-soft text-sm">
                  {internal(c.internalCode)}
                </span>
              </td>
              <td className="text-ink-soft text-sm">{c.note}</td>
              <td>
                <StatusBadge
                  code={c.isActive ? "ACTIVE" : "CLOSED"}
                  label={c.isActive ? "Active" : "Inactive"}
                />
              </td>
              <td className="text-right">
                {steward ? (
                  <Button
                    onClick={() =>
                      toggle.run({ data: { id: c.id, isActive: !c.isActive } })
                    }
                    size="sm"
                    variant="ghost"
                  >
                    {c.isActive ? "Deactivate" : "Reactivate"}
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="text-ink-soft text-sm">No mappings for this list yet.</p>
      )}
    </Panel>
  );
}

const ACTION_TONE = {
  insert: "success",
  update: "info",
  unchanged: "neutral",
  error: "danger",
} as const;

function ImportTab({ data }: { data: Data }) {
  const run = useAction(useServerFn(importRefCsv));
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof importRefCsv>
  > | null>(null);
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    setFileName(file.name);
    setCsv(await file.text());
    setResult(null);
  };
  const go = async (commit: boolean) => {
    const r = await run.run({
      data: { domain: data.domain.code, csv, commit },
    });
    if (r) {
      setResult(r);
    }
  };
  const columns = data.domain.parentDomain
    ? "code,label,parent_code,description"
    : "code,label,description";
  return (
    <Panel
      description={`Load values from a standard source file such as ${data.domain.standardSource}. Columns: ${columns}. Existing codes are updated, new codes are added, nothing is deleted.`}
      title="Import from CSV"
    >
      <div className="flex flex-col gap-4">
        <label className="border-line hover:border-accent flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-4">
          <FileUp aria-hidden className="text-accent size-5" />
          <span className="text-sm">{fileName || "Choose a CSV file"}</span>
          <input
            accept=".csv,text/csv"
            aria-label="CSV file"
            className="sr-only"
            onChange={onFile}
            type="file"
          />
        </label>
        <p className="text-ink-soft text-xs">
          Sample files are in the project&apos;s <code>samples/</code> folder.
        </p>
        {run.error ? <Notice tone="danger">{run.error}</Notice> : null}
        <div className="flex gap-2">
          <Button
            disabled={!csv}
            onClick={() => go(false)}
            pending={run.pending && !result}
            variant="secondary"
          >
            Preview import
          </Button>
          {result &&
          !result.committed &&
          result.summary.insert + result.summary.update > 0 ? (
            <Button onClick={() => go(true)} pending={run.pending}>
              Apply {result.summary.insert + result.summary.update} changes
            </Button>
          ) : null}
        </div>
        {result ? (
          <>
            <Notice
              title={result.committed ? "Import applied" : "Preview"}
              tone={result.committed ? "success" : "info"}
            >
              {result.summary.insert} new, {result.summary.update} updated,{" "}
              {result.summary.unchanged} unchanged, {result.summary.error} with
              errors{result.summary.error ? " (skipped)" : ""}.
            </Notice>
            <Table head={["Line", "Code", "Label", "Parent", "Result"]}>
              {result.preview.map((r: ImportRow) => (
                <tr key={r.line}>
                  <td className="tabular text-ink-soft">{r.line}</td>
                  <td className="tabular">{r.code}</td>
                  <td>{r.label}</td>
                  <td className="tabular">{r.parentCode}</td>
                  <td>
                    <StatusBadge
                      code={r.action.toUpperCase()}
                      label={r.action}
                      tone={ACTION_TONE[r.action]}
                    />
                    {r.message ? (
                      <span className="text-ink-soft ml-2 text-xs">
                        {r.message}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </Table>
          </>
        ) : null}
      </div>
    </Panel>
  );
}
