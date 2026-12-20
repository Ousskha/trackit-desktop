import { createFileRoute } from "@tanstack/react-router";
import Catalog from "@/pages/Catalog";

export const Route = createFileRoute("/_app/catalog")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — الكتالوج" }] }),
  component: Catalog,
});