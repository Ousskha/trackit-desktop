import { createFileRoute } from "@tanstack/react-router";
import Dashboard from "@/pages/Dashboard";

export const Route = createFileRoute("/_app/")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — لوحة التحكم" }] }),
  component: Dashboard,
});