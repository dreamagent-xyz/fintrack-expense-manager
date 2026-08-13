import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
    Briefcase,
    Plus,
    Pencil,
    Trash2,
    MoreHorizontal,
    Sparkles,
    Calendar,
    ArrowRight,
} from "lucide-react";
import { Button } from "../components/ui/button";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from "../components/ui/dropdown-menu";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR, formatDate } from "../lib/format";
import { NoCompanyGuard } from "../components/NoCompanyGuard";
import { useCompanies } from "../context/CompanyContext";
import { ProjectFormDialog } from "../components/ProjectFormDialog";
import { EmptyState } from "../components/EmptyState";

const statusStyle = {
    Active: "bg-emerald-50 text-emerald-800 border-emerald-100",
    "On Hold": "bg-amber-50 text-amber-800 border-amber-100",
    Completed: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function Projects() {
    const { activeCompany } = useCompanies();
    const navigate = useNavigate();
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);

    const companyId = activeCompany?.id;

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const { data } = await api.get(`/companies/${companyId}/projects`);
            setRows(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const doDelete = async () => {
        if (!confirmDelete) return;
        try {
            await api.delete(`/projects/${confirmDelete.id}`);
            toast.success("Project deleted");
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <NoCompanyGuard testid="no-company-projects">
            <div className="space-y-6" data-testid="projects-page">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                            <Sparkles className="h-3 w-3" />
                            {activeCompany?.name}
                        </div>
                        <h1
                            data-testid="projects-title"
                            className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                        >
                            Projects
                        </h1>
                        <p className="mt-1 text-slate-500 font-body">
                            Group transactions and measure per-project profitability.
                        </p>
                    </div>
                    <Button
                        onClick={() => {
                            setEditing(null);
                            setFormOpen(true);
                        }}
                        data-testid="project-add-button"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald"
                    >
                        <Plus className="h-4 w-4 mr-1.5" />
                        New project
                    </Button>
                </div>

                {loading && rows.length === 0 && (
                    <div className="py-10 text-center text-sm text-slate-500 font-body">
                        Loading…
                    </div>
                )}
                {!loading && rows.length === 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card">
                        <EmptyState
                            icon={Briefcase}
                            title="No projects yet"
                            description="Create a project to group expenses, income and purchases for cleaner P&L per initiative."
                            actionLabel="Create project"
                            onAction={() => {
                                setEditing(null);
                                setFormOpen(true);
                            }}
                            testid="projects-empty"
                        />
                    </div>
                )}
                {rows.length > 0 && (
                    <div
                        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5"
                        data-testid="projects-grid"
                    >
                        {rows.map((p) => (
                            <div
                                key={p.id}
                                data-testid={`project-card-${p.id}`}
                                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card hover:shadow-lift hover:-translate-y-0.5 transition-all duration-200 cursor-pointer group"
                                onClick={() => navigate(`/projects/${p.id}`)}
                                role="link"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                            <Briefcase className="h-3 w-3" />
                                            Project
                                        </div>
                                        <div className="mt-1 font-heading text-lg font-bold text-slate-900 truncate">
                                            {p.name}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span
                                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${statusStyle[p.status] || "bg-slate-100 text-slate-700 border-slate-200"}`}
                                            data-testid={`project-status-${p.id}`}
                                        >
                                            {p.status}
                                        </span>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button
                                                    type="button"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                    data-testid={`project-actions-${p.id}`}
                                                    aria-label="Project actions"
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent
                                                align="end"
                                                className="bg-white"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <DropdownMenuItem
                                                    onSelect={() => {
                                                        setEditing(p);
                                                        setFormOpen(true);
                                                    }}
                                                    data-testid={`project-edit-${p.id}`}
                                                >
                                                    <Pencil className="h-4 w-4 mr-2" /> Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    className="text-rose-600 focus:text-rose-700"
                                                    onSelect={() => setConfirmDelete(p)}
                                                    data-testid={`project-delete-${p.id}`}
                                                >
                                                    <Trash2 className="h-4 w-4 mr-2" /> Delete
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                </div>

                                {p.description && (
                                    <p className="mt-3 text-sm text-slate-600 font-body line-clamp-2">
                                        {p.description}
                                    </p>
                                )}

                                <div className="mt-4 grid grid-cols-2 gap-3 text-xs font-body">
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                                            Timeline
                                        </div>
                                        <div className="mt-0.5 text-slate-800 flex items-center gap-1">
                                            <Calendar className="h-3 w-3 text-slate-400" />
                                            {formatDate(p.start_date)}
                                            {p.end_date && (
                                                <>
                                                    <span className="text-slate-400">→</span>
                                                    {formatDate(p.end_date)}
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                                            Budget
                                        </div>
                                        <div className="mt-0.5 font-heading font-bold text-slate-900 tabular-nums">
                                            {p.budget_amount != null
                                                ? formatINR(p.budget_amount)
                                                : "—"}
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-5 inline-flex items-center gap-1 text-emerald-700 text-sm font-medium group-hover:translate-x-0.5 transition-transform">
                                    View details
                                    <ArrowRight className="h-3.5 w-3.5" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                <ProjectFormDialog
                    open={formOpen}
                    onOpenChange={setFormOpen}
                    companyId={companyId}
                    editing={editing}
                    onSaved={fetchAll}
                />

                <AlertDialog
                    open={!!confirmDelete}
                    onOpenChange={(v) => !v && setConfirmDelete(null)}
                >
                    <AlertDialogContent
                        className="bg-white"
                        data-testid="project-delete-dialog"
                    >
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete this project?</AlertDialogTitle>
                            <AlertDialogDescription>
                                Linked transactions will remain but will no longer be
                                tied to &quot;{confirmDelete?.name}&quot;.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel data-testid="project-delete-cancel">
                                Cancel
                            </AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => {
                                    e.preventDefault();
                                    doDelete();
                                }}
                                data-testid="project-delete-confirm"
                                className="bg-rose-600 hover:bg-rose-700 text-white"
                            >
                                Delete
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </div>
        </NoCompanyGuard>
    );
}
