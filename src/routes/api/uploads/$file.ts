import { readFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tPayment, tRegistration } from "@/db/schema";
import { UPLOAD_DIR } from "@/server/booking-core";
import { getParticipantForUser, getSessionUser } from "@/server/core";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".svg": "image/svg+xml",
};

/** Payment proofs are private: admins, stewards, or the paying participant. */
export const Route = createFileRoute("/api/uploads/$file")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getSessionUser(request.headers);
        if (!user) {
          return new Response("Sign in required.", { status: 401 });
        }
        const file = basename(params.file);
        if (user.role === "participant") {
          const owner = getParticipantForUser(user.id);
          const payment = db
            .select({ participantId: tRegistration.participantId })
            .from(tPayment)
            .innerJoin(
              tRegistration,
              eq(tRegistration.id, tPayment.registrationId)
            )
            .where(eq(tPayment.proofFile, file))
            .get();
          if (!(owner && payment && payment.participantId === owner.id)) {
            return new Response("Not found.", { status: 404 });
          }
        }
        try {
          const bytes = readFileSync(join(UPLOAD_DIR, file));
          return new Response(new Uint8Array(bytes), {
            headers: {
              "content-type":
                TYPES[extname(file).toLowerCase()] ??
                "application/octet-stream",
              "cache-control": "private, max-age=300",
              "content-security-policy":
                "default-src 'none'; style-src 'unsafe-inline'",
            },
          });
        } catch {
          return new Response("Not found.", { status: 404 });
        }
      },
    },
  },
});
