import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Building2,
    TrendingDown,
    TrendingUp,
    Wallet,
    ArrowRight,
    Sparkles,
    ShoppingBag,
    IndianRupee,
} from "lucide-react";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    PieChart,
    Pie,
    Cell,
} from "recharts";
import { useAuth } from "../context/AuthContext";
import { useCompanies } from "../context/CompanyContext";
import { api, formatApiError } from "../lib/api";
import { formatINR, formatDate } from "../lib/format";
import { CompanyLogoBadge } from "../components/CompanyLogoBadge";
import { Button } from "../components/ui/button";
import {
    Tabs,
    TabsList,
    TabsTrigger,
} from "../components/ui/tabs";
import { toast } from "sonner";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";
import { LoadSampleDataButton } from "../components/LoadSampleDataButton";

const DONUT_COLORS = [
    "#10B981",
    "#0D9488",
    "#6366F1",
    "#F59E0B",
    "#F43F5E",
    "#8B5CF6",
    "#2563EB",
    "#475569",
];

const shortINR = (n) => {
    const v = Number(n || 0);
    if (Math.abs(v) >= 10000000) return `₹${(v / 10000000).toFixed(1)}Cr`;
    if (Math.abs(v) >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
    if (Math.abs(v) >= 1000) return `₹${(v / 1000).toFixed(1)}k`;
    return `₹${v.toFixed(0)}`;
};

const chartTooltip = ({ active, payload, label }) => {
    if (!active || !payload || !payload.length) return null;
    return (
        <div className="bg-white border border-slate-200 shadow-lift rounded-lg px-3 py-2 text-xs font-body">
            <div className="font-heading font-semibold text-slate-900 mb-1">
                {label}
            </div>
            {payload.map((p) => (
                <div
                    key={p.dataKey}
                    className="flex items-center gap-2 tabular-nums"
                    style={{ color: p.color }}
                >
                    <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: p.color }}
                    />
                    <span className="capitalize text-slate-600">
                        {p.name || p.dataKey}
                    </span>
                    <span className="ml-auto text-slate-900 font-semibold">
                        {formatINR(p.value)}
                    </span>
                </div>
            ))}
        </div>
    );
};

const donutTooltip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const p = payload[0];
    return (
        <div className="bg-white border border-slate-200 shadow-lift rounded-lg px-3 py-2 text-xs font-body">
            <div className="font-heading font-semibold text-slate-900 mb-0.5">
                {p.payload.name}
            </div>
            <div className="text-slate-600">
                {formatINR(p.value)}
                {p.payload.count != null && (
                    <span className="text-slate-400"> · {p.payload.count} entries</span>
                )}
            </div>
        </div>
    );
};

