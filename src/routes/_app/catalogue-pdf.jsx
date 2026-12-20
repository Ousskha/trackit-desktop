import { createFileRoute } from "@tanstack/react-router";
import RequirePermission from "@/components/RequirePermission";
import { lazy } from "react";

const CataloguePdf = lazy(() => import("@/pages/CataloguePdf"));

export const Route = createFileRoute("/_app/catalogue-pdf")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — Catalogue PDF" }] }),
  component: () => (
    <RequirePermission perm="sales">
      <CataloguePdf />
    </RequirePermission>
  ),
});
