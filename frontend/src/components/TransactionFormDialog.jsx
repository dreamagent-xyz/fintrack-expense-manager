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
import { Loader2, Tag as TagIcon } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

const PAYMENT_METHODS = ["Cash", "UPI", "Bank Transfer", "Card", "Cheque"];
const UNCAT = "__uncat__";
const NO_PROJECT = "__none__";

const todayIso = () => new Date().toISOString().slice(0, 10);

const empty = () => ({
    title: "",
    amount: "",
    category_id: UNCAT,
    date: todayIso(),
    payment_method: "Cash",
    counterparty: "",
    project_id: NO_PROJECT,
    gst_amount: "",
    reference: "",
    notes: "",
});

export const TransactionFormDialog = ({
    open,
    onOpenChange,
    kind, // "expense" | "income"
    companyId,
    editing,
    onSaved,
    onManageCategories,
}) => {
    const [form, setForm] = useState(empty());
    const [categories, setCategories] = useState([]);
    const [projects, setProjects] = useState([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const isExpense = kind === "expense";
    const collection = isExpense ? "expenses" : "incomes";
    const cpLabel = isExpense ? "Vendor / Payee (optional)" : "Customer (optional)";
    const refLabel = isExpense ? "Bill number (optional)" : "Invoice number (optional)";

    useEffect(() => {
        if (!open) return;
        setError("");
        if (editing) {
            setForm({
                title: editing.title || "",
                amount: editing.amount != null ? String(editing.amount) : "",
                category_id: editing.category_id || UNCAT,
                date: editing.date || todayIso(),
                payment_method: editing.payment_method || "Cash",
                counterparty: editing.counterparty || "",
                project_id: editing.project_id || NO_PROJECT,
                gst_amount: editing.gst_amount != null ? String(editing.gst_amount) : "",
                reference: editing.reference || "",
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
                const [{ data: cats }, { data: projs }] = await Promise.all([
                    api.get(`/companies/${companyId}/categories?type=${kind}`),
                    api.get(`/companies/${companyId}/projects`),
                ]);
                setCategories(cats);
                setProjects(projs);
            } catch (err) {
                toast.error(formatApiError(err));
            }
        };
        load();
    }, [open, companyId, kind]);

    const setField = (key) => (e) => {
        const val = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [key]: val }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.title.trim()) return setError("Title is required.");
        const amt = parseFloat(form.amount);
        if (isNaN(amt) || amt <= 0) return setError("Amount must be positive.");
        setSaving(true);
        setError("");
        const payload = {
            title: form.title.trim(),
            amount: amt,
            category_id: form.category_id === UNCAT ? null : form.category_id,
            date: form.date,
            payment_method: form.payment_method,
            counterparty: form.counterparty.trim() || null,
            project_id: form.project_id === NO_PROJECT ? null : form.project_id,
            gst_amount:
                form.gst_amount === "" ? null : parseFloat(form.gst_amount),
            reference: form.reference.trim() || null,
            notes: form.notes.trim() || null,
        };
        try {
            if (editing) {
                await api.put(`/${collection}/${editing.id}`, payload);
                toast.success(`${isExpense ? "Expense" : "Income"} updated`);
            } else {
                await api.post(`/companies/${companyId}/${collection}`, payload);
                toast.success(`${isExpense ? "Expense" : "Income"} added`);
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
                data-testid={`${kind}-form-dialog`}
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? `Edit ${kind}` : `Add ${kind}`}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        {isExpense
                            ? "Log a business expense against the active company."
                            : "Record income or a sale for the active company."}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2 space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Title *
                            </Label>
                            <Input
                                data-testid={`${kind}-title-input`}
                                value={form.title}
                                onChange={setField("title")}
                                required
                                placeholder={isExpense ? "e.g. Electricity bill" : "e.g. Customer invoice #INV-2001"}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Amount (₹) *
                            </Label>
                            <Input
                                data-testid={`${kind}-amount-input`}
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={form.amount}
                                onChange={setField("amount")}
                                required
                                inputMode="decimal"
                                className="tabular-nums"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Date *
                            </Label>
                            <Input
                                data-testid={`${kind}-date-input`}
                                type="date"
                                value={form.date}
                                onChange={setField("date")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Payment method *
                            </Label>
                            <Select
                                value={form.payment_method}
                                onValueChange={setField("payment_method")}
                            >
                                <SelectTrigger data-testid={`${kind}-payment-method-select`}>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {PAYMENT_METHODS.map((m) => (
                                        <SelectItem key={m} value={m}>
                                            {m}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                    Category
                                </Label>
                                {onManageCategories && (
                                    <button
                                        type="button"
                                        onClick={onManageCategories}
                                        className="text-[10px] uppercase tracking-wider text-emerald-700 hover:text-emerald-800 font-medium inline-flex items-center gap-1"
                                        data-testid={`${kind}-manage-categories`}
                                    >
                                        <TagIcon className="h-3 w-3" /> Manage
                                    </button>
                                )}
                            </div>
                            <Select
                                value={form.category_id}
                                onValueChange={setField("category_id")}
                            >
                                <SelectTrigger data-testid={`${kind}-category-select`}>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white max-h-64">
                                    <SelectItem value={UNCAT}>
                                        Uncategorized
                                    </SelectItem>
                                    {categories.map((c) => (
                                        <SelectItem
                                            key={c.id}
                                            value={c.id}
                                            data-testid={`${kind}-category-option-${c.id}`}
                                        >
                                            {c.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Project
                            </Label>
                            <Select
                                value={form.project_id}
                                onValueChange={setField("project_id")}
                            >
                                <SelectTrigger data-testid={`${kind}-project-select`}>
                                    <SelectValue placeholder="No project" />
                                </SelectTrigger>
                                <SelectContent className="bg-white max-h-64">
                                    <SelectItem value={NO_PROJECT}>
                                        No project
                                    </SelectItem>
                                    {projects.map((p) => (
                                        <SelectItem
                                            key={p.id}
                                            value={p.id}
                                            data-testid={`${kind}-project-option-${p.id}`}
                                        >
                                            {p.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                {cpLabel}
                            </Label>
                            <Input
                                data-testid={`${kind}-counterparty-input`}
                                value={form.counterparty}
                                onChange={setField("counterparty")}
                                placeholder={isExpense ? "e.g. Sundar Electricals" : "e.g. Aarav Enterprises"}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                GST amount (₹, optional)
                            </Label>
                            <Input
                                data-testid={`${kind}-gst-input`}
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.gst_amount}
                                onChange={setField("gst_amount")}
                                inputMode="decimal"
                                className="tabular-nums"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            {refLabel}
                        </Label>
                        <Input
                            data-testid={`${kind}-reference-input`}
                            value={form.reference}
                            onChange={setField("reference")}
                            placeholder={isExpense ? "BILL-12345" : "INV-2001"}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid={`${kind}-notes-input`}
                            value={form.notes}
                            onChange={setField("notes")}
                            rows={2}
                            placeholder="Extra context…"
                        />
                    </div>

                    {error && (
                        <div
                            data-testid={`${kind}-form-error`}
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
                            data-testid={`${kind}-form-cancel`}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid={`${kind}-form-submit`}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : `Add ${kind}`}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
