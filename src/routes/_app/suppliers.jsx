import { createFileRoute } from "@tanstack/react-router";
import Contacts from "@/pages/Contacts";
import RequirePermission from "@/components/RequirePermission";

export const Route = createFileRoute("/_app/suppliers")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — الموردون" }] }),
  component: () => (
    <RequirePermission perm="suppliers">
      <Contacts type="supplier" />
    </RequirePermission>
  ),
});