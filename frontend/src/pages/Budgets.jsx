import React, { useCallback, useEffect, useState } from "react";
import {
    PieChart as PieChartIcon,
    Sparkles,
    Copy,
    Save,
    X,
    Pencil,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR } from "../lib/format";
import { NoCompanyGuard } from "../components/NoCompanyGuard";
import { useCompanies } from "../context/CompanyContext";
import { EmptyState } from "../components/EmptyState";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const stateStyle = {
    ok: { bar: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-800 border-emerald-100", label: "OK" },
    warn: { bar: "bg-amber-500", badge: "bg-amber-50 text-amber-800 border-amber-100", label: "Near cap" },
    over: { bar: "bg-rose-500", badge: "bg-rose-50 text-rose-800 border-rose-100", label: "Over" },
    unset: { bar: "bg-slate-300", badge: "bg-slate-100 text-slate-500 border-slate-200", label: "No cap" },
};

const BudgetRow = ({ row, onSave, onDelete }) => {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(String(row.cap || ""));
    const [saving, setSaving] = useState(false);

    const s = stateStyle[row.state] || stateStyle.unset;
    const barWidth = row.pct === null ? 0 : Math.min(100, row.pct);

    const submit = async () => {
        const n = parseFloat(value);
        if (isNaN(n) || n < 0) {
            toast.error("Enter a valid amount");
            return;
        }
        setSaving(true);
        try {
            await onSave(row.category_id, n);
            setEditing(false);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-card hover:shadow-lift transition-all"
            data-testid={`budget-row-${row.category_id}`}
        >
            <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <div className="font-heading text-sm font-semibold text-slate-900 truncate">
                        {row.category_name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-body tabular-nums">
                        Actual {formatINR(row.actual)} · Cap{" "}
                        {row.cap > 0 ? formatINR(row.cap) : "—"}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium border ${s.badge}`}
                        data-testid={`budget-state-${row.category_id}`}
                    >
                        {s.label}{row.pct !== null ? ` · ${row.pct}%` : ""}
                    </span>
                    {!editing ? (
                        <button
                            type="button"
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
                            onClick={() => setEditing(true)}
                            data-testid={`budget-edit-${row.category_id}`}
                            aria-label="Edit budget"
                        >
                            <Pencil className="h-3.5 w-3.5" />
                        </button>
                    ) : (
                        <div className="flex items-center gap-1">
                            <Input
                                data-testid={`budget-input-${row.category_id}`}
                                type="number"
                                step="0.01"
                                min="0"
                                value={value}
                                onChange={(e) => setValue(e.target.value)}
                                className="h-8 w-28 tabular-nums"
                                autoFocus
                            />
                            <Button
                                size="sm"
                                onClick={submit}
                                disabled={saving}
                                data-testid={`budget-save-${row.category_id}`}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white h-8"
                            >
                                <Save className="h-3.5 w-3.5" />
                            </Button>
                            {row.cap > 0 && (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => onDelete(row.category_id)}
                                    data-testid={`budget-delete-${row.category_id}`}
                                    className="h-8 text-rose-600"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </div>
            <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                    className={`h-full ${s.bar} transition-all duration-500`}
                    style={{ width: `${barWidth}%` }}
                />
            </div>
        </div>
    );
};

export default function Budgets() {
    const { activeCompany } = useCompanies();
    const companyId = activeCompany?.id;
    const now = new Date();
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const { data } = await api.get(
                `/companies/${companyId}/budgets/${year}/${month}`,
            );
            setData(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, year, month]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const shift = (delta) => {
        let m = month + delta;
        let y = year;
        while (m > 12) { m -= 12; y += 1; }
        while (m < 1) { m += 12; y -= 1; }
        setYear(y);
        setMonth(m);
    };

    const saveBudget = async (categoryId, amount) => {
        try {
            await api.put(
                `/companies/${companyId}/budgets/${year}/${month}/${categoryId}`,
                { amount },
            );
            toast.success("Budget saved");
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const deleteBudget = async (categoryId) => {
        try {
            await api.delete(
                `/companies/${companyId}/budgets/${year}/${month}/${categoryId}`,
            );
            toast.success("Budget removed");
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const copyLastMonth = async () => {
        try {
            const { data } = await api.post(
                `/companies/${companyId}/budgets/${year}/${month}/copy-from-last`,
            );
            toast.success(
                data.copied
                    ? `Copied ${data.copied} budgets from last month`
                    : "No previous-month budgets to copy",
            );
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <NoCompanyGuard testid="no-company-budgets">
            <div className="space-y-6" data-testid="budgets-page">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                            <Sparkles className="h-3 w-3" />
                            {activeCompany?.name}
                        </div>
                        <h1 data-testid="budgets-title" className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                            Budgets
                        </h1>
                        <p className="mt-1 text-slate-500 font-body">
                            Set monthly caps per expense category. Green &lt; 80% · Amber 80-100% · Red &gt; 100%.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="outline"
                            onClick={copyLastMonth}
                            data-testid="budgets-copy-last"
                            className="border-slate-300"
                        >
                            <Copy className="h-4 w-4 mr-1.5" />
                            Copy from last month
                        </Button>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => shift(-1)} data-testid="budgets-prev-month" className="border-slate-300">
                        ‹ Prev
                    </Button>
                    <div
                        className="font-heading text-lg font-bold text-slate-900 min-w-[120px] text-center"
                        data-testid="budgets-month-label"
                    >
                        {MONTHS[month - 1]} {year}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => shift(1)} data-testid="budgets-next-month" className="border-slate-300">
                        Next ›
                    </Button>
                </div>

                {loading && !data && (
                    <div className="py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
                )}
                {data && data.rows.length === 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card">
                        <EmptyState
                            icon={PieChartIcon}
                            title="No expense categories yet"
                            description="Add categories on the Expenses page before setting budgets."
                            testid="budgets-empty"
                        />
                    </div>
                )}
                {data && data.rows.length > 0 && (
                    <div className="space-y-2.5" data-testid="budgets-list">
                        {data.rows.map((r) => (
                            <BudgetRow
                                key={r.category_id}
                                row={r}
                                onSave={saveBudget}
                                onDelete={deleteBudget}
                            />
                        ))}
                    </div>
                )}
            </div>
        </NoCompanyGuard>
    );
}
