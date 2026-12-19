import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { useState } from "react";
import { z } from "zod";
import { Button, Field, Input, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { isValidEmail } from "@/lib/dq";

export const Route = createFileRoute("/_site/sign-up")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () => ({ meta: [{ title: "Create account | TiketKu" }] }),
  component: SignUpPage,
});

function SignUpPage() {
  const { redirect } = Route.useSearch();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "")
      .trim()
      .toLowerCase();
    const password = String(form.get("password") ?? "");
    const errors: Record<string, string> = {};
    if (name.length < 3) {
      errors.name = "Enter your full name.";
    }
    if (!isValidEmail(email)) {
      errors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      errors.password = "Use at least 8 characters.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      return;
    }
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.signUp.email({
      name,
      email,
      password,
    });
    if (authError) {
      setError(
        authError.code === "USER_ALREADY_EXISTS" ||
          authError.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
          ? "An account with this email already exists. Sign in instead."
          : (authError.message ?? "Could not create the account.")
      );
      setPending(false);
      return;
    }
    await router.invalidate();
    await router.navigate({ to: "/profile", search: { redirect } });
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold">Create your account</h1>
      <p className="text-ink-soft mt-1">
        Already registered?{" "}
        <Link
          className="text-accent underline"
          search={{ redirect }}
          to="/sign-in"
        >
          Sign in
        </Link>
      </p>
      <form
        className="mt-8 flex flex-col gap-4"
        method="post"
        noValidate
        onSubmit={onSubmit}
      >
        <Field error={fieldErrors.name} label="Full name">
          {(p) => <Input {...p} autoComplete="name" name="name" />}
        </Field>
        <Field error={fieldErrors.email} label="Email">
          {(p) => (
            <Input {...p} autoComplete="email" name="email" type="email" />
          )}
        </Field>
        <Field
          error={fieldErrors.password}
          hint="At least 8 characters."
          label="Password"
        >
          {(p) => (
            <Input
              {...p}
              autoComplete="new-password"
              name="password"
              type="password"
            />
          )}
        </Field>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button pending={pending} type="submit">
          Create account
        </Button>
      </form>
    </div>
  );
}
