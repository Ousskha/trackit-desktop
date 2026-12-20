import { createFileRoute } from "@tanstack/react-router";
import { NewPurchase } from "@/pages/Purchases";
import RequirePermission from "@/components/RequirePermission";

export const Route = createFileRoute("/_app/purchases_/new")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — شراء جديد" }] }),
  component: () => (
    <RequirePermission perm="purchases">
      <NewPurchase />
    </RequirePermission>
  ),
});