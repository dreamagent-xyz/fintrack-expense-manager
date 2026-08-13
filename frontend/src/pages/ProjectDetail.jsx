import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    ArrowLeft,
    TrendingUp,
    TrendingDown,
    ShoppingBag,
    Wallet,
    Calendar,
    Briefcase,
    IndianRupee,
} from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR, formatDate } from "../lib/format";
import { Button } from "../components/ui/button";
import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
} from "../components/ui/tabs";
import {
    Table,
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
} from "../components/ui/table";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";
import { EmptyState } from "../components/EmptyState";

const StatusPill = ({ status }) => {
    const map = {
        Paid: "bg-emerald-50 text-emerald-800 border-emerald-100",
        Partial: "bg-amber-50 text-amber-800 border-amber-100",
        Unpaid: "bg-rose-50 text-rose-800 border-rose-100",
        Active: "bg-emerald-50 text-emerald-800 border-emerald-100",
        "On Hold": "bg-amber-50 text-amber-800 border-amber-100",
        Completed: "bg-slate-100 text-slate-700 border-slate-200",
    };
    return (
        <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${map[status] || "bg-slate-100 text-slate-700 border-slate-200"}`}
        >
            {status}
        </span>
    );
};

const TxnTable = ({ rows, kind }) => {
    if (!rows.length) {
        return (
            <div className="py-8 text-center text-sm text-slate-500 font-body">
                No {kind} linked to this project.
            </div>
        );
    }
    return (
        <Table>
            <TableHeader>
                <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                        Date
                    </TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                        Title / Item
                    </TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">
                        Category
                    </TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">
                        Amount
                    </TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((r) => (
                    <TableRow
                        key={r.id}
                        data-testid={`project-${kind}-row-${r.id}`}
                        className="hover:bg-slate-50/70"
                    >
                        <TableCell className="text-sm text-slate-600 font-body tabular-nums whitespace-nowrap">
                            {formatDate(r.date)}
                        </TableCell>
                        <TableCell className="py-3">
                            <div className="font-heading text-sm font-semibold text-slate-900">
                                {r.title || r.item}
                            </div>
                            {(r.counterparty || r.vendor_name) && (
                                <div className="text-[11px] text-slate-500 font-body">
                                    {r.counterparty || r.vendor_name}
                                </div>
                            )}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                            <span
                                className={
                                    r.category_name
                                        ? "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-100"
                                        : "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                                }
                            >
                                {r.category_name || "Uncategorized"}
                            </span>
                            {kind === "purchase" && (
                                <span className="ml-2 align-middle">
                                    <StatusPill status={r.payment_status} />
                                </span>
                            )}
                        </TableCell>
                        <TableCell className="text-right font-heading text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatINR(kind === "purchase" ? r.total : r.amount)}
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
};

export default function ProjectDetail() {
    const { projectId } = useParams();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState("overview");

    const fetchDetail = useCallback(async () => {
        setLoading(true);
        try {
            const { data: d } = await api.get(`/projects/${projectId}/detail`);
            setData(d);
        } catch (err) {
            toast.error(formatApiError(err, "Project not found."));
            navigate("/projects", { replace: true });
        } finally {
            setLoading(false);
        }
    }, [projectId, navigate]);

    useEffect(() => {
        fetchDetail();
    }, [fetchDetail]);

    if (loading || !data) {
        return (
            <div
                className="py-16 text-center text-sm text-slate-500 font-body"
                data-testid="project-detail-loading"
            >
                Loading project…
            </div>
        );
    }

    const { project, totals, expenses, incomes, purchases } = data;
    const budgetPct =
        project.budget_amount && project.budget_amount > 0
            ? Math.min(
                  100,
                  Math.round(
                      ((totals.expense_total + totals.purchase_total) /
                          project.budget_amount) *
                          100,
                  ),
              )
            : null;

    return (
        <div className="space-y-6" data-testid="project-detail-page">
            <div>
                <button
                    type="button"
                    onClick={() => navigate("/projects")}
                    data-testid="project-detail-back"
                    className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 font-body mb-3 transition-colors"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    All projects
                </button>
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                            <Briefcase className="h-3 w-3" />
                            Project
                        </div>
                        <h1
                            data-testid="project-detail-name"
                            className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                        >
                            {project.name}
                        </h1>
                        {project.description && (
                            <p className="mt-1 text-slate-500 font-body max-w-2xl">
                                {project.description}
                            </p>
                        )}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                        <StatusPill status={project.status} />
                        <div className="text-xs text-slate-500 font-body flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-400" />
                            {formatDate(project.start_date)}
                            {project.end_date && (
                                <>
                                    <span className="text-slate-400">→</span>
                                    {formatDate(project.end_date)}
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <SummaryStrip>
                <SummaryCard
                    label="Income"
                    testid="project-kpi-income"
                    value={formatINR(totals.income_total)}
                    icon={TrendingUp}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                    hint={`${incomes.length} entries`}
                />
                <SummaryCard
                    label="Expenses"
                    testid="project-kpi-expense"
                    value={formatINR(totals.expense_total)}
                    icon={TrendingDown}
                    accent={{ bg: "#FEF2F2", text: "#B91C1C" }}
                    hint={`${expenses.length} entries`}
                />
                <SummaryCard
                    label="Purchases"
                    testid="project-kpi-purchases"
                    value={formatINR(totals.purchase_total)}
                    icon={ShoppingBag}
                    accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                    hint={`${purchases.length} entries · ${formatINR(totals.outstanding_purchases)} due`}
                />
                <SummaryCard
                    label="Net Profit"
                    testid="project-kpi-net"
                    value={formatINR(totals.net_profit)}
                    icon={Wallet}
                    accent={{
                        bg: totals.net_profit >= 0 ? "#F0FDFA" : "#FFF1F2",
                        text: totals.net_profit >= 0 ? "#0F766E" : "#BE123C",
                    }}
                />
            </SummaryStrip>

            {budgetPct !== null && (
                <div
                    data-testid="project-budget-bar"
                    className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card"
                >
                    <div className="flex items-center justify-between mb-2">
                        <div>
                            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                                Budget vs. Actual (expenses + purchases)
                            </div>
                            <div className="mt-1 font-heading text-lg font-bold text-slate-900 tabular-nums">
                                {formatINR(totals.expense_total + totals.purchase_total)}{" "}
                                <span className="text-sm font-body text-slate-500 font-normal">
                                    of {formatINR(project.budget_amount)}
                                </span>
                            </div>
                        </div>
                        <div
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium border ${budgetPct > 90 ? "bg-rose-50 text-rose-800 border-rose-100" : budgetPct > 70 ? "bg-amber-50 text-amber-800 border-amber-100" : "bg-emerald-50 text-emerald-800 border-emerald-100"}`}
                        >
                            {budgetPct}% used
                        </div>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                            className={`h-full ${budgetPct > 90 ? "bg-rose-500" : budgetPct > 70 ? "bg-amber-500" : "bg-emerald-500"} transition-all duration-500`}
                            style={{ width: `${budgetPct}%` }}
                        />
                    </div>
                </div>
            )}

            <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="grid grid-cols-4 max-w-lg bg-slate-100">
                    <TabsTrigger value="overview" data-testid="project-tab-overview">
                        Overview
                    </TabsTrigger>
                    <TabsTrigger value="income" data-testid="project-tab-income">
                        Income ({incomes.length})
                    </TabsTrigger>
                    <TabsTrigger value="expenses" data-testid="project-tab-expenses">
                        Expenses ({expenses.length})
                    </TabsTrigger>
                    <TabsTrigger value="purchases" data-testid="project-tab-purchases">
                        Purchases ({purchases.length})
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="mt-4">
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card p-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm font-body">
                        <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                Total transactions
                            </div>
                            <div className="mt-1 font-heading text-xl font-bold text-slate-900 tabular-nums">
                                {totals.transaction_count}
                            </div>
                        </div>
                        <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                Outstanding vendor payments
                            </div>
                            <div className="mt-1 font-heading text-xl font-bold text-rose-600 tabular-nums">
                                {formatINR(totals.outstanding_purchases)}
                            </div>
                        </div>
                        <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                Profit margin
                            </div>
                            <div className="mt-1 font-heading text-xl font-bold text-slate-900 tabular-nums">
                                {totals.income_total > 0
                                    ? `${((totals.net_profit / totals.income_total) * 100).toFixed(1)}%`
                                    : "—"}
                            </div>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="income" className="mt-4">
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden">
                        <TxnTable rows={incomes} kind="income" />
                    </div>
                </TabsContent>
                <TabsContent value="expenses" className="mt-4">
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden">
                        <TxnTable rows={expenses} kind="expense" />
                    </div>
                </TabsContent>
                <TabsContent value="purchases" className="mt-4">
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden">
                        <TxnTable rows={purchases} kind="purchase" />
                    </div>
                </TabsContent>
            </Tabs>
        </div>
    );
}
