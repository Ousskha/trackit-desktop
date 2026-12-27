import { createFileRoute } from "@tanstack/react-router";
import RequirePermission from "@/components/RequirePermission";
import { lazy } from "react";

const ProductReport = lazy(() => import("@/pages/ProductReport"));

export const Route = createFileRoute("/_app/product-report")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — Product report" }] }),
  component: () => (
    <RequirePermission perm="sales">
      <ProductReport />
    </RequirePermission>
  ),
});
