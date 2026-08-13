import React, { useCallback, useEffect, useState } from "react";
import {
    Bell,
    Plus,
    CheckCircle2,
    Circle,
    Sparkles,
    AlertTriangle,
    Calendar,
    Pencil,
    Trash2,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { useCompanies } from "../context/CompanyContext";
import { ReminderFormDialog } from "../components/NotesReminderDialogs";
import { EmptyState } from "../components/EmptyState";
import { formatDate } from "../lib/format";

const TYPE_COLOR = {
    Payment: "bg-blue-50 text-blue-800 border-blue-100",
    EMI: "bg-purple-50 text-purple-800 border-purple-100",
    Salary: "bg-emerald-50 text-emerald-800 border-emerald-100",
    Renewal: "bg-amber-50 text-amber-800 border-amber-100",
    GST: "bg-rose-50 text-rose-800 border-rose-100",
    Other: "bg-slate-100 text-slate-700 border-slate-200",
};

const groupTitle = {
    overdue: { label: "Overdue", icon: AlertTriangle, color: "text-rose-700" },
    today: { label: "Today", icon: Bell, color: "text-amber-700" },
    upcoming: { label: "Upcoming", icon: Calendar, color: "text-slate-700" },
    done: { label: "Done", icon: CheckCircle2, color: "text-emerald-700" },
};

const formatTime = (iso) => {
    try {
        const d = new Date(iso);
        return d.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
        });
    } catch {
        return iso;
    }
};

export default function Reminders() {
    const { activeCompany } = useCompanies();
    const [buckets, setBuckets] = useState({
        overdue: [], today: [], upcoming: [], done: [],
    });
    const [loading, setLoading] = useState(false);
    const [showDone, setShowDone] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);

    const fetchAll = useCallback(async () => {
        setLoading(true);
        try {
            const params = { include_done: showDone };
            if (activeCompany) params.company_id = activeCompany.id;
            const { data } = await api.get(`/reminders`, { params });
            setBuckets(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [activeCompany, showDone]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const toggleDone = async (r) => {
        try {
            await api.patch(`/reminders/${r.id}/done`);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const remove = async (r) => {
        if (!window.confirm(`Delete "${r.title}"?`)) return;
        try {
            await api.delete(`/reminders/${r.id}`);
            toast.success("Reminder deleted");
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const total = (buckets.overdue?.length || 0) + (buckets.today?.length || 0) + (buckets.upcoming?.length || 0);

    return (
        <div className="space-y-6" data-testid="reminders-page">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                        <Sparkles className="h-3 w-3" />
                        {activeCompany ? activeCompany.name : "All companies"}
                    </div>
                    <h1 data-testid="reminders-title" className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                        Reminders
                    </h1>
                    <p className="mt-1 text-slate-500 font-body">
                        Due-date reminders for payments, EMIs, salaries and renewals.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button
                        variant="outline"
                        onClick={() => setShowDone((v) => !v)}
                        data-testid="reminders-toggle-done"
                        className="border-slate-300"
                    >
                        {showDone ? "Hide done" : "Show done"}
                    </Button>
                    <Button
                        onClick={() => { setEditing(null); setFormOpen(true); }}
                        data-testid="reminders-add-button"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald"
                    >
                        <Plus className="h-4 w-4 mr-1.5" />
                        Add reminder
                    </Button>
                </div>
            </div>

            {loading && total === 0 && (buckets.done?.length || 0) === 0 && (
                <div className="py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
            )}
            {!loading && total === 0 && (buckets.done?.length || 0) === 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-card">
                    <EmptyState
                        icon={Bell}
                        title="Nothing pending"
                        description="Add reminders for EMIs, GST filings, vendor payments and renewals."
                        actionLabel="Add reminder"
                        onAction={() => { setEditing(null); setFormOpen(true); }}
                        testid="reminders-empty"
                    />
                </div>
            )}

            {["overdue", "today", "upcoming", ...(showDone ? ["done"] : [])].map((key) => {
                const items = buckets[key] || [];
                if (items.length === 0) return null;
                const g = groupTitle[key];
                const Icon = g.icon;
                return (
                    <section
                        key={key}
                        className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                        data-testid={`reminders-group-${key}`}
                    >
                        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                            <Icon className={`h-4 w-4 ${g.color}`} />
                            <h2 className="font-heading text-sm font-bold text-slate-900 uppercase tracking-wider">
                                {g.label}
                            </h2>
                            <span className="ml-auto text-[11px] text-slate-500 font-body">
                                {items.length}
                            </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                            {items.map((r) => (
                                <div
                                    key={r.id}
                                    data-testid={`reminder-row-${r.id}`}
                                    className={`flex items-center gap-3 px-5 py-3 hover:bg-slate-50/70 transition-colors ${key === "done" ? "opacity-70" : ""}`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => toggleDone(r)}
                                        className="shrink-0"
                                        data-testid={`reminder-toggle-${r.id}`}
                                        aria-label="Toggle done"
                                    >
                                        {r.status === "Done" ? (
                                            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                                        ) : (
                                            <Circle className="h-5 w-5 text-slate-300 hover:text-emerald-500" />
                                        )}
                                    </button>
                                    <div className="flex-1 min-w-0">
                                        <div className={`font-heading text-sm font-semibold text-slate-900 ${r.status === "Done" ? "line-through" : ""} truncate`}>
                                            {r.title}
                                        </div>
                                        <div className="text-[11px] text-slate-500 font-body">
                                            {formatTime(r.due_at)}
                                            {r.company_name ? ` · ${r.company_name}` : ""}
                                        </div>
                                    </div>
                                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${TYPE_COLOR[r.reminder_type] || TYPE_COLOR.Other}`}>
                                        {r.reminder_type}
                                    </span>
                                    <div className="flex items-center gap-0.5">
                                        <button
                                            type="button"
                                            onClick={() => { setEditing(r); setFormOpen(true); }}
                                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
                                            data-testid={`reminder-edit-${r.id}`}
                                            aria-label="Edit"
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => remove(r)}
                                            className="p-1.5 rounded hover:bg-rose-50 text-rose-600"
                                            data-testid={`reminder-delete-${r.id}`}
                                            aria-label="Delete"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                );
            })}

            <ReminderFormDialog open={formOpen} onOpenChange={setFormOpen} editing={editing} onSaved={fetchAll} />
        </div>
    );
}
