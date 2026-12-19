import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { useState } from "react";
import { z } from "zod";
import { Button, Field, Input, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { getViewer } from "@/server/session.fns";

export const Route = createFileRoute("/_site/sign-in")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () => ({ meta: [{ title: "Sign in | TiketKu" }] }),
  component: SignInPage,
});

const DEMO = [
  ["participant@tiketku.test", "Participant", "Books tickets and pays"],
  ["admin@tiketku.test", "Admin", "Verifies payments, runs check-in"],
  ["steward@tiketku.test", "Data steward", "Governs master and reference data"],
] as const;
const DEMO_PASSWORD = "TiketKu#2026";

function SignInPage() {
  const { redirect } = Route.useSearch();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const afterSignIn = async () => {
    await router.invalidate();
    const viewer = await getViewer();
    if (viewer && viewer.role !== "participant") {
      await router.navigate({ to: "/console" });
    } else if (viewer && !viewer.hasProfile) {
      await router.navigate({ to: "/profile", search: { redirect } });
    } else {
      await router.navigate({ to: redirect ?? "/my" });
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.signIn.email({
      email,
      password,
    });
    if (authError) {
      setError(
        authError.status === 401
          ? "Email or password is incorrect."
          : (authError.message ?? "Sign in failed.")
      );
      setPending(false);
      return;
    }
    await afterSignIn();
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2">
      <div>
        <h1 className="text-3xl font-bold">Sign in</h1>
        <p className="text-ink-soft mt-1">
          New here?{" "}
          <Link
            className="text-accent underline"
            search={{ redirect }}
            to="/sign-up"
          >
            Create an account
          </Link>
        </p>
        <form
          className="mt-8 flex flex-col gap-4"
          method="post"
          onSubmit={onSubmit}
        >
          <Field label="Email">
            {(p) => (
              <Input
                {...p}
                autoComplete="username"
                name="email"
                onChange={(e) => setEmail(e.target.value)}
                required
                type="email"
                value={email}
              />
            )}
          </Field>
          <Field label="Password">
            {(p) => (
              <Input
                {...p}
                autoComplete="current-password"
                name="password"
                onChange={(e) => setPassword(e.target.value)}
                required
                type="password"
                value={password}
              />
            )}
          </Field>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button pending={pending} type="submit">
            Sign in
          </Button>
        </form>
      </div>
      <section
        aria-labelledby="demo-heading"
        className="border-line bg-surface rounded-xl border p-6"
      >
        <h2 className="font-semibold" id="demo-heading">
          Demo accounts
        </h2>
        <p className="text-ink-soft mt-1 text-sm">
          Every demo account uses the password{" "}
          <code className="bg-surface-2 text-ink rounded px-1.5 py-0.5">
            {DEMO_PASSWORD}
          </code>
          . Pick one to fill the form.
        </p>
        <ul className="mt-4 flex flex-col gap-2">
          {DEMO.map(([demoEmail, role, does]) => (
            <li key={demoEmail}>
              <button
                className="border-line hover:border-accent flex w-full flex-col items-start rounded-lg border px-4 py-3 text-left"
                onClick={() => {
                  setEmail(demoEmail);
                  setPassword(DEMO_PASSWORD);
                }}
                type="button"
              >
                <span className="font-medium">{role}</span>
                <span className="text-ink-soft text-sm">
                  {demoEmail}. {does}.
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
