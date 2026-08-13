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
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "./ui/select";
import { Loader2 } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR } from "../lib/format";

const PAYMENT_STATUSES = ["Paid", "Partial", "Unpaid"];
const NO_VENDOR = "__none__";
const NO_PROJECT = "__none__";

const todayIso = () => new Date().toISOString().slice(0, 10);

const empty = () => ({
    item: "",
    vendor_id: NO_VENDOR,
    vendor_name: "",
    quantity: "1",
    unit_price: "",
    total: "",
    date: todayIso(),
    payment_status: "Unpaid",
    amount_paid: "0",
    project_id: NO_PROJECT,
    notes: "",
});

export const PurchaseFormDialog = ({
    open,
    onOpenChange,
    companyId,
    editing,
    onSaved,
}) => {
    const [form, setForm] = useState(empty());
    const [vendors, setVendors] = useState([]);
    const [projects, setProjects] = useState([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [totalOverridden, setTotalOverridden] = useState(false);

    useEffect(() => {
        if (!open) return;
        setError("");
        setTotalOverridden(false);
        if (editing) {
            setForm({
                item: editing.item || "",
                vendor_id: editing.vendor_id || NO_VENDOR,
                vendor_name: editing.vendor_id ? "" : (editing.vendor_name || ""),
                quantity: String(editing.quantity ?? "1"),
                unit_price: String(editing.unit_price ?? ""),
                total: String(editing.total ?? ""),
                date: editing.date || todayIso(),
                payment_status: editing.payment_status || "Unpaid",
                amount_paid: String(editing.amount_paid ?? "0"),
                project_id: editing.project_id || NO_PROJECT,
                notes: editing.notes || "",
            });
        } else {
            setForm(empty());
        }
    }, [open, editing]);

    useEffect(() => {
        if (!open || !companyId) return;
        const load = async () => {
            try {
                const [{ data: vs }, { data: ps }] = await Promise.all([
                    api.get(`/companies/${companyId}/vendors`),
                    api.get(`/companies/${companyId}/projects`),
                ]);
                setVendors(vs);
                setProjects(ps);
            } catch (err) {
                toast.error(formatApiError(err));
            }
        };
        load();
    }, [open, companyId]);

    const derivedTotal = () => {
        const q = parseFloat(form.quantity) || 0;
        const p = parseFloat(form.unit_price) || 0;
        return q * p;
    };

    const setField = (key) => (e) => {
        const val = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [key]: val }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.item.trim()) return setError("Item / description is required.");
        if (form.vendor_id === NO_VENDOR && !form.vendor_name.trim()) {
            return setError("Vendor is required (pick one or type a name).");
        }
        const qty = parseFloat(form.quantity);
        if (isNaN(qty) || qty <= 0) return setError("Quantity must be positive.");
        const price = parseFloat(form.unit_price);
        if (isNaN(price) || price < 0) return setError("Unit price must be zero or more.");
        const total = totalOverridden
            ? parseFloat(form.total)
            : qty * price;
        if (isNaN(total) || total < 0) return setError("Total must be zero or more.");
        const paid = parseFloat(form.amount_paid || "0");
        if (isNaN(paid) || paid < 0) return setError("Amount paid must be zero or more.");
        if (paid > total + 0.005) return setError("Amount paid cannot exceed total.");
        setSaving(true);
        setError("");
        const payload = {
            item: form.item.trim(),
            vendor_id: form.vendor_id === NO_VENDOR ? null : form.vendor_id,
            vendor_name: form.vendor_id === NO_VENDOR ? form.vendor_name.trim() : null,
            quantity: qty,
            unit_price: price,
            total,
            date: form.date,
            payment_status: form.payment_status,
            amount_paid: paid,
            project_id: form.project_id === NO_PROJECT ? null : form.project_id,
            notes: form.notes.trim() || null,
        };
        try {
            if (editing) {
                await api.put(`/purchases/${editing.id}`, payload);
                toast.success("Purchase updated");
            } else {
                await api.post(`/companies/${companyId}/purchases`, payload);
                toast.success("Purchase added");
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
                data-testid="purchase-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit purchase" : "Add purchase"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Record a purchase and its payment status.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Item / description *
                        </Label>
                        <Input
                            data-testid="purchase-item-input"
                            value={form.item}
                            onChange={setField("item")}
                            placeholder="e.g. Cement bags (50kg)"
                            required
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Vendor *
                        </Label>
                        <Select
                            value={form.vendor_id}
                            onValueChange={(v) => setForm((f) => ({ ...f, vendor_id: v }))}
                        >
                            <SelectTrigger data-testid="purchase-vendor-select">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-white max-h-64">
                                <SelectItem value={NO_VENDOR}>
                                    — Type vendor name below
                                </SelectItem>
                                {vendors.map((v) => (
                                    <SelectItem
                                        key={v.id}
                                        value={v.id}
                                        data-testid={`purchase-vendor-option-${v.id}`}
                                    >
                                        {v.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {form.vendor_id === NO_VENDOR && (
                            <Input
                                data-testid="purchase-vendor-name-input"
                                value={form.vendor_name}
                                onChange={setField("vendor_name")}
                                placeholder="Vendor name (free text)"
                                className="mt-2"
                            />
                        )}
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Qty *
                            </Label>
                            <Input
                                data-testid="purchase-qty-input"
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={form.quantity}
                                onChange={setField("quantity")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Unit ₹ *
                            </Label>
                            <Input
                                data-testid="purchase-unit-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.unit_price}
                                onChange={setField("unit_price")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Total ₹
                            </Label>
                            <Input
                                data-testid="purchase-total-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={
                                    totalOverridden
                                        ? form.total
                                        : String(derivedTotal().toFixed(2))
                                }
                                onChange={(e) => {
                                    setTotalOverridden(true);
                                    setForm((f) => ({ ...f, total: e.target.value }));
                                }}
                                className="tabular-nums"
                            />
                            {!totalOverridden && (
                                <div className="text-[10px] text-slate-400 font-body">
                                    Auto {formatINR(derivedTotal())}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Date *
                            </Label>
                            <Input
                                data-testid="purchase-date-input"
                                type="date"
                                value={form.date}
                                onChange={setField("date")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Payment status *
                            </Label>
                            <Select
                                value={form.payment_status}
                                onValueChange={(v) =>
                                    setForm((f) => ({ ...f, payment_status: v }))
                                }
                            >
                                <SelectTrigger data-testid="purchase-status-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {PAYMENT_STATUSES.map((s) => (
                                        <SelectItem key={s} value={s} data-testid={`purchase-status-option-${s}`}>
                                            {s}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Amount paid (₹)
                            </Label>
                            <Input
                                data-testid="purchase-paid-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.amount_paid}
                                onChange={setField("amount_paid")}
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Project
                            </Label>
                            <Select
                                value={form.project_id}
                                onValueChange={(v) =>
                                    setForm((f) => ({ ...f, project_id: v }))
                                }
                            >
                                <SelectTrigger data-testid="purchase-project-select">
                                    <SelectValue placeholder="No project" />
                                </SelectTrigger>
                                <SelectContent className="bg-white max-h-64">
                                    <SelectItem value={NO_PROJECT}>No project</SelectItem>
                                    {projects.map((p) => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="purchase-notes-input"
                            value={form.notes}
                            onChange={setField("notes")}
                            rows={2}
                        />
                    </div>

                    {error && (
                        <div
                            data-testid="purchase-form-error"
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
                            data-testid="purchase-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="purchase-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Add purchase"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