// --------------------------- Per-company view ---------------------------
const CompanyView = ({ companyId }) => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    const fetchIt = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const { data: d } = await api.get("/dashboard/company", {
                params: { company_id: companyId },
            });
            setData(d);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId]);

    useEffect(() => {
        fetchIt();
    }, [fetchIt]);

    const cur = data?.current_month;
    const change = data?.change_pct || {};

    return (
        <div className="space-y-6" data-testid="dashboard-company-view">
            <SummaryStrip>
                <SummaryCard
                    label="Income (this month)"
                    testid="kpi-income"
                    value={loading ? "—" : formatINR(cur?.income || 0)}
                    icon={TrendingUp}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                    trend={change.income}
                    hint="vs last month"
                />
                <SummaryCard
                    label="Expenses (this month)"
                    testid="kpi-expense"
                    value={loading ? "—" : formatINR(cur?.expense || 0)}
                    icon={TrendingDown}
                    accent={{ bg: "#FEF2F2", text: "#B91C1C" }}
                    trend={change.expense !== null ? -(change.expense || 0) : null}
                    hint="incl. purchases"
                />
                <SummaryCard
                    label="Net Profit (month)"
                    testid="kpi-net-profit"
                    value={loading ? "—" : formatINR(cur?.net_profit || 0)}
                    icon={Wallet}
                    accent={{
                        bg: (cur?.net_profit || 0) >= 0 ? "#F0FDFA" : "#FFF1F2",
                        text: (cur?.net_profit || 0) >= 0 ? "#0F766E" : "#BE123C",
                    }}
                />
                <SummaryCard
                    label="Outstanding purchases"
                    testid="kpi-outstanding"
                    value={loading ? "—" : formatINR(cur?.outstanding_purchases || 0)}
                    icon={ShoppingBag}
                    accent={{ bg: "#FEF3C7", text: "#B45309" }}
                    hint={`${cur?.outstanding_count || 0} unpaid`}
                />
            </SummaryStrip>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div
                    className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl shadow-card p-5"
                    data-testid="dashboard-trend-chart"
                >
                    <div className="flex items-center justify-between mb-2">
                        <div>
                            <h2 className="font-heading text-base font-bold text-slate-900">
                                6-month trend
                            </h2>
                            <p className="text-xs text-slate-500 font-body">
                                Income vs. total spend
                            </p>
                        </div>
                    </div>
                    <div className="h-72">
                        {loading ? (
                            <div className="h-full flex items-center justify-center text-sm text-slate-400 font-body">
                                Loading…
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart
                                    data={data?.trend || []}
                                    margin={{ top: 8, right: 4, left: -8, bottom: 4 }}
                                >
                                    <CartesianGrid
                                        strokeDasharray="3 3"
                                        stroke="#E2E8F0"
                                        vertical={false}
                                    />
                                    <XAxis
                                        dataKey="label"
                                        stroke="#94A3B8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                    />
                                    <YAxis
                                        stroke="#94A3B8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        tickFormatter={shortINR}
                                    />
                                    <Tooltip content={chartTooltip} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
                                    <Legend
                                        iconType="circle"
                                        iconSize={8}
                                        wrapperStyle={{ fontSize: "12px", paddingTop: "6px" }}
                                    />
                                    <Bar
                                        dataKey="income"
                                        name="Income"
                                        fill="#10B981"
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={40}
                                    />
                                    <Bar
                                        dataKey="expense"
                                        name="Expenses"
                                        fill="#F43F5E"
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={40}
                                    />
                                </BarChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </div>

                <div
                    className="bg-white border border-slate-200 rounded-2xl shadow-card p-5"
                    data-testid="dashboard-donut-chart"
                >
                    <h2 className="font-heading text-base font-bold text-slate-900">
                        Expenses by category
                    </h2>
                    <p className="text-xs text-slate-500 font-body">This month</p>
                    <div className="h-72">
                        {loading ? (
                            <div className="h-full flex items-center justify-center text-sm text-slate-400 font-body">
                                Loading…
                            </div>
                        ) : (data?.expense_breakdown || []).length === 0 ? (
                            <div className="h-full flex items-center justify-center text-sm text-slate-400 font-body">
                                No expenses this month yet.
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={data.expense_breakdown}
                                        dataKey="total"
                                        nameKey="name"
                                        innerRadius={52}
                                        outerRadius={90}
                                        paddingAngle={2}
                                        stroke="#fff"
                                    >
                                        {data.expense_breakdown.map((entry, idx) => (
                                            <Cell
                                                key={entry.category_id || `nc-${idx}`}
                                                fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                                            />
                                        ))}
                                    </Pie>
                                    <Tooltip content={donutTooltip} />
                                </PieChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                    <div className="mt-1 space-y-1 max-h-24 overflow-y-auto scrollbar-thin">
                        {(data?.expense_breakdown || []).slice(0, 5).map((c, idx) => (
                            <div
                                key={c.category_id || `nc-${idx}`}
                                className="flex items-center gap-2 text-xs font-body"
                            >
                                <span
                                    className="h-2 w-2 rounded-full shrink-0"
                                    style={{
                                        backgroundColor:
                                            DONUT_COLORS[idx % DONUT_COLORS.length],
                                    }}
                                />
                                <span className="text-slate-600 truncate">{c.name}</span>
                                <span className="ml-auto font-semibold text-slate-900 tabular-nums">
                                    {formatINR(c.total)}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="dashboard-recent-transactions"
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                        <h2 className="font-heading text-base font-bold text-slate-900">
                            Recent activity
                        </h2>
                        <p className="text-xs text-slate-500 font-body">
                            Latest 8 across income, expenses & purchases
                        </p>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("/expenses")}
                        data-testid="dashboard-view-expenses"
                    >
                        View expenses
                        <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                </div>
                <div className="divide-y divide-slate-100">
                    {loading && (
                        <div className="px-5 py-8 text-center text-sm text-slate-500 font-body">
                            Loading…
                        </div>
                    )}
                    {!loading && (data?.recent_transactions || []).length === 0 && (
                        <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">
                            No transactions yet — start with an expense or income.
                        </div>
                    )}
                    {!loading &&
                        (data?.recent_transactions || []).map((t) => {
                            const iconMap = {
                                income: {
                                    Icon: TrendingUp,
                                    bg: "#ECFDF5",
                                    text: "#047857",
                                    sign: "+",
                                    color: "text-emerald-700",
                                },
                                expense: {
                                    Icon: TrendingDown,
                                    bg: "#FEF2F2",
                                    text: "#B91C1C",
                                    sign: "−",
                                    color: "text-rose-700",
                                },
                                purchase: {
                                    Icon: ShoppingBag,
                                    bg: "#EFF6FF",
                                    text: "#1D4ED8",
                                    sign: "−",
                                    color: "text-blue-700",
                                },
                            };
                            const cfg = iconMap[t.kind] || iconMap.expense;
                            const { Icon } = cfg;
                            return (
                                <div
                                    key={`${t.kind}-${t.id}`}
                                    data-testid={`recent-txn-${t.id}`}
                                    className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50/80 transition-colors"
                                >
                                    <div
                                        className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
                                        style={{ backgroundColor: cfg.bg, color: cfg.text }}
                                    >
                                        <Icon className="h-4 w-4" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="font-heading text-sm font-semibold text-slate-900 truncate">
                                            {t.title}
                                        </div>
                                        <div className="text-[11px] text-slate-500 font-body truncate">
                                            {formatDate(t.date)}
                                            {t.counterparty ? ` · ${t.counterparty}` : ""}
                                        </div>
                                    </div>
                                    <div
                                        className={`font-heading text-sm font-bold tabular-nums whitespace-nowrap ${cfg.color}`}
                                    >
                                        {cfg.sign}
                                        {formatINR(t.amount)}
                                    </div>
                                </div>
                            );
                        })}
                </div>
            </div>
        </div>
    );
};

// --------------------------- Global view ---------------------------
const GlobalView = () => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        api.get("/dashboard/global")
            .then(({ data: d }) => {
                if (!cancelled) setData(d);
            })
            .catch((err) => {
                if (!cancelled) toast.error(formatApiError(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const totals = data?.totals || {};
    return (
        <div className="space-y-6" data-testid="dashboard-global-view">
            <SummaryStrip>
                <SummaryCard
                    label="Companies"
                    testid="kpi-global-companies"
                    value={loading ? "—" : totals.total_companies ?? 0}
                    icon={Building2}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                />
                <SummaryCard
                    label="Income (this month)"
                    testid="kpi-global-income"
                    value={loading ? "—" : formatINR(totals.income || 0)}
                    icon={TrendingUp}
                    accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                    hint="all companies"
                />
                <SummaryCard
                    label="Expenses (this month)"
                    testid="kpi-global-expense"
                    value={loading ? "—" : formatINR(totals.expense || 0)}
                    icon={TrendingDown}
                    accent={{ bg: "#FEF2F2", text: "#B91C1C" }}
                    hint="incl. purchases"
                />
                <SummaryCard
                    label="Net Profit"
                    testid="kpi-global-net"
                    value={loading ? "—" : formatINR(totals.net_profit || 0)}
                    icon={Wallet}
                    accent={{
                        bg: (totals.net_profit || 0) >= 0 ? "#F0FDFA" : "#FFF1F2",
                        text: (totals.net_profit || 0) >= 0 ? "#0F766E" : "#BE123C",
                    }}
                    hint={`${formatINR(totals.outstanding_purchases || 0)} outstanding`}
                />
            </SummaryStrip>

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="dashboard-company-comparison"
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                        <h2 className="font-heading text-base font-bold text-slate-900">
                            Company comparison
                        </h2>
                        <p className="text-xs text-slate-500 font-body">
                            This month · click a row to switch active company
                        </p>
                    </div>
                </div>
                <div className="overflow-x-auto scrollbar-thin">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold bg-slate-50/70">
                                <th className="text-left px-5 py-3">Company</th>
                                <th className="text-right px-5 py-3">Income</th>
                                <th className="text-right px-5 py-3">Expenses</th>
                                <th className="text-right px-5 py-3">Net</th>
                                <th className="text-right px-5 py-3">Outstanding</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && (
                                <tr>
                                    <td
                                        colSpan={5}
                                        className="px-5 py-8 text-center text-slate-500 font-body"
                                    >
                                        Loading…
                                    </td>
                                </tr>
                            )}
                            {!loading &&
                                (data?.companies || []).map((c) => (
                                    <tr
                                        key={c.company_id}
                                        data-testid={`global-company-row-${c.company_id}`}
                                        className="border-t border-slate-100 hover:bg-slate-50/60 transition-colors"
                                    >
                                        <td className="px-5 py-3">
                                            <div className="flex items-center gap-2.5">
                                                <CompanyLogoBadge
                                                    company={{ name: c.name, logo_color: c.logo_color }}
                                                    size="sm"
                                                />
                                                <div>
                                                    <div className="font-heading text-sm font-semibold text-slate-900">
                                                        {c.name}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 font-body uppercase tracking-wider">
                                                        {c.industry}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="text-right px-5 py-3 font-body tabular-nums text-emerald-700">
                                            {formatINR(c.income)}
                                        </td>
                                        <td className="text-right px-5 py-3 font-body tabular-nums text-rose-700">
                                            {formatINR(c.expense)}
                                        </td>
                                        <td className="text-right px-5 py-3 font-heading font-bold tabular-nums">
                                            <span
                                                className={
                                                    c.net_profit >= 0
                                                        ? "text-emerald-700"
                                                        : "text-rose-700"
                                                }
                                            >
                                                {formatINR(c.net_profit)}
                                            </span>
                                        </td>
                                        <td className="text-right px-5 py-3 font-body tabular-nums text-slate-700">
                                            {c.outstanding_purchases > 0
                                                ? formatINR(c.outstanding_purchases)
                                                : "—"}
                                        </td>
                                    </tr>
                                ))}
                        </tbody>
                    </table>
                </div>
                <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("/companies")}
                        data-testid="dashboard-manage-companies"
                    >
                        Manage companies
                        <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                </div>
            </div>
        </div>
    );
};

// --------------------------- Root ---------------------------
export default function Dashboard() {
    const { user } = useAuth();
    const { companies, activeCompany, activeCompanyId } = useCompanies();
    // Default to per-company view when an active company id is persisted;
    // otherwise start with the global view. This avoids a flash of the
    // wrong view while `activeCompany` is being hydrated by CompanyContext.
    const [scope, setScope] = useState(() =>
        activeCompanyId ? "company" : "global",
    );
    const navigate = useNavigate();

    useEffect(() => {
        // If the user unsets or has no company, keep them on global view.
        if (!activeCompanyId && scope === "company") setScope("global");
    }, [activeCompanyId, scope]);

    const firstName = useMemo(
        () => (user?.full_name || "").split(" ")[0] || user?.username,
        [user],
    );

    return (
        <div className="space-y-8" data-testid="dashboard-page">
            <LoadSampleDataButton />
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                        <Sparkles className="h-3 w-3" />
                        Overview
                    </div>
                    <h1
                        data-testid="dashboard-greeting"
                        className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
                    >
                        Namaste, {firstName}
                    </h1>
                    <p className="mt-1 text-slate-500 dark:text-slate-400 font-body">
                        {scope === "company" && activeCompany ? (
                            <>
                                Managing{" "}
                                <span className="text-slate-900 dark:text-slate-200 font-medium">
                                    {activeCompany.name}
                                </span>{" "}
                                · {activeCompany.industry}
                            </>
                        ) : companies.length > 0 ? (
                            <>
                                Consolidated view across{" "}
                                <span className="text-slate-900 dark:text-slate-200 font-medium">
                                    {companies.length} companies
                                </span>
                                .
                            </>
                        ) : (
                            <>Add your first company to unlock finance tracking.</>
                        )}
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    {companies.length > 0 && (
                        <Tabs
                            value={scope}
                            onValueChange={setScope}
                            data-testid="dashboard-scope-tabs"
                        >
                            <TabsList className="bg-slate-100 h-10">
                                <TabsTrigger
                                    value="company"
                                    disabled={!activeCompany}
                                    data-testid="dashboard-scope-company"
                                >
                                    <IndianRupee className="h-3.5 w-3.5 mr-1" />
                                    This company
                                </TabsTrigger>
                                <TabsTrigger value="global" data-testid="dashboard-scope-global">
                                    <Building2 className="h-3.5 w-3.5 mr-1" />
                                    All companies
                                </TabsTrigger>
                            </TabsList>
                        </Tabs>
                    )}
                </div>
            </div>

            {companies.length === 0 ? (
                <div
                    data-testid="dashboard-no-companies"
                    className="max-w-2xl mx-auto py-12"
                >
                    <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
                        <div className="h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto">
                            <Building2 className="h-6 w-6 text-emerald-600" />
                        </div>
                        <h2 className="mt-5 font-heading text-2xl font-bold text-slate-900">
                            Register your first company
                        </h2>
                        <p className="mt-2 text-slate-500 font-body max-w-md mx-auto">
                            Every entry lives under a company. Get started in
                            seconds.
                        </p>
                        <Button
                            onClick={() => navigate("/companies")}
                            data-testid="dashboard-add-first-company"
                            className="mt-6 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            Register company
                        </Button>
                    </div>
                </div>
            ) : scope === "company" && activeCompany ? (
                <CompanyView companyId={activeCompany.id} />
            ) : (
                <GlobalView />
            )}
        </div>
    );
}
