import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/categories")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/catalog", search: { tab: "categories" }, replace: true });
  },
  component: () => null,
});