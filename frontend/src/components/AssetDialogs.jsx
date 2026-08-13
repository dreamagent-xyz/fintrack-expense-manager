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

const TYPES = [
    "Property",
    "Vehicle",
    "Machinery",
    "Equipment",
    "Furniture",
    "Electronics",
    "Other",
];
const STATUSES = ["In Use", "Sold", "Disposed"];
const todayIso = () => new Date().toISOString().slice(0, 10);

const empty = () => ({
    name: "",
    asset_type: "Equipment",
    purchase_date: todayIso(),
    purchase_cost: "",
    current_value: "",
    depreciation_rate_pct: "",
    location: "",
    doc_number: "",
    status: "In Use",
    notes: "",
});

export const AssetFormDialog = ({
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
                asset_type: editing.asset_type || "Equipment",
                purchase_date: editing.purchase_date || todayIso(),
                purchase_cost: String(editing.purchase_cost ?? ""),
                current_value: String(editing.current_value ?? ""),
                depreciation_rate_pct:
                    editing.depreciation_rate_pct != null
                        ? String(editing.depreciation_rate_pct)
                        : "",
                location: editing.location || "",
                doc_number: editing.doc_number || "",
                status: editing.status || "In Use",
                notes: editing.notes || "",
            });
        } else {
            setForm(empty());
        }
    }, [open, editing]);

    const setField = (k) => (e) => {
        const v = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [k]: v }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.name.trim()) return setError("Name required.");
        const cost = parseFloat(form.purchase_cost);
        if (isNaN(cost) || cost < 0) return setError("Purchase cost invalid.");
        setSaving(true);
        setError("");
        const payload = {
            name: form.name.trim(),
            asset_type: form.asset_type,
            purchase_date: form.purchase_date,
            purchase_cost: cost,
            current_value:
                form.current_value === "" ? null : parseFloat(form.current_value),
            depreciation_rate_pct:
                form.depreciation_rate_pct === ""
                    ? null
                    : parseFloat(form.depreciation_rate_pct),
            location: form.location || null,
            doc_number: form.doc_number || null,
            status: form.status,
            notes: form.notes || null,
        };
        try {
            if (editing) {
                await api.put(`/assets/${editing.id}`, payload);
                toast.success("Asset updated");
            } else {
                await api.post(`/companies/${companyId}/assets`, payload);
                toast.success("Asset registered");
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
                data-testid="asset-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit asset" : "Register asset"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Fixed asset register for the active company.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Name *
                        </Label>
                        <Input
                            data-testid="asset-name-input"
                            value={form.name}
                            onChange={setField("name")}
                            required
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Type *
                            </Label>
                            <Select
                                value={form.asset_type}
                                onValueChange={setField("asset_type")}
                            >
                                <SelectTrigger data-testid="asset-type-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white max-h-64">
                                    {TYPES.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {t}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Status *
                            </Label>
                            <Select value={form.status} onValueChange={setField("status")}>
                                <SelectTrigger data-testid="asset-status-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {STATUSES.map((s) => (
                                        <SelectItem key={s} value={s}>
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
                                Purchase date *
                            </Label>
                            <Input
                                data-testid="asset-date-input"
                                type="date"
                                value={form.purchase_date}
                                onChange={setField("purchase_date")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Purchase cost (₹) *
                            </Label>
                            <Input
                                data-testid="asset-cost-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.purchase_cost}
                                onChange={setField("purchase_cost")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Current value (₹)
                            </Label>
                            <Input
                                data-testid="asset-cv-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.current_value}
                                onChange={setField("current_value")}
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Depreciation % / yr
                            </Label>
                            <Input
                                data-testid="asset-dep-input"
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                value={form.depreciation_rate_pct}
                                onChange={setField("depreciation_rate_pct")}
                                className="tabular-nums"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Location
                            </Label>
                            <Input
                                data-testid="asset-loc-input"
                                value={form.location}
                                onChange={setField("location")}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Doc / reg. #
                            </Label>
                            <Input
                                data-testid="asset-doc-input"
                                value={form.doc_number}
                                onChange={setField("doc_number")}
                            />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="asset-notes-input"
                            rows={2}
                            value={form.notes}
                            onChange={setField("notes")}
                        />
                    </div>
                    {error && (
                        <div
                            data-testid="asset-form-error"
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
                            data-testid="asset-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="asset-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Register asset"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

// -------- Sell asset dialog --------
export const SellAssetDialog = ({
    open,
    onOpenChange,
    asset,
    onSaved,
}) => {
    const [salePrice, setSalePrice] = useState("");
    const [saleDate, setSaleDate] = useState(todayIso());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (open && asset) {
            const suggested = asset.book_value ?? asset.current_value ?? asset.purchase_cost ?? "";
            setSalePrice(String(suggested));
            setSaleDate(todayIso());
            setError("");
        }
    }, [open, asset]);

    if (!asset) return null;

    const priceNum = parseFloat(salePrice) || 0;
    const bookBasis = asset.book_value ?? asset.current_value ?? asset.purchase_cost ?? 0;
    const gainLoss = priceNum - (bookBasis || 0);

    const submit = async (e) => {
        e.preventDefault();
        if (isNaN(priceNum) || priceNum < 0) return setError("Sale price invalid.");
        setSaving(true);
        try {
            await api.post(`/assets/${asset.id}/sell`, {
                sale_price: priceNum,
                sale_date: saleDate,
            });
            toast.success("Asset marked Sold");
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
                className="bg-white sm:max-w-md"
                data-testid="asset-sell-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        Mark asset as sold
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        {asset.name} · originally ₹
                        {Number(asset.purchase_cost || 0).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        })}
                        {" · book "}₹
                        {Number(bookBasis || 0).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        })}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Sale price (₹) *
                        </Label>
                        <Input
                            data-testid="asset-sell-price-input"
                            type="number"
                            step="0.01"
                            min="0"
                            value={salePrice}
                            onChange={(e) => setSalePrice(e.target.value)}
                            required
                            className="tabular-nums h-11"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Sale date *
                        </Label>
                        <Input
                            data-testid="asset-sell-date-input"
                            type="date"
                            value={saleDate}
                            onChange={(e) => setSaleDate(e.target.value)}
                            required
                            className="h-11"
                        />
                    </div>
                    <div
                        className={`rounded-lg border p-3 text-sm font-body ${gainLoss >= 0 ? "bg-emerald-50 border-emerald-100 text-emerald-900" : "bg-rose-50 border-rose-100 text-rose-900"}`}
                        data-testid="asset-sell-gain-preview"
                    >
                        {gainLoss >= 0 ? "Gain" : "Loss"} on sale:{" "}
                        <span className="font-heading font-bold tabular-nums">
                            ₹{Math.abs(gainLoss).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                    </div>
                    {error && (
                        <div className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body">
                            {error}
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="asset-sell-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="asset-sell-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Confirm sale
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
