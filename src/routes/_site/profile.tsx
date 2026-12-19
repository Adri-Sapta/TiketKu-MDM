import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { z } from "zod";
import {
  Button,
  Field,
  Input,
  Notice,
  PageHeader,
  Select,
} from "@/components/ui";
import { checkParticipant, normalizePhone } from "@/lib/dq";
import { useRefs } from "@/lib/refs";
import { getMyProfile, saveMyProfile } from "@/server/participant.fns";

export const Route = createFileRoute("/_site/profile")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  beforeLoad: ({ context, location }) => {
    if (!context.viewer) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
    if (context.viewer.role !== "participant") {
      throw redirect({ to: "/console" });
    }
  },
  loader: () => getMyProfile(),
  head: () => ({ meta: [{ title: "Your profile | TiketKu" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user, participant } = Route.useLoaderData();
  const { redirect: next } = Route.useSearch();
  const { refs, options } = useRefs();
  const router = useRouter();
  const save = useServerFn(saveMyProfile);
  const initialProvince =
    refs.CITY?.find((c) => c.code === participant?.cityCode)?.parentCode ?? "";
  const [province, setProvince] = useState(initialProvince);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<null | { duplicates: number }>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const data = {
      fullName: String(form.get("fullName") ?? ""),
      phone: String(form.get("phone") ?? ""),
      identityTypeCode: String(form.get("identityTypeCode") ?? ""),
      identityNumber: String(form.get("identityNumber") ?? "")
        .trim()
        .toUpperCase(),
      cityCode: String(form.get("cityCode") ?? ""),
    };
    // Instant feedback with the same rules the server enforces.
    const local: Record<string, string> = {};
    for (const issue of checkParticipant({
      ...data,
      email: user.email,
      phone: normalizePhone(data.phone),
    })) {
      local[issue.field] ??= issue.message;
    }
    setErrors(local);
    setSaved(null);
    if (Object.keys(local).length) {
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const result = await save({ data });
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      await router.invalidate();
      if (next && !participant) {
        await router.navigate({ to: next });
        return;
      }
      setSaved({ duplicates: result.possibleDuplicates });
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <PageHeader
        description={
          participant
            ? "Keep your details current so your tickets show the right name."
            : "We need a few details before you book. Choices come from our standard lists so your data stays consistent."
        }
        title={participant ? "Your profile" : "Complete your profile"}
      />
      {participant?.isVerified ? (
        <p className="text-success mb-6 inline-flex items-center gap-1.5 text-sm">
          <BadgeCheck aria-hidden className="size-4" />
          Verified by a data steward
        </p>
      ) : null}
      <form
        className="border-line bg-surface flex flex-col gap-5 rounded-xl border p-6"
        method="post"
        noValidate
        onSubmit={onSubmit}
      >
        <Field
          error={errors.fullName}
          hint="As written on your identity document."
          label="Full name"
        >
          {(p) => (
            <Input
              {...p}
              defaultValue={participant?.fullName ?? user.name}
              name="fullName"
            />
          )}
        </Field>
        <Field
          hint="Your sign-in email. It is used to match your records."
          label="Email"
        >
          {(p) => <Input {...p} disabled value={user.email} />}
        </Field>
        <Field
          error={errors.phone}
          hint="Indonesian mobile number. 0812… and +62812… both work."
          label="Mobile number"
        >
          {(p) => (
            <Input
              {...p}
              autoComplete="tel"
              defaultValue={participant?.phone ?? ""}
              inputMode="tel"
              name="phone"
              placeholder="+62812 3456 7890"
            />
          )}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field error={errors.identityTypeCode} label="Identity type">
            {(p) => (
              <Select
                {...p}
                defaultValue={participant?.identityTypeCode ?? ""}
                name="identityTypeCode"
              >
                <option disabled value="">
                  Choose a document
                </option>
                {options("IDENTITY_TYPE").map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            error={errors.identityNumber}
            hint="KTP numbers (NIK) are 16 digits."
            label="Identity number"
          >
            {(p) => (
              <Input
                {...p}
                defaultValue={participant?.identityNumber ?? ""}
                name="identityNumber"
              />
            )}
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Province">
            {(p) => (
              <Select
                {...p}
                name="province"
                onChange={(e) => setProvince(e.target.value)}
                value={province}
              >
                <option disabled value="">
                  Choose a province
                </option>
                {options("PROVINCE").map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field error={errors.cityCode} label="City or regency">
            {(p) => (
              <Select
                {...p}
                defaultValue={participant?.cityCode ?? ""}
                disabled={!province}
                key={province}
                name="cityCode"
              >
                <option value="">
                  {province ? "Choose a city" : "Choose a province first"}
                </option>
                {options("CITY", province).map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        {failure ? <Notice tone="danger">{failure}</Notice> : null}
        {saved ? (
          <Notice title="Profile saved" tone="success">
            {saved.duplicates
              ? "We found an older record that may also be yours. A data steward will review and combine them, so your past tickets stay together."
              : null}
          </Notice>
        ) : null}
        <div>
          <Button pending={pending} type="submit">
            {participant ? "Save profile" : "Save and continue"}
          </Button>
        </div>
      </form>
    </div>
  );
}
