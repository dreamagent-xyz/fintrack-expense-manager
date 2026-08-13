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

const LOAN_TYPES = ["Taken", "Given"];
const METHODS = ["Reducing", "Flat"];
const todayIso = () => new Date().toISOString().slice(0, 10);

const empty = () => ({
    loan_type: "Taken",
    party_name: "",
    principal: "",
    interest_rate_pct: "",
    tenure_months: "12",
    start_date: todayIso(),
    interest_method: "Reducing",
    notes: "",
});

export const LoanFormDialog = ({
    open,
    onOpenChange,
    companyId,
    onSaved,
}) => {
    const [form, setForm] = useState(empty());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (open) {
            setForm(empty());
            setError("");
        }
    }, [open]);

    const setField = (k) => (e) => {
        const v = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [k]: v }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.party_name.trim()) return setError("Party name required.");
        const p = parseFloat(form.principal);
        const r = parseFloat(form.interest_rate_pct);
        const n = parseInt(form.tenure_months, 10);
        if (isNaN(p) || p <= 0) return setError("Principal must be positive.");
        if (isNaN(r) || r < 0) return setError("Interest rate invalid.");
        if (isNaN(n) || n <= 0) return setError("Tenure invalid.");
        setSaving(true);
        setError("");
        try {
            await api.post(`/companies/${companyId}/loans`, {
                ...form,
                principal: p,
                interest_rate_pct: r,
                tenure_months: n,
            });
            toast.success("Loan created — schedule generated");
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
                className="bg-white sm:max-w-lg"
                data-testid="loan-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        Add loan
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Amortisation schedule is generated automatically.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Type *
                            </Label>
                            <Select
                                value={form.loan_type}
                                onValueChange={setField("loan_type")}
                            >
                                <SelectTrigger data-testid="loan-type-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {LOAN_TYPES.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {t === "Taken"
                                                ? "Taken (I borrowed)"
                                                : "Given (I lent)"}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Interest method *
                            </Label>
                            <Select
                                value={form.interest_method}
                                onValueChange={setField("interest_method")}
                            >
                                <SelectTrigger data-testid="loan-method-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {METHODS.map((m) => (
                                        <SelectItem key={m} value={m}>
                                            {m}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Party name *
                        </Label>
                        <Input
                            data-testid="loan-party-input"
                            value={form.party_name}
                            onChange={setField("party_name")}
                            placeholder={
                                form.loan_type === "Taken"
                                    ? "e.g. HDFC Bank"
                                    : "e.g. Sundar Enterprises"
                            }
                            required
                        />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Principal (₹) *
                            </Label>
                            <Input
                                data-testid="loan-principal-input"
                                type="number"
                                step="0.01"
                                min="1"
                                value={form.principal}
                                onChange={setField("principal")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Rate % p.a. *
                            </Label>
                            <Input
                                data-testid="loan-rate-input"
                                type="number"
                                step="0.01"
                                min="0"
                                max="100"
                                value={form.interest_rate_pct}
                                onChange={setField("interest_rate_pct")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Tenure (mo) *
                            </Label>
                            <Input
                                data-testid="loan-tenure-input"
                                type="number"
                                step="1"
                                min="1"
                                max="600"
                                value={form.tenure_months}
                                onChange={setField("tenure_months")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Start date *
                        </Label>
                        <Input
                            data-testid="loan-start-input"
                            type="date"
                            value={form.start_date}
                            onChange={setField("start_date")}
                            required
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="loan-notes-input"
                            rows={2}
                            value={form.notes}
                            onChange={setField("notes")}
                        />
                    </div>
                    {error && (
                        <div
                            data-testid="loan-form-error"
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
                            data-testid="loan-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="loan-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Create loan
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
