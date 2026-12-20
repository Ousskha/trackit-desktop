import { createFileRoute } from "@tanstack/react-router";
import RequirePermission from "@/components/RequirePermission";
import { lazy } from "react";

// Lazy: Profits pulls in Recharts (~400KB). Loading it on demand keeps the
// initial bundle small and first paint fast; the router preloads it on hover.
const ProfitsPage = lazy(() => import("@/pages/Profits"));

export const Route = createFileRoute("/_app/profits")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — الأرباح" }] }),
  component: () => (
    <RequirePermission perm="profits">
      <ProfitsPage />
    </RequirePermission>
  ),
});
