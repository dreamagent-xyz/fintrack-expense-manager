import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Landmark,
    Plus,
    ArrowRight,
    ArrowUpRight,
    ArrowDownLeft,
    Sparkles,
    Trash2,
    MoreHorizontal,
    Calendar,
} from "lucide-react";
import { Button } from "../components/ui/button";
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "../components/ui/select";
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
import { LoanFormDialog } from "../components/LoanFormDialog";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";
import { EmptyState } from "../components/EmptyState";

const ALL = "__all__";

export default function Loans() {
    const { activeCompany } = useCompanies();
    const navigate = useNavigate();
    const [rows, setRows] = useState([]);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(false);
    const [typeFilter, setTypeFilter] = useState(ALL);
    const [statusFilter, setStatusFilter] = useState(ALL);
    const [formOpen, setFormOpen] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(null);

    const companyId = activeCompany?.id;

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const params = {};
            if (typeFilter !== ALL) params.loan_type = typeFilter;
            if (statusFilter !== ALL) params.status = statusFilter;
            const [{ data }, { data: s }] = await Promise.all([
                api.get(`/companies/${companyId}/loans`, { params }),
                api.get(`/companies/${companyId}/loans/summary`),
            ]);
            setRows(data);
            setSummary(s);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, typeFilter, statusFilter]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const doDelete = async () => {
        if (!confirmDelete) return;
        try {
            await api.delete(`/loans/${confirmDelete.id}`);
            toast.success("Loan deleted");
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <NoCompanyGuard testid="no-company-loans">
            <div className="space-y-6" data-testid="loans-page">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                            <Sparkles className="h-3 w-3" />
                            {activeCompany?.name}
                        </div>
                        <h1 data-testid="loans-title" className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                            Loans & EMI
                        </h1>
                        <p className="mt-1 text-slate-500 font-body">
                            Track loans taken and given. EMIs on taken loans auto-post to expenses.
                        </p>
                    </div>
                    <Button
                        onClick={() => setFormOpen(true)}
                        data-testid="loans-add-button"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald"
                    >
                        <Plus className="h-4 w-4 mr-1.5" />
                        Add loan
                    </Button>
                </div>

                <SummaryStrip>
                    <SummaryCard
                        label="Borrowed outstanding"
                        testid="loans-kpi-taken"
                        value={loading ? "—" : formatINR(summary?.taken_outstanding || 0)}
                        icon={ArrowDownLeft}
                        accent={{ bg: "#FEF2F2", text: "#B91C1C" }}
                        hint="I owe"
                    />
                    <SummaryCard
                        label="Lent outstanding"
                        testid="loans-kpi-given"
                        value={loading ? "—" : formatINR(summary?.given_outstanding || 0)}
                        icon={ArrowUpRight}
                        accent={{ bg: "#ECFDF5", text: "#047857" }}
                        hint="Owed to me"
                    />
                    <SummaryCard
                        label="Active loans"
                        testid="loans-kpi-active"
                        value={loading ? "—" : summary?.active_loans ?? 0}
                        icon={Landmark}
                        accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                    />
                    <SummaryCard
                        label="Next EMI due"
                        testid="loans-kpi-next"
                        value={
                            loading
                                ? "—"
                                : summary?.next_due
                                    ? formatINR(summary.next_due.emi_amount)
                                    : "—"
                        }
                        icon={Calendar}
                        accent={{ bg: "#FEF3C7", text: "#B45309" }}
                        hint={
                            summary?.next_due
                                ? `${summary.next_due.party_name} · ${formatDate(summary.next_due.due_date)}`
                                : "no pending EMIs"
                        }
                    />
                </SummaryStrip>

                <div className="flex flex-wrap gap-2 items-center">
                    <Select value={typeFilter} onValueChange={setTypeFilter}>
                        <SelectTrigger data-testid="loans-filter-type" className="h-10 w-[150px] bg-white border-slate-200">
                            <SelectValue placeholder="All types" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value={ALL}>All types</SelectItem>
                            <SelectItem value="Taken">Taken</SelectItem>
                            <SelectItem value="Given">Given</SelectItem>
                        </SelectContent>
                    </Select>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger data-testid="loans-filter-status" className="h-10 w-[160px] bg-white border-slate-200">
                            <SelectValue placeholder="Any status" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value={ALL}>Any status</SelectItem>
                            <SelectItem value="Active">Active</SelectItem>
                            <SelectItem value="Closed">Closed</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {loading && rows.length === 0 && (
                    <div className="py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
                )}
                {!loading && rows.length === 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card">
                        <EmptyState
                            icon={Landmark}
                            title="No loans yet"
                            description="Add a loan and we'll auto-generate the amortisation schedule."
                            actionLabel="Add loan"
                            onAction={() => setFormOpen(true)}
                            testid="loans-empty"
                        />
                    </div>
                )}
                {rows.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5" data-testid="loans-grid">
                        {rows.map((l) => (
                            <div
                                key={l.id}
                                data-testid={`loan-card-${l.id}`}
                                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card hover:shadow-lift hover:-translate-y-0.5 transition-all cursor-pointer group"
                                onClick={() => navigate(`/loans/${l.id}`)}
                                role="link"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                            {l.loan_type === "Taken" ? (
                                                <ArrowDownLeft className="h-3 w-3 text-rose-600" />
                                            ) : (
                                                <ArrowUpRight className="h-3 w-3 text-emerald-600" />
                                            )}
                                            {l.loan_type} · {l.interest_method}
                                        </div>
                                        <div className="mt-1 font-heading text-lg font-bold text-slate-900 truncate">
                                            {l.party_name}
                                        </div>
                                    </div>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <button
                                                type="button"
                                                onClick={(e) => e.stopPropagation()}
                                                className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                data-testid={`loan-actions-${l.id}`}
                                                aria-label="Loan actions"
                                            >
                                                <MoreHorizontal className="h-4 w-4" />
                                            </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="bg-white" onClick={(e) => e.stopPropagation()}>
                                            <DropdownMenuItem
                                                className="text-rose-600 focus:text-rose-700"
                                                onSelect={() => setConfirmDelete(l)}
                                                data-testid={`loan-delete-${l.id}`}
                                            >
                                                <Trash2 className="h-4 w-4 mr-2" /> Delete
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>

                                <div className="mt-4 grid grid-cols-3 gap-3 text-xs font-body">
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-slate-500">Principal</div>
                                        <div className="mt-0.5 font-heading font-bold text-slate-900 tabular-nums text-sm">{formatINR(l.principal)}</div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-slate-500">EMI</div>
                                        <div className="mt-0.5 font-heading font-bold text-slate-900 tabular-nums text-sm">{formatINR(l.emi_amount)}</div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-slate-500">Rate</div>
                                        <div className="mt-0.5 font-heading font-bold text-slate-900 tabular-nums text-sm">{l.interest_rate_pct}%</div>
                                    </div>
                                </div>
                                <div className="mt-4 flex items-center justify-between">
                                    <div className="text-xs text-slate-500 font-body">
                                        {l.tenure_months} months · started {formatDate(l.start_date)}
                                    </div>
                                    <div className="inline-flex items-center gap-1 text-emerald-700 text-sm font-medium group-hover:translate-x-0.5 transition-transform">
                                        View schedule
                                        <ArrowRight className="h-3.5 w-3.5" />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                <LoanFormDialog open={formOpen} onOpenChange={setFormOpen} companyId={companyId} onSaved={fetchAll} />

                <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
                    <AlertDialogContent className="bg-white" data-testid="loan-delete-dialog">
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete this loan?</AlertDialogTitle>
                            <AlertDialogDescription>
                                The entire amortisation schedule and any linked
                                expenses will be removed.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel data-testid="loan-delete-cancel">Cancel</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => { e.preventDefault(); doDelete(); }}
                                data-testid="loan-delete-confirm"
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
