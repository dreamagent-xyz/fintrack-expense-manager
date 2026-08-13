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
import { Loader2, Pin } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { useCompanies } from "../context/CompanyContext";

const COLORS = [
    { id: "emerald", hex: "#10B981" },
    { id: "amber", hex: "#F59E0B" },
    { id: "rose", hex: "#F43F5E" },
    { id: "indigo", hex: "#6366F1" },
    { id: "slate", hex: "#64748B" },
];

const empty = () => ({
    title: "",
    body: "",
    color_tag: "emerald",
    is_pinned: false,
    scope: "user", // 'user' | 'company'
});

export const NoteFormDialog = ({
    open,
    onOpenChange,
    editing,
    onSaved,
}) => {
    const { activeCompany } = useCompanies();
    const [form, setForm] = useState(empty());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) return;
        setError("");
        if (editing) {
            setForm({
                title: editing.title || "",
                body: editing.body || "",
                color_tag: editing.color_tag || "emerald",
                is_pinned: !!editing.is_pinned,
                scope: editing.company_id ? "company" : "user",
            });
        } else {
            setForm(empty());
        }
    }, [open, editing]);

    const submit = async (e) => {
        e.preventDefault();
        if (!form.title.trim()) return setError("Title required.");
        setSaving(true);
        setError("");
        const payload = {
            title: form.title.trim(),
            body: form.body,
            color_tag: form.color_tag,
            is_pinned: form.is_pinned,
            company_id:
                form.scope === "company" ? activeCompany?.id || null : null,
        };
        try {
            if (editing) {
                await api.put(`/notes/${editing.id}`, payload);
                toast.success("Note updated");
            } else {
                await api.post(`/notes`, payload);
                toast.success("Note added");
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
                data-testid="note-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit note" : "New note"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Notes can be general (across all companies) or scoped to
                        the active company.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Title *
                        </Label>
                        <Input
                            data-testid="note-title-input"
                            value={form.title}
                            onChange={(e) => setForm({ ...form, title: e.target.value })}
                            required
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Body
                        </Label>
                        <Textarea
                            data-testid="note-body-input"
                            rows={6}
                            value={form.body}
                            onChange={(e) => setForm({ ...form, body: e.target.value })}
                            className="font-body"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Scope
                            </Label>
                            <Select
                                value={form.scope}
                                onValueChange={(v) => setForm({ ...form, scope: v })}
                            >
                                <SelectTrigger data-testid="note-scope-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    <SelectItem value="user">All companies</SelectItem>
                                    <SelectItem
                                        value="company"
                                        disabled={!activeCompany}
                                    >
                                        This company
                                        {activeCompany ? ` (${activeCompany.name})` : " (pick one first)"}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Color
                            </Label>
                            <div className="flex gap-1.5 h-10 items-center">
                                {COLORS.map((c) => (
                                    <button
                                        key={c.id}
                                        type="button"
                                        aria-label={c.id}
                                        onClick={() => setForm({ ...form, color_tag: c.id })}
                                        data-testid={`note-color-${c.id}`}
                                        className={`h-7 w-7 rounded-full transition-all ${form.color_tag === c.id ? "ring-2 ring-offset-2 ring-emerald-500 scale-110" : ""}`}
                                        style={{ backgroundColor: c.hex }}
                                    />
                                ))}
                            </div>
                        </div>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-slate-700 font-body cursor-pointer">
                        <input
                            type="checkbox"
                            checked={form.is_pinned}
                            onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })}
                            data-testid="note-pin-checkbox"
                            className="h-4 w-4 rounded border-slate-300"
                        />
                        <Pin className="h-3.5 w-3.5" /> Pin to top
                    </label>
                    {error && (
                        <div
                            data-testid="note-form-error"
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
                            data-testid="note-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="note-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Add note"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

// ---- Reminder dialog ----
const REMINDER_TYPES = ["Payment", "EMI", "Salary", "Renewal", "GST", "Other"];
const todayIso = () => new Date().toISOString().slice(0, 10);

const emptyRem = () => ({
    title: "",
    due_date: todayIso(),
    due_time: "09:00",
    reminder_type: "Payment",
    scope: "user",
    notes: "",
});

export const ReminderFormDialog = ({
    open,
    onOpenChange,
    editing,
    onSaved,
}) => {
    const { activeCompany } = useCompanies();
    const [form, setForm] = useState(emptyRem());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) return;
        setError("");
        if (editing) {
            const [d, t] = (editing.due_at || todayIso() + "T09:00").split("T");
            setForm({
                title: editing.title || "",
                due_date: d || todayIso(),
                due_time: (t || "09:00").slice(0, 5),
                reminder_type: editing.reminder_type || "Payment",
                scope: editing.company_id ? "company" : "user",
                notes: editing.notes || "",
            });
        } else {
            setForm(emptyRem());
        }
    }, [open, editing]);

    const submit = async (e) => {
        e.preventDefault();
        if (!form.title.trim()) return setError("Title required.");
        setSaving(true);
        setError("");
        const payload = {
            title: form.title.trim(),
            due_at: `${form.due_date}T${form.due_time}`,
            reminder_type: form.reminder_type,
            company_id:
                form.scope === "company" ? activeCompany?.id || null : null,
            notes: form.notes || null,
        };
        try {
            if (editing) {
                await api.put(`/reminders/${editing.id}`, payload);
                toast.success("Reminder updated");
            } else {
                await api.post(`/reminders`, payload);
                toast.success("Reminder added");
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
                data-testid="reminder-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit reminder" : "New reminder"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Set a due date & time. You&apos;ll see it in the bell dropdown.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Title *
                        </Label>
                        <Input
                            data-testid="reminder-title-input"
                            value={form.title}
                            onChange={(e) => setForm({ ...form, title: e.target.value })}
                            required
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Due date *
                            </Label>
                            <Input
                                data-testid="reminder-date-input"
                                type="date"
                                value={form.due_date}
                                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Time *
                            </Label>
                            <Input
                                data-testid="reminder-time-input"
                                type="time"
                                value={form.due_time}
                                onChange={(e) => setForm({ ...form, due_time: e.target.value })}
                                required
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Type
                            </Label>
                            <Select
                                value={form.reminder_type}
                                onValueChange={(v) => setForm({ ...form, reminder_type: v })}
                            >
                                <SelectTrigger data-testid="reminder-type-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {REMINDER_TYPES.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {t}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Scope
                            </Label>
                            <Select
                                value={form.scope}
                                onValueChange={(v) => setForm({ ...form, scope: v })}
                            >
                                <SelectTrigger data-testid="reminder-scope-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    <SelectItem value="user">All companies</SelectItem>
                                    <SelectItem
                                        value="company"
                                        disabled={!activeCompany}
                                    >
                                        This company
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="reminder-notes-input"
                            rows={2}
                            value={form.notes}
                            onChange={(e) => setForm({ ...form, notes: e.target.value })}
                        />
                    </div>
                    {error && (
                        <div
                            data-testid="reminder-form-error"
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
                            data-testid="reminder-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="reminder-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Add reminder"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
