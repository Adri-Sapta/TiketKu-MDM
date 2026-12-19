import { createFileRoute, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CameraOff, CheckCircle2, XCircle } from "lucide-react";
import type { FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Field,
  Input,
  Notice,
  PageHeader,
  Select,
} from "@/components/ui";
import { cn, formatDate } from "@/lib/format";
import type { CheckinResult } from "@/server/ops.fns";
import { checkIn, listCheckinEvents } from "@/server/ops.fns";

export const Route = createFileRoute("/console/check-in")({
  beforeLoad: ({ context }) => {
    if (context.viewer?.role !== "admin") {
      throw redirect({ to: "/console" });
    }
  },
  loader: () => listCheckinEvents(),
  component: CheckInPage,
});

function CheckInPage() {
  const events = Route.useLoaderData();
  const submit = useServerFn(checkIn);
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [result, setResult] = useState<CheckinResult | null>(null);
  const [counts, setCounts] = useState(() =>
    Object.fromEntries(events.map((e) => [e.id, e.attended]))
  );
  const [busy, setBusy] = useState(false);
  const lastScan = useRef<{ value: string; at: number } | null>(null);
  const event = events.find((e) => e.id === eventId);

  const handle = useCallback(
    async (input: string) => {
      if (!(input.trim() && eventId) || busy) {
        return;
      }
      setBusy(true);
      try {
        const r = await submit({ data: { eventId, input } });
        setResult(r);
        if (r.ok) {
          setCounts((c) => ({ ...c, [eventId]: (c[eventId] ?? 0) + 1 }));
        }
      } catch (e) {
        setResult({
          ok: false,
          message: e instanceof Error ? e.message : "Check-in failed.",
        });
      } finally {
        setBusy(false);
      }
    },
    [eventId, busy, submit]
  );

  const onScan = useCallback(
    (value: string) => {
      // Ignore the same code seen again within 3 seconds (camera keeps reading).
      const now = Date.now();
      if (
        lastScan.current &&
        lastScan.current.value === value &&
        now - lastScan.current.at < 3000
      ) {
        return;
      }
      lastScan.current = { value, at: now };
      handle(value);
    },
    [handle]
  );

  const onManual = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const value = String(new FormData(form).get("code") ?? "");
    handle(value);
    form.reset();
  };

  return (
    <>
      <PageHeader
        description="Scan the QR code on the participant's e-ticket. Each ticket can enter once."
        title="Check-in"
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="flex flex-col gap-5">
          <Field label="Event at this gate">
            {(p) => (
              <Select
                {...p}
                onChange={(e) => setEventId(e.target.value)}
                value={eventId}
              >
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({formatDate(e.startsAt)})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {event ? (
            <p className="text-ink-soft text-sm" data-testid="checkin-count">
              <span className="tabular text-ink font-semibold">
                {counts[eventId] ?? 0}
              </span>{" "}
              of <span className="tabular">{event.confirmed}</span> ticket
              holders checked in
            </p>
          ) : null}
          <Scanner onScan={onScan} />
          <form className="flex items-end gap-2" onSubmit={onManual}>
            <Field
              className="flex-1"
              hint="Use this when the camera cannot read the code."
              label="Ticket code"
            >
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  name="code"
                  placeholder="TK-XXXXXX"
                />
              )}
            </Field>
            <Button className="mb-6" pending={busy} type="submit">
              Check in
            </Button>
          </form>
        </div>
        <div aria-live="polite">
          {result ? (
            <div
              className={cn(
                "flex flex-col items-center gap-3 rounded-2xl border-2 p-8 text-center",
                result.ok
                  ? "border-success bg-success-soft"
                  : "border-danger bg-danger-soft"
              )}
              data-testid="checkin-result"
            >
              {result.ok ? (
                <CheckCircle2 aria-hidden className="text-success size-14" />
              ) : (
                <XCircle aria-hidden className="text-danger size-14" />
              )}
              <p className="text-2xl font-bold">
                {result.ok ? "Welcome in" : "Do not admit"}
              </p>
              {result.name ? (
                <p className="text-lg font-semibold">{result.name}</p>
              ) : null}
              {result.code ? (
                <p className="tabular text-ink-soft">{result.code}</p>
              ) : null}
              <p>{result.ok ? result.ticket : result.message}</p>
            </div>
          ) : (
            <div className="border-line text-ink-soft flex h-full min-h-60 items-center justify-center rounded-2xl border border-dashed p-8 text-center">
              The result of each scan appears here.
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Scanner({ onScan }: { onScan: (value: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<{ stop: () => void; destroy: () => void } | null>(
    null
  );
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const stop = useCallback(() => {
    scannerRef.current?.stop();
    scannerRef.current?.destroy();
    scannerRef.current = null;
    setActive(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = async () => {
    setError(null);
    if (!videoRef.current) {
      return;
    }
    try {
      const { default: QrScanner } = await import("qr-scanner");
      const scanner = new QrScanner(
        videoRef.current,
        (r) => onScanRef.current(r.data),
        { highlightScanRegion: true, returnDetailedScanResult: true }
      );
      await scanner.start();
      scannerRef.current = scanner;
      setActive(true);
    } catch {
      setError(
        "The camera could not start. Allow camera access, or type the ticket code below."
      );
      stop();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "bg-ink overflow-hidden rounded-xl",
          active ? "block" : "hidden"
        )}
      >
        <video
          className="aspect-video w-full object-cover"
          muted
          playsInline
          ref={videoRef}
        />
      </div>
      {error ? <Notice tone="warning">{error}</Notice> : null}
      <div>
        {active ? (
          <Button onClick={stop} variant="secondary">
            <CameraOff aria-hidden className="size-4" />
            Stop camera
          </Button>
        ) : (
          <Button onClick={start} variant="secondary">
            <Camera aria-hidden className="size-4" />
            Scan with camera
          </Button>
        )}
      </div>
    </div>
  );
}
