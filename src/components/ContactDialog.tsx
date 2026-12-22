import { useEffect, useState } from "react";
import { db, type Customer, type Supplier } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/contacts";
import { fileToBase64 } from "@/lib/image";
import { logActivity } from "@/lib/activity";

export type ContactKind = "customer" | "supplier";

/**
 * The one customer / supplier form, used by the Contacts page and by the
 * Sales / Purchases side panels. It writes to the real table and hands the
 * saved record back so the caller can select it without losing the cart.
 */
export default function ContactDialog({
  open,
  onOpenChange,
  type,
  contact,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: ContactKind;
  contact?: Customer | Supplier | null;
  onSaved?: (saved: Customer | Supplier) => void;
}) {
  const { t } = useT(dict);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [image, setImage] = useState("");
  const [defaultPriceType, setDefaultPriceType] = useState<Customer["defaultPriceType"]>("normal");

  useEffect(() => {
    if (!open) return;
    setName(contact?.name || "");
    setPhone(contact?.phone || "");
    setNote(contact?.note || "");
    setImage(contact?.image || "");
    setDefaultPriceType((contact as Customer | undefined)?.defaultPriceType || "normal");
  }, [open, contact]);

  const onImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImage(await fileToBase64(f, 400, 1));
  };

  const submit = async () => {
    if (!name.trim()) {
      toast.error(t("enterName"));
      return;
    }
    const data = {
      name: name.trim(),
      phone: phone.trim() || undefined,
      note: note.trim() || undefined,
      image: image || undefined,
      createdAt: contact?.createdAt || Date.now(),
    };
    let saved: Customer | Supplier | undefined;
    if (type === "customer") {
      const customerData = { ...data, defaultPriceType };
      if (contact?.id) {
        await db.customers.update(contact.id, customerData);
        saved = await db.customers.get(contact.id);
      } else {
        saved = await db.customers.get(await db.customers.add(customerData));
      }
    } else if (contact?.id) {
      await db.suppliers.update(contact.id, data);
      saved = await db.suppliers.get(contact.id);
    } else {
      saved = await db.suppliers.get(await db.suppliers.add(data));
    }
    await logActivity(contact ? "contact_edit" : "contact_add", `${type}: ${data.name}`, saved?.id ? { type: type === "supplier" ? "supplier" : "customer", id: saved.id } : undefined);
    toast.success(t("saved"));
    onOpenChange(false);
    if (saved) onSaved?.(saved);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>
            {contact ? t("editData") : type === "customer" ? t("newCustomer") : t("newSupplier")}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto">
          <div className="flex items-center gap-3">
            <label className="cursor-pointer shrink-0">
              {image ? (
                <img src={image} className="w-20 h-20 rounded-full object-cover bg-secondary/50" alt="preview" />
              ) : (
                <div className="w-20 h-20 rounded-full border-2 border-dashed border-border flex items-center justify-center hover:border-primary transition">
                  <ImagePlus className="w-6 h-6 text-muted-foreground" />
                </div>
              )}
              <input type="file" accept="image/*" className="hidden" onChange={onImage} />
            </label>
            <div className="flex-1 min-w-0">
              <Label>{t("name")}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
          </div>
          <div>
            <Label>{t("phone")}</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" />
          </div>
          {type === "customer" && (
            <div>
              <Label>{t("defaultPriceType")}</Label>
              <Select
                value={defaultPriceType}
                onValueChange={(value: Customer["defaultPriceType"]) => setDefaultPriceType(value)}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">{t("priceNormal")}</SelectItem>
                  <SelectItem value="wholesale">{t("priceWholesale")}</SelectItem>
                  <SelectItem value="special">{t("priceSpecial")}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">{t("priceTypeHint")}</p>
            </div>
          )}
          <div>
            <Label>{t("note")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="hero" className="w-full" onClick={submit}>{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
