import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, useRouter } from "@tanstack/react-router";
import { Button, buttonClass } from "./ui";

export const DefaultCatchBoundary = ({ error: raw }: ErrorComponentProps) => {
  const router = useRouter();
  const error = raw instanceof Error ? raw : new Error(String(raw));
  const signIn = error.message.toLowerCase().includes("sign in");
  return (
    <div className="mx-auto flex max-w-lg flex-col items-start gap-4 px-6 py-20">
      <h1 className="text-2xl font-bold">
        {signIn ? "Sign in to continue" : "This page could not load"}
      </h1>
      <p className="text-ink-soft">{error.message}</p>
      <div className="flex gap-2">
        {signIn ? (
          <Link className={buttonClass()} to="/sign-in">
            Sign in
          </Link>
        ) : (
          <Button onClick={() => router.invalidate()}>Try again</Button>
        )}
        <Link className={buttonClass("secondary")} to="/">
          Back to events
        </Link>
      </div>
    </div>
  );
};

export const NotFound = () => (
  <div className="mx-auto flex max-w-lg flex-col items-start gap-4 px-6 py-20">
    <h1 className="text-2xl font-bold">Page not found</h1>
    <p className="text-ink-soft">
      The link may be old, or the event is no longer listed.
    </p>
    <Link className={buttonClass()} to="/">
      Browse events
    </Link>
  </div>
);
