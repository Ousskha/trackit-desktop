import { createFileRoute } from "@tanstack/react-router";
import { NewSale } from "@/pages/Sales";
import RequirePermission from "@/components/RequirePermission";

export const Route = createFileRoute("/_app/sales_/new")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — بيع جديد" }] }),
  component: () => (
    <RequirePermission perm="sales">
      <NewSale />
    </RequirePermission>
  ),
});