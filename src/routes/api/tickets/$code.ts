import { createFileRoute } from "@tanstack/react-router";
import { and, eq } from "drizzle-orm";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import { db } from "@/db";
import {
  mEvent,
  mParticipant,
  mTicketType,
  refValue,
  tRegistration,
} from "@/db/schema";
import { formatDate, formatMoney, formatTime } from "@/lib/format";
import { currentVenue } from "@/server/catalog-core";
import {
  getParticipantForUser,
  getSessionUser,
  resolveGolden,
} from "@/server/core";

const INK = rgb(0.075, 0.129, 0.247);
const SOFT = rgb(0.29, 0.337, 0.447);
const ACCENT = rgb(0.141, 0.314, 0.839);
const LINE = rgb(0.867, 0.886, 0.922);
const LINE_RE = /.{1,34}(?:\s|$)/gu;
const NON_ASCII_RE = /[^\x20-\x7E]/gu;

/** pdf-lib standard fonts only cover WinAnsi; keep text printable. */
const safe = (text: string) => text.replace(NON_ASCII_RE, "-");

export const Route = createFileRoute("/api/tickets/$code")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getSessionUser(request.headers);
        if (!user) {
          return new Response("Sign in required.", { status: 401 });
        }
        const reg = db
          .select()
          .from(tRegistration)
          .where(eq(tRegistration.code, params.code))
          .get();
        if (!reg) {
          return new Response("Not found.", { status: 404 });
        }
        if (user.role === "participant") {
          const me = getParticipantForUser(user.id);
          if (!(me && resolveGolden(reg.participantId)?.id === me.id)) {
            return new Response("Not found.", { status: 404 });
          }
        }
        if (!["CONFIRMED", "ATTENDED"].includes(reg.statusCode)) {
          return new Response(
            "The e-ticket is issued after payment is verified.",
            {
              status: 409,
            }
          );
        }
        const event = db
          .select()
          .from(mEvent)
          .where(eq(mEvent.id, reg.eventId))
          .get();
        const ticket = db
          .select()
          .from(mTicketType)
          .where(eq(mTicketType.ticketTypeKey, reg.ticketTypeKey))
          .get();
        const holder =
          resolveGolden(reg.participantId) ??
          db
            .select()
            .from(mParticipant)
            .where(eq(mParticipant.id, reg.participantId))
            .get();
        if (!(event && ticket && holder)) {
          return new Response("Not found.", { status: 404 });
        }
        const venue = currentVenue(event.venueId);
        const city = venue
          ? db
              .select()
              .from(refValue)
              .where(
                and(
                  eq(refValue.domain, "CITY"),
                  eq(refValue.code, venue.cityCode)
                )
              )
              .get()?.label
          : "";

        const pdf = await PDFDocument.create();
        pdf.setTitle(`TiketKu e-ticket ${reg.code}`);
        const page = pdf.addPage([420, 640]);
        const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
        const regular = await pdf.embedFont(StandardFonts.Helvetica);
        const { height } = page.getSize();

        page.drawRectangle({
          x: 0,
          y: height - 70,
          width: 420,
          height: 70,
          color: INK,
        });
        page.drawText("TiketKu", {
          x: 28,
          y: height - 44,
          size: 22,
          font: bold,
          color: rgb(1, 1, 1),
        });
        page.drawText("E-ticket", {
          x: 330,
          y: height - 42,
          size: 12,
          font: regular,
          color: rgb(0.8, 0.85, 1),
        });

        let y = height - 112;
        const nameLines = safe(event.name).match(LINE_RE) ?? [event.name];
        for (const line of nameLines.slice(0, 3)) {
          page.drawText(line.trim(), {
            x: 28,
            y,
            size: 18,
            font: bold,
            color: INK,
          });
          y -= 24;
        }
        y -= 6;
        const rows: [string, string][] = [
          [
            "Date",
            `${formatDate(event.startsAt)}, ${formatTime(event.startsAt)} WIB`,
          ],
          ["Venue", `${venue?.name ?? ""}${city ? `, ${city}` : ""}`],
          [
            "Ticket",
            `${ticket.name} (${formatMoney(reg.amount, event.currencyCode)})`,
          ],
          ["Holder", holder.fullName],
        ];
        for (const [label, value] of rows) {
          page.drawText(label, {
            x: 28,
            y,
            size: 10,
            font: regular,
            color: SOFT,
          });
          page.drawText(safe(value).slice(0, 58), {
            x: 92,
            y,
            size: 11,
            font: bold,
            color: INK,
          });
          y -= 22;
        }

        // Tear line
        y -= 8;
        for (let x = 20; x < 400; x += 10) {
          page.drawLine({
            start: { x, y },
            end: { x: x + 5, y },
            thickness: 1,
            color: LINE,
          });
        }
        page.drawCircle({ x: 0, y, size: 12, color: rgb(0.965, 0.969, 0.976) });
        page.drawCircle({
          x: 420,
          y,
          size: 12,
          color: rgb(0.965, 0.969, 0.976),
        });

        const png = await QRCode.toBuffer(
          `TIKETKU:${reg.code}:${reg.qrToken}`,
          {
            margin: 1,
            width: 360,
            color: { dark: "#13213f", light: "#ffffff" },
          }
        );
        const qr = await pdf.embedPng(png);
        const size = 200;
        page.drawImage(qr, {
          x: (420 - size) / 2,
          y: y - 30 - size,
          width: size,
          height: size,
        });
        page.drawText(reg.code, {
          x: (420 - bold.widthOfTextAtSize(reg.code, 20)) / 2,
          y: y - 62 - size,
          size: 20,
          font: bold,
          color: ACCENT,
        });
        const note = "Show this QR code at the entrance. One scan per ticket.";
        page.drawText(note, {
          x: (420 - regular.widthOfTextAtSize(note, 9)) / 2,
          y: 28,
          size: 9,
          font: regular,
          color: SOFT,
        });

        const bytes = await pdf.save();
        return new Response(new Uint8Array(bytes), {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="TiketKu-${reg.code}.pdf"`,
          },
        });
      },
    },
  },
});
