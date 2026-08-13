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

const STATUSES = ["Active", "On Hold", "Completed"];
const todayIso = () => new Date().toISOString().slice(0, 10);

const empty = () => ({
    name: "",
    description: "",
    status: "Active",
    start_date: todayIso(),
    end_date: "",
    budget_amount: "",
});

export const ProjectFormDialog = ({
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
                description: editing.description || "",
                status: editing.status || "Active",
                start_date: editing.start_date || todayIso(),
                end_date: editing.end_date || "",
                budget_amount:
                    editing.budget_amount != null ? String(editing.budget_amount) : "",
            });
        } else {
            setForm(empty());
        }
    }, [open, editing]);

    const setField = (key) => (e) => {
        const val = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [key]: val }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.name.trim()) return setError("Project name required.");
        setSaving(true);
        setError("");
        const payload = {
            name: form.name.trim(),
            description: form.description.trim() || null,
            status: form.status,
            start_date: form.start_date,
            end_date: form.end_date || null,
            budget_amount:
                form.budget_amount === "" ? null : parseFloat(form.budget_amount),
        };
        try {
            if (editing) {
                await api.put(`/projects/${editing.id}`, payload);
                toast.success("Project updated");
            } else {
                await api.post(`/companies/${companyId}/projects`, payload);
                toast.success("Project created");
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
                className="bg-white sm:max-w-lg"
                data-testid="project-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit project" : "New project"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Group expenses, income and purchases under this project to
                        measure profitability.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Name *
                        </Label>
                        <Input
                            data-testid="project-name-input"
                            value={form.name}
                            onChange={setField("name")}
                            required
                            placeholder="e.g. Q1 Store Renovation"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Description
                        </Label>
                        <Textarea
                            data-testid="project-description-input"
                            value={form.description}
                            onChange={setField("description")}
                            rows={2}
                            placeholder="Short summary…"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Status *
                            </Label>
                            <Select value={form.status} onValueChange={setField("status")}>
                                <SelectTrigger data-testid="project-status-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {STATUSES.map((s) => (
                                        <SelectItem key={s} value={s} data-testid={`project-status-option-${s}`}>
                                            {s}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Budget (₹, optional)
                            </Label>
                            <Input
                                data-testid="project-budget-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.budget_amount}
                                onChange={setField("budget_amount")}
                                className="tabular-nums"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Start date *
                            </Label>
                            <Input
                                data-testid="project-start-input"
                                type="date"
                                value={form.start_date}
                                onChange={setField("start_date")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                End date
                            </Label>
                            <Input
                                data-testid="project-end-input"
                                type="date"
                                value={form.end_date}
                                onChange={setField("end_date")}
                            />
                        </div>
                    </div>

                    {error && (
                        <div
                            data-testid="project-form-error"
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
                            data-testid="project-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="project-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Create project"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
