/// <reference types="vite/client" />
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { themeScript } from "@/components/common";
import type { Viewer } from "@/server/session.fns";
import { getRefCatalog, getViewer } from "@/server/session.fns";
import appCss from "@/styles.css?url";

interface RouterContext {
  viewer?: Viewer | null;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async () => ({ viewer: await getViewer() }),
  loader: async () => ({ refs: await getRefCatalog() }),
  staleTime: 30_000,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TiketKu: event tickets with verified payments" },
      {
        name: "description",
        content:
          "Book event tickets, pay by transfer, virtual account or QRIS, and get a QR e-ticket once payment is verified.",
      },
      { name: "theme-color", content: "#13213f" },
    ],
    links: [
      { rel: "preconnect", href: "https://api.fontshare.com" },
      {
        rel: "stylesheet",
        href: "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),
  component: RootComponent,
  shellComponent: RootDocument,
});

function RootComponent() {
  // Marks the document as interactive; the E2E suite waits for this.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  return <Outlet />;
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static theme bootstrap */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
