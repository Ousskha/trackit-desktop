import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { LanguageProvider } from "@/components/LanguageProvider";
import SplashGate from "@/components/SplashGate";
import InvoicePreviewHost from "@/components/InvoicePreviewHost";
import { LicenseGate } from "@/components/LicenseUI";
import AppErrorBoundary from "@/components/AppErrorBoundary";
import { installNavGuard } from "@/lib/nav-guard";
import { useEffect } from "react";
import VirtualKeyboard from "@/components/VirtualKeyboard";
import appCss from "@/index.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1.0" },
      { title: "Trackit — Premium POS & Inventory Management" },
      {
        name: "description",
        content: "Trackit: نظام نقاط بيع و إدارة مخزون احترافي و سريع، يعمل أوفلاين بالكامل.",
      },
      { name: "theme-color", content: "#0b1220" },
      { property: "og:title", content: "Trackit — POS & Inventory" },
      {
        property: "og:description",
        content: "Premium offline POS, inventory, debts and profits — built for daily business use.",
      },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preload", href: "/fonts/cairo-arabic-400-normal.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
    // Rendered through HeadContent so server and client HTML match exactly.
    // (A hand-written <script> next to <HeadContent/> caused a hydration
    // mismatch: the server emitted a placeholder where the client had the
    // script.) Still runs before paint, so the persisted theme applies
    // with no flash.
    headScripts: [
      {
        children:
          "try{var t=localStorage.getItem('vf-theme')||'dark';if(t==='light'){document.documentElement.classList.add('light')}}catch(e){}",
      },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: RootComponent,
});

function RootComponent() {
  useEffect(() => installNavGuard(), []);
  return (
    <ThemeProvider>
      <LanguageProvider>
        <TooltipProvider>
          <AppErrorBoundary label="root">
            <LicenseGate>
              <Outlet />
            </LicenseGate>
          </AppErrorBoundary>
          <Toaster />
          <SonnerToaster />
          <VirtualKeyboard />
          <AppErrorBoundary label="preview" compact><InvoicePreviewHost /></AppErrorBoundary>
          <SplashGate />
        </TooltipProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

// The document. There is no index.html: the server renders <html> from here.
function RootDocument({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}