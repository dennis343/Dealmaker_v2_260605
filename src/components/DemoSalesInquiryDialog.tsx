// DemoSalesInquiryDialog — kleines Formular, mit dem Demo-User signalisieren
// können, dass sie das Produkt selbst einsetzen möchten. Geht als Vertriebs-
// anfrage in `demo_sales_inquiries` und wird vom Eskalator-Team bearbeitet.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sparkles, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth";
import { submitDemoSalesInquiry } from "@/lib/demo-inquiry.functions";

export function DemoSalesInquiryDialog({ trigger }: { trigger?: React.ReactNode }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [contactName, setContactName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  const submit = useServerFn(submitDemoSalesInquiry);
  const m = useMutation({
    mutationFn: () => submit({ data: { contactName, company, email, phone, message } }),
    onSuccess: () => {
      toast.success("Anfrage gesendet — wir melden uns innerhalb von 24h.");
      setOpen(false);
      setContactName(""); setCompany(""); setPhone(""); setMessage("");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Anfrage konnte nicht gesendet werden."),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Ich will auch sowas
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif">Beratungsanfrage senden</DialogTitle>
          <DialogDescription>
            Erzähl uns kurz, wer Du bist — wir melden uns innerhalb von 24 Stunden mit einem konkreten Angebot.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => { e.preventDefault(); m.mutate(); }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="dsi-name">Name *</Label>
            <Input id="dsi-name" required value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dsi-company">Unternehmen / Kanzlei</Label>
            <Input id="dsi-company" value={company} onChange={(e) => setCompany(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="dsi-email">E-Mail *</Label>
              <Input id="dsi-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dsi-phone">Telefon</Label>
              <Input id="dsi-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dsi-msg">Was wäre für Dich am wichtigsten?</Label>
            <Textarea id="dsi-msg" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Abbrechen</Button>
            <Button type="submit" disabled={m.isPending} className="gap-1.5">
              <Send className="h-3.5 w-3.5" /> {m.isPending ? "Sende …" : "Anfrage senden"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
