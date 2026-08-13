import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    FileText,
    Plus,
    Pin,
    PinOff,
    Search,
    Pencil,
    Trash2,
    Sparkles,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatDate } from "../lib/format";
import { useCompanies } from "../context/CompanyContext";
import { NoteFormDialog } from "../components/NotesReminderDialogs";
import { EmptyState } from "../components/EmptyState";

const COLOR_BG = {
    emerald: "bg-emerald-50 border-emerald-200",
    amber: "bg-amber-50 border-amber-200",
    rose: "bg-rose-50 border-rose-200",
    indigo: "bg-indigo-50 border-indigo-200",
    slate: "bg-slate-50 border-slate-200",
};
const DOT = {
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    rose: "bg-rose-500",
    indigo: "bg-indigo-500",
    slate: "bg-slate-500",
};

export default function Notes() {
    const { activeCompany } = useCompanies();
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState("");
    const [colorFilter, setColorFilter] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);

    const fetchAll = useCallback(async () => {
        setLoading(true);
        try {
            const params = {};
            if (activeCompany) params.company_id = activeCompany.id;
            if (search.trim()) params.search = search.trim();
            if (colorFilter) params.color = colorFilter;
            const { data } = await api.get(`/notes`, { params });
            setRows(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [activeCompany, search, colorFilter]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const togglePin = async (n) => {
        try {
            await api.patch(`/notes/${n.id}/pin`);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const remove = async (n) => {
        if (!window.confirm(`Delete "${n.title}"?`)) return;
        try {
            await api.delete(`/notes/${n.id}`);
            toast.success("Note deleted");
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <div className="space-y-6" data-testid="notes-page">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                        <Sparkles className="h-3 w-3" />
                        {activeCompany ? activeCompany.name : "All companies"}
                    </div>
                    <h1 data-testid="notes-title" className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                        Notes
                    </h1>
                    <p className="mt-1 text-slate-500 font-body">
                        Pinned business notes, checklists and reminders — organised
                        by color.
                    </p>
                </div>
                <Button
                    onClick={() => { setEditing(null); setFormOpen(true); }}
                    data-testid="notes-add-button"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald"
                >
                    <Plus className="h-4 w-4 mr-1.5" />
                    New note
                </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-2xl px-3 py-2 shadow-card">
                <div className="relative flex-1 min-w-[220px]">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <Input
                        data-testid="notes-search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search notes…"
                        className="pl-8 h-9 bg-slate-50 border-slate-200"
                    />
                </div>
                <div className="flex items-center gap-1.5">
                    {["emerald", "amber", "rose", "indigo", "slate"].map((c) => (
                        <button
                            key={c}
                            type="button"
                            onClick={() => setColorFilter(colorFilter === c ? "" : c)}
                            className={`h-7 w-7 rounded-full transition-all ${colorFilter === c ? "ring-2 ring-offset-2 ring-emerald-500" : ""}`}
                            style={{
                                backgroundColor:
                                    { emerald: "#10B981", amber: "#F59E0B", rose: "#F43F5E", indigo: "#6366F1", slate: "#64748B" }[c],
                            }}
                            aria-label={c}
                            data-testid={`notes-color-filter-${c}`}
                        />
                    ))}
                    {colorFilter && (
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setColorFilter("")}
                            className="h-8 text-slate-500 text-xs"
                            data-testid="notes-color-clear"
                        >
                            Clear
                        </Button>
                    )}
                </div>
            </div>

            {loading && rows.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
            )}
            {!loading && rows.length === 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-card">
                    <EmptyState
                        icon={FileText}
                        title="No notes yet"
                        description="Jot down anything — checklists, meeting takeaways, follow-ups."
                        actionLabel="New note"
                        onAction={() => { setEditing(null); setFormOpen(true); }}
                        testid="notes-empty"
                    />
                </div>
            )}
            {rows.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="notes-grid">
                    {rows.map((n) => (
                        <div
                            key={n.id}
                            data-testid={`note-card-${n.id}`}
                            className={`border rounded-2xl p-4 shadow-card hover:shadow-lift transition-all relative group ${COLOR_BG[n.color_tag] || COLOR_BG.slate}`}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className={`h-2 w-2 rounded-full ${DOT[n.color_tag]}`} />
                                    <div className="font-heading text-base font-bold text-slate-900 truncate">
                                        {n.title}
                                    </div>
                                </div>
                                <div className="flex items-center gap-0.5">
                                    <button
                                        type="button"
                                        onClick={() => togglePin(n)}
                                        className={`p-1.5 rounded hover:bg-white/70 ${n.is_pinned ? "text-emerald-700" : "text-slate-400"}`}
                                        data-testid={`note-pin-${n.id}`}
                                        aria-label={n.is_pinned ? "Unpin" : "Pin"}
                                    >
                                        {n.is_pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setEditing(n); setFormOpen(true); }}
                                        className="p-1.5 rounded hover:bg-white/70 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                        data-testid={`note-edit-${n.id}`}
                                        aria-label="Edit"
                                    >
                                        <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => remove(n)}
                                        className="p-1.5 rounded hover:bg-white/70 text-rose-600 opacity-0 group-hover:opacity-100 transition-opacity"
                                        data-testid={`note-delete-${n.id}`}
                                        aria-label="Delete"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            </div>
                            {n.body && (
                                <div className="mt-2 text-sm text-slate-700 font-body whitespace-pre-wrap max-h-40 overflow-hidden">
                                    {n.body}
                                </div>
                            )}
                            <div className="mt-3 text-[10px] text-slate-500 font-body uppercase tracking-wider">
                                {n.company_id ? "Company note" : "General"} · Updated {formatDate(n.updated_at)}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <NoteFormDialog open={formOpen} onOpenChange={setFormOpen} editing={editing} onSaved={fetchAll} />
        </div>
    );
}
