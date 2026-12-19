import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { useState } from "react";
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
  Textarea,
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { useRefs } from "@/lib/refs";
import { listBankAccounts, submitBankChange } from "@/server/master.fns";

export const Route = createFileRoute("/console/bank-accounts")({
  loader: () => listBankAccounts(),
  component: BankAccountsPage,
});

type Account = Awaited<ReturnType<typeof listBankAccounts>>["accounts"][number];
const MODE_TITLE = {
  CREATE: "Request a new account",
  UPDATE: "Request a change",
  DEACTIVATE: "Request deactivation",
} as const;

type Mode = {
  action: "CREATE" | "UPDATE" | "DEACTIVATE";
  account?: Account;
} | null;

function BankAccountsPage() {
  const { accounts, requests } = Route.useLoaderData();
  const { label } = useRefs();
  const [mode, setMode] = useState<Mode>(null);
  const [sent, setSent] = useState(false);
  const pendingFor = new Set(
    requests.filter((r) => r.status === "SUBMITTED").map((r) => r.entityId)
  );
  return (
    <>
      <PageHeader
        actions={
          <Button
            onClick={() => {
              setMode({ action: "CREATE" });
              setSent(false);
            }}
          >
            <Plus aria-hidden className="size-4" />
            Request new account
          </Button>
        }
        description="Participants transfer money to these accounts, so no one can change them alone. Every change is submitted, then approved by a different data steward."
        title="Destination bank accounts"
      />
      {sent ? (
        <Notice className="mb-4" title="Change submitted" tone="success">
          A data steward will review it. The account stays as it is until then.
        </Notice>
      ) : null}
      {mode ? (
        <Panel className="mb-6" title={MODE_TITLE[mode.action]}>
          <ChangeForm
            mode={mode}
            onDone={(ok) => {
              setMode(null);
              setSent(ok);
            }}
          />
        </Panel>
      ) : null}
      <Panel title="Accounts">
        <Table
          head={[
            "Bank",
            "Account number",
            "Holder",
            "Status",
            "Approved by",
            "",
          ]}
        >
          {accounts.map((a) => (
            <tr key={a.id}>
              <td>{label("BANK", a.bankCode)}</td>
              <td className="tabular">{a.accountNumber}</td>
              <td>{a.accountHolder}</td>
              <td>
                <StatusBadge
                  code={a.isActive ? "ACTIVE" : "CLOSED"}
                  label={a.isActive ? "Active" : "Inactive"}
                />
              </td>
              <td className="text-ink-soft text-xs">{a.approvedBy}</td>
              <td className="text-right whitespace-nowrap">
                {pendingFor.has(a.id) ? (
                  <span className="text-warning text-sm">
                    Change waiting for review
                  </span>
                ) : null}
                {!pendingFor.has(a.id) && a.isActive ? (
                  <>
                    <Button
                      onClick={() => {
                        setMode({ action: "UPDATE", account: a });
                        setSent(false);
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      Request change
                    </Button>
                    <Button
                      onClick={() => {
                        setMode({ action: "DEACTIVATE", account: a });
                        setSent(false);
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      Deactivate
                    </Button>
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      </Panel>
      <Panel className="mt-6" title="Change requests">
        <Table
          head={["Requested", "Action", "Change", "By", "Status", "Review"]}
        >
          {requests.map((r) => {
            const p = r.payload as Record<string, string>;
            return (
              <tr key={r.id}>
                <td className="text-xs whitespace-nowrap">
                  {formatDateTime(r.createdAt)}
                </td>
                <td>{r.action.toLowerCase()}</td>
                <td className="text-sm">
                  {p.accountNumber
                    ? `${label("BANK", p.bankCode)} ${p.accountNumber}`
                    : "Deactivate account"}
                  <span className="text-ink-soft block text-xs">
                    {r.reason}
                  </span>
                </td>
                <td className="text-xs">{r.requestedBy}</td>
                <td>
                  <StatusBadge code={r.status} />
                </td>
                <td className="text-ink-soft text-xs">
                  {r.reviewedBy
                    ? `${r.reviewedBy}${r.reviewNote ? `: ${r.reviewNote}` : ""}`
                    : "Waiting"}
                </td>
              </tr>
            );
          })}
        </Table>
      </Panel>
    </>
  );
}

function ChangeForm({
  mode,
  onDone,
}: {
  mode: NonNullable<Mode>;
  onDone: (ok: boolean) => void;
}) {
  const { options } = useRefs();
  const a = mode.account;
  const form = useFormSubmit(
    useServerFn(submitBankChange),
    (f) => ({
      accountId: a?.id,
      action: mode.action,
      bankCode: String(f.get("bankCode") ?? a?.bankCode ?? ""),
      accountNumber: String(f.get("accountNumber") ?? a?.accountNumber ?? ""),
      accountHolder: String(f.get("accountHolder") ?? a?.accountHolder ?? ""),
      reason: String(f.get("reason") ?? ""),
    }),
    () => onDone(true)
  );
  return (
    <form
      className="grid gap-4 sm:grid-cols-3"
      noValidate
      onSubmit={form.onSubmit}
    >
      {mode.action === "DEACTIVATE" ? (
        <p className="sm:col-span-3">
          Deactivate account{" "}
          <span className="tabular font-medium">{a?.accountNumber}</span>.
          Participants will no longer be able to choose it.
        </p>
      ) : (
        <>
          <Field error={form.errors.bankCode} label="Bank">
            {(p) => (
              <Select {...p} defaultValue={a?.bankCode ?? ""} name="bankCode">
                <option disabled value="">
                  Choose a bank
                </option>
                {options("BANK").map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.code} {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field error={form.errors.accountNumber} label="Account number">
            {(p) => (
              <Input
                {...p}
                defaultValue={a?.accountNumber}
                inputMode="numeric"
                name="accountNumber"
              />
            )}
          </Field>
          <Field error={form.errors.accountHolder} label="Account holder">
            {(p) => (
              <Input
                {...p}
                defaultValue={a?.accountHolder ?? "PT TiketKu Nusantara"}
                name="accountHolder"
              />
            )}
          </Field>
        </>
      )}
      <Field
        className="sm:col-span-3"
        error={form.errors.reason}
        label="Reason for the reviewer"
      >
        {(p) => <Textarea {...p} name="reason" />}
      </Field>
      <FormFooter
        failure={form.failure}
        onCancel={() => onDone(false)}
        pending={form.pending}
        submitLabel="Submit for approval"
      />
    </form>
  );
}
