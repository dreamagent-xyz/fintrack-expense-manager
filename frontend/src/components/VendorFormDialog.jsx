import React, { useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Loader2 } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

const empty = () => ({
    name: "",
    phone: "",
    email: "",
    gstin: "",
    address: "",
    notes: "",
});

export const VendorFormDialog = ({
    open,
    onOpenChange,
    companyId,
    editing,
    onSaved,
}) => {
    const [form, setForm] = useState(empty());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) return;
        setError("");
        if (editing) {
            setForm({
                name: editing.name || "",
                phone: editing.phone || "",
                email: editing.email || "",
                gstin: editing.gstin || "",
                address: editing.address || "",
                notes: editing.notes || "",
            });
        } else {
            setForm(empty());
        }
    }, [open, editing]);

    const setField = (key) => (e) =>
        setForm((f) => ({ ...f, [key]: e.target.value }));

    const submit = async (e) => {
        e.preventDefault();
        if (!form.name.trim()) return setError("Vendor name is required.");
        setSaving(true);
        setError("");
        try {
            if (editing) {
                await api.put(`/vendors/${editing.id}`, form);
                toast.success("Vendor updated");
            } else {
                await api.post(`/companies/${companyId}/vendors`, form);
                toast.success("Vendor added");
            }
            onSaved && onSaved();
            onOpenChange(false);
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="bg-white sm:max-w-lg max-h-[92vh] overflow-y-auto scrollbar-thin"
                data-testid="vendor-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit vendor" : "Add vendor"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Vendors can be linked to purchases for outstanding-payment
                        tracking.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Name *
                        </Label>
                        <Input
                            data-testid="vendor-name-input"
                            value={form.name}
                            onChange={setField("name")}
                            required
                            placeholder="e.g. Bajaj Steel Traders"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Phone
                            </Label>
                            <Input
                                data-testid="vendor-phone-input"
                                value={form.phone}
                                onChange={setField("phone")}
                                placeholder="+91 98765 43210"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Email
                            </Label>
                            <Input
                                data-testid="vendor-email-input"
                                type="email"
                                value={form.email}
                                onChange={setField("email")}
                                placeholder="vendor@example.com"
                            />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            GSTIN
                        </Label>
                        <Input
                            data-testid="vendor-gstin-input"
                            value={form.gstin}
                            onChange={setField("gstin")}
                            placeholder="27ABCDE1234F1Z5"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Address
                        </Label>
                        <Textarea
                            data-testid="vendor-address-input"
                            value={form.address}
                            onChange={setField("address")}
                            rows={2}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="vendor-notes-input"
                            value={form.notes}
                            onChange={setField("notes")}
                            rows={2}
                        />
                    </div>
                    {error && (
                        <div
                            data-testid="vendor-form-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="vendor-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="vendor-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Add vendor"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
