import { useRouter } from "@tanstack/react-router";
import { History } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Button, Notice, Table } from "./ui";

type Result = { ok: true } | { ok: false; errors: Record<string, string> };

/** Submit a form to a server function that returns field errors. */
export const useFormSubmit = <T,>(
  fn: (args: {
    data: T;
  }) => Promise<Result | { ok: true; [k: string]: unknown }>,
  build: (form: FormData) => T,
  onDone?: () => void
) => {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPending(true);
    setFailure(null);
    try {
      const result = (await fn({
        data: build(new FormData(e.currentTarget)),
      })) as Result;
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      setErrors({});
      await router.invalidate();
      onDone?.();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  };
  return { errors, failure, pending, onSubmit };
};

export const FormFooter = ({
  pending,
  failure,
  submitLabel,
  onCancel,
}: {
  pending: boolean;
  failure: string | null;
  submitLabel: string;
  onCancel?: () => void;
}) => (
  <div className="flex flex-col gap-3 sm:col-span-full">
    {failure ? <Notice tone="danger">{failure}</Notice> : null}
    <div className="flex gap-2">
      <Button pending={pending} type="submit">
        {submitLabel}
      </Button>
      {onCancel ? (
        <Button onClick={onCancel} variant="ghost">
          Cancel
        </Button>
      ) : null}
    </div>
  </div>
);

/** Datetime-local value in Asia/Jakarta (WIB). */
export const toWibInput = (date: Date | string | number) => {
  const d = new Date(new Date(date).getTime() + 7 * 3_600_000);
  return d.toISOString().slice(0, 16);
};

interface Version {
  changedBy: string | null;
  isCurrent: boolean;
  key: number;
  validFrom: Date;
  validTo: Date | null;
  values: Record<string, string | number>;
}

/** SCD Type 2 version table: one row per historical version. */
export const VersionHistory = ({
  versions,
  money = [],
}: {
  versions: Version[];
  money?: string[];
}) => {
  const columns = Object.keys(versions[0]?.values ?? {});
  return (
    <div className="bg-surface-2 rounded-lg p-3">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <History aria-hidden className="size-4" />
        Version history (SCD Type 2)
      </p>
      <Table
        head={[...columns, "Valid from", "Valid to", "Current", "Changed by"]}
      >
        {versions.map((v) => (
          <tr key={v.key}>
            {columns.map((c) => (
              <td className="tabular" key={c}>
                {money.includes(c)
                  ? formatMoney(Number(v.values[c]))
                  : v.values[c]}
              </td>
            ))}
            <td className="text-xs whitespace-nowrap">
              {formatDateTime(v.validFrom)}
            </td>
            <td className="text-xs whitespace-nowrap">
              {v.validTo ? formatDateTime(v.validTo) : "Open"}
            </td>
            <td>{v.isCurrent ? "Yes" : "No"}</td>
            <td className="text-xs">{v.changedBy ?? "System"}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
};
