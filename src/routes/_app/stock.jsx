import { createFileRoute } from "@tanstack/react-router";
import RequirePermission from "@/components/RequirePermission";
import { lazy } from "react";

const StockPage = lazy(() => import("@/pages/Stock"));

export const Route = createFileRoute("/_app/stock")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — المخزون" }] }),
  component: () => (
    <RequirePermission perm="stock">
      <StockPage />
    </RequirePermission>
  ),
});
