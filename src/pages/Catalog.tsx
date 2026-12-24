import PageReportButton from "@/components/PageReportButton";
import { Navigate, useSearchParams } from "@/lib/router";
import { Package, Plus, Tags } from "lucide-react";
import PageHeader from "@/components/ui/page-header";
import Segmented from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import RequirePermission from "@/components/RequirePermission";
import Products, { CatalogCategoryDialog, CatalogProductDialog } from "@/pages/Products";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/catalog";
import productsDict from "@/locales/products";

type CatalogTab = "products" | "categories";

/**
 * One navigation entry for the catalogue. Products and Categories keep their
 * own views; this shell just switches between them. Stock lives on its own
 * page (`/stock`) since it is an inventory tool, not a catalogue tab.
 *
 * Layout follows the History page: page header with the primary "new" action,
 * then the two-way switcher, then the list with its search and filters.
 */
export default function Catalog() {
  const { t } = useT(dict);
  const { t: tp } = useT(productsDict);
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");

  if (raw === "stock") return <Navigate to="/stock" replace />;

  const tab: CatalogTab = raw === "categories" ? "categories" : "products";
  const setTab = (value: CatalogTab) => setParams({ tab: value }, { replace: true });

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <PageReportButton kind="performance" kinds={["performance", "stockperf", "movements", "returns", "sales"]} />
            {tab === "categories" ? (
              <CatalogCategoryDialog>
                <Button variant="hero" size="lg">
                  <Plus className="w-4 h-4" /> {tp("newCategory")}
                </Button>
              </CatalogCategoryDialog>
            ) : (
              <CatalogProductDialog>
                <Button variant="hero" size="lg">
                  <Plus className="w-4 h-4" /> {tp("newProduct")}
                </Button>
              </CatalogProductDialog>
            )}
          </div>
        }
      />

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "products", label: t("products"), icon: Package },
          { value: "categories", label: t("categories"), icon: Tags },
        ]}
      />

      <RequirePermission perm="manage_products">
        <Products key={tab} initialTab={tab} embedded />
      </RequirePermission>
    </div>
  );
}
