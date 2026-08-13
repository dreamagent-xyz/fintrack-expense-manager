import React, { useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "./ui/select";
import { INDUSTRIES, LOGO_COLORS } from "../lib/constants";
import { Loader2, Check } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { useCompanies } from "../context/CompanyContext";

const emptyForm = {
    name: "",
    industry: "Retail",
    gstin: "",
    address: "",
    logo_color: "emerald",
};

export const CompanyFormDialog = ({ open, onOpenChange, editing }) => {
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const { refresh, setActiveCompanyId } = useCompanies();

    useEffect(() => {
        if (open) {
            if (editing) {
                setForm({
                    name: editing.name || "",
                    industry: editing.industry || "Retail",
                    gstin: editing.gstin || "",
                    address: editing.address || "",
                    logo_color: editing.logo_color || "emerald",
                });
            } else {
                setForm(emptyForm);
            }
            setError("");
        }
    }, [open, editing]);

    const setField = (key) => (e) => {
        const val = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [key]: val }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.name.trim()) {
            setError("Company name is required.");
            return;
        }
        setSaving(true);
        setError("");
        try {
            if (editing) {
                await api.put(`/companies/${editing.id}`, form);
                toast.success("Company updated");
                await refresh();
            } else {
                const { data } = await api.post("/companies", form);
                toast.success("Company created");
                await refresh();
                setActiveCompanyId(data.id);
            }
            onOpenChange(false);
        } catch (err) {
            setError(formatApiError(err, "Failed to save company."));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid="company-form-dialog"
                className="bg-white sm:max-w-lg"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit company" : "Register new company"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        {editing
                            ? "Update the details of this company."
                            : "Add a company to track its finances under your account."}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4 py-2">
                    <div className="space-y-1.5">
                        <Label
                            htmlFor="company-name"
                            className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                        >
                            Company name *
                        </Label>
                        <Input
                            id="company-name"
                            data-testid="company-name-input"
                            value={form.name}
                            onChange={setField("name")}
                            placeholder="e.g. Sharma Electronics"
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Industry *
                            </Label>
                            <Select
                                value={form.industry}
                                onValueChange={(v) => setField("industry")(v)}
                            >
                                <SelectTrigger data-testid="company-industry-select">
                                    <SelectValue placeholder="Select industry" />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {INDUSTRIES.map((ind) => (
                                        <SelectItem
                                            key={ind}
                                            value={ind}
                                            data-testid={`industry-option-${ind}`}
                                        >
                                            {ind}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="company-gstin"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                GSTIN (optional)
                            </Label>
                            <Input
                                id="company-gstin"
                                data-testid="company-gstin-input"
                                value={form.gstin}
                                onChange={setField("gstin")}
                                placeholder="27AABCU9603R1ZM"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label
                            htmlFor="company-address"
                            className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                        >
                            Address (optional)
                        </Label>
                        <Textarea
                            id="company-address"
                            data-testid="company-address-input"
                            value={form.address}
                            onChange={setField("address")}
                            placeholder="Street, City, State, PIN"
                            rows={2}
                        />
                    </div>

                    <div className="space-y-2">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Accent color
                        </Label>
                        <div className="flex flex-wrap gap-2">
                            {LOGO_COLORS.map((c) => {
                                const active = form.logo_color === c.id;
                                return (
                                    <button
                                        type="button"
                                        key={c.id}
                                        onClick={() => setField("logo_color")(c.id)}
                                        data-testid={`color-swatch-${c.id}`}
                                        aria-label={c.name}
                                        className={`relative h-9 w-9 rounded-full flex items-center justify-center transition-all ${
                                            active
                                                ? "ring-2 ring-offset-2 ring-emerald-500 scale-105"
                                                : "hover:scale-105"
                                        }`}
                                        style={{ backgroundColor: c.hex }}
                                    >
                                        {active && (
                                            <Check className="h-4 w-4 text-white" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {error && (
                        <div
                            data-testid="company-form-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}

                    <DialogFooter className="pt-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="company-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="company-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            )}
                            {editing ? "Save changes" : "Create company"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
