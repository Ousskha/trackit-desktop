import { createFileRoute } from "@tanstack/react-router";
import RequirePermission from "@/components/RequirePermission";
import { lazy } from "react";

const HistoryPage = lazy(() => import("@/pages/History"));

export const Route = createFileRoute("/_app/history")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — السجل" }] }),
  component: () => (
    <RequirePermission perm="sales">
      <HistoryPage />
    </RequirePermission>
  ),
});
