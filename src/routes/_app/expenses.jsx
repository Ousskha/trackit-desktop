import { createFileRoute } from "@tanstack/react-router";
import Expenses from "@/pages/Expenses";
import RequirePermission from "@/components/RequirePermission";

export const Route = createFileRoute("/_app/expenses")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — المصاريف" }] }),
  component: () => (
    <RequirePermission perm="expenses">
      <Expenses />
    </RequirePermission>
  ),
});