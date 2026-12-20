import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/products_/new")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/catalog", search: { tab: "products" }, replace: true });
  },
  component: () => null,
});