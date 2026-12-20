import { createFileRoute } from "@tanstack/react-router";
import RequirePermission from "@/components/RequirePermission";
import { lazy } from "react";

const DebtsPage = lazy(() => import("@/pages/Debts"));

export const Route = createFileRoute("/_app/debts")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — الديون" }] }),
  component: () => (
    <RequirePermission perm="debts">
      <DebtsPage />
    </RequirePermission>
  ),
});
