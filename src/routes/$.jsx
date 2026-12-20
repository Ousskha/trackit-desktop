import { createFileRoute } from "@tanstack/react-router";
import NotFound from "@/pages/NotFound";

export const Route = createFileRoute("/$")({
  ssr: false,
  head: () => ({ meta: [{ title: "Trackit — الصفحة غير موجودة" }] }),
  component: NotFound,
});