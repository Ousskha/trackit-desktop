import { createFileRoute } from "@tanstack/react-router";
import ActivityPage from "@/pages/Activity";
import RequirePermission from "@/components/RequirePermission";

export const Route = createFileRoute("/_app/activity")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — النشاط" }] }),
  component: () => (
    <RequirePermission perm="manage_users">
      <ActivityPage />
    </RequirePermission>
  ),
});