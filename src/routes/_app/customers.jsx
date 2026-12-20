import { createFileRoute } from "@tanstack/react-router";
import Contacts from "@/pages/Contacts";
import RequirePermission from "@/components/RequirePermission";

export const Route = createFileRoute("/_app/customers")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — العملاء" }] }),
  component: () => (
    <RequirePermission perm="customers">
      <Contacts type="customer" />
    </RequirePermission>
  ),
});