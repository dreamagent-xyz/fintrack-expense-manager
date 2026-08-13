import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    BarChart3,
    Building2,
    Calendar,
    Download,
    Printer,
    TrendingUp,
    TrendingDown,
    Wallet,
    Users,
    Landmark,
    Package,
    Store,
    Layers,
} from "lucide-react";
import {
    ResponsiveContainer,
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    PieChart,
    Pie,
    Cell,
} from "recharts";
import { useCompanies } from "../context/CompanyContext";
import { api, formatApiError } from "../lib/api";
import { formatINR } from "../lib/format";
import {
    exportPLtoCsv,
    exportCashflowToCsv,
    exportVendorsToCsv,
    exportPayrollToCsv,
    exportLoansToCsv,
    exportAssetsToCsv,
    exportCategoryToCsv,
    shortINR,
} from "../lib/reportUtils";
import { Button } from "../components/ui/button";
import {
    Tabs,
    TabsList,
    TabsTrigger,
} from "../components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../components/ui/select";
import { Input } from "../components/ui/input";
import { toast } from "sonner";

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

const PERIODS = [
    { value: "this_month", label: "This month" },
    { value: "last_month", label: "Last month" },
    { value: "this_quarter", label: "This quarter" },
    { value: "this_fy", label: "This financial year (Apr–Mar)" },
    { value: "custom", label: "Custom range" },
];

const SectionCard = ({ title, subtitle, icon: Icon, onExport, testid, children }) => (
    <section
        data-testid={testid}
        className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-card overflow-hidden print:break-inside-avoid print:shadow-none print:border print:rounded-none"
    >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 flex items-center justify-center">
                <Icon className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
            </div>
            <div className="flex-1 min-w-0">
                <h2 className="font-heading text-base font-bold text-slate-900 dark:text-slate-100">
                    {title}
                </h2>
                {subtitle && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-body mt-0.5">
                        {subtitle}
                    </p>
                )}
            </div>
            {onExport && (
                <Button
                    variant="outline"
                    size="sm"
                    onClick={onExport}
                    data-testid={`${testid}-export-csv`}
                    className="print:hidden border-slate-300 dark:border-slate-700 dark:bg-slate-800/50"
                >
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                    CSV
                </Button>
            )}
        </div>
        <div className="p-5">{children}</div>
    </section>
);

const MoneyCell = ({ value, negative = false, positive = false }) => (
    <span
        className={
            "tabular-nums " +
            (positive
                ? "text-emerald-700 dark:text-emerald-400"
                : negative
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-slate-800 dark:text-slate-200")
        }
    >
        {formatINR(value || 0)}
    </span>
);

// ----- P&L -----
const PLSection = ({ pl, meta }) => {
    const opex = pl.total_operating_expenses || 0;
    const purchases = pl.purchases_total || 0;
    const totalCharge = pl.total_expenses_incl_purchases ?? (opex + purchases);
    return (
        <SectionCard
            title="Profit & Loss statement"
            subtitle={`${meta.label} · Income − Operating Expenses − Purchases = Net`}
            icon={Wallet}
            onExport={() => exportPLtoCsv(pl, meta)}
            testid="report-pl-section"
        >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                        Income
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <table className="w-full text-sm">
                            <tbody>
                                {(pl.income_by_category || []).map((c) => (
                                    <tr
                                        key={`inc-${c.category_id || c.name}`}
                                        className="border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                                    >
                                        <td className="px-4 py-2 text-slate-700 dark:text-slate-300 font-body">
                                            {c.name}
                                        </td>
                                        <td className="px-4 py-2 text-right text-slate-500 dark:text-slate-500 text-xs font-body">
                                            {c.count} entries
                                        </td>
                                        <td className="px-4 py-2 text-right font-body">
                                            <MoneyCell value={c.total} positive />
                                        </td>
                                    </tr>
                                ))}
                                {(pl.income_by_category || []).length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="px-4 py-4 text-center text-slate-500 dark:text-slate-400 text-xs">
                                            No income this period
                                        </td>
                                    </tr>
                                )}
                                <tr className="bg-emerald-50/50 dark:bg-emerald-900/20 border-t border-emerald-100 dark:border-emerald-900/40">
                                    <td className="px-4 py-2 font-heading font-bold text-slate-900 dark:text-slate-100" colSpan={2}>
                                        Total income
                                    </td>
                                    <td className="px-4 py-2 text-right font-heading font-bold">
                                        <MoneyCell value={pl.total_income} positive />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-rose-700 dark:text-rose-400 mb-2">
                        Operating expenses
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <table className="w-full text-sm">
                            <tbody>
                                {(pl.expense_by_category || []).map((c) => (
                                    <tr
                                        key={`exp-${c.category_id || c.name}`}
                                        className="border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                                    >
                                        <td className="px-4 py-2 text-slate-700 dark:text-slate-300 font-body">
                                            {c.name}
                                        </td>
                                        <td className="px-4 py-2 text-right text-slate-500 dark:text-slate-500 text-xs font-body">
                                            {c.count} entries
                                        </td>
                                        <td className="px-4 py-2 text-right font-body">
                                            <MoneyCell value={c.total} negative />
                                        </td>
                                    </tr>
                                ))}
                                {(pl.expense_by_category || []).length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="px-4 py-4 text-center text-slate-500 dark:text-slate-400 text-xs">
                                            No expenses this period
                                        </td>
                                    </tr>
                                )}
                                <tr className="bg-rose-50/50 dark:bg-rose-900/20 border-t border-rose-100 dark:border-rose-900/40">
                                    <td className="px-4 py-2 font-heading font-bold text-slate-900 dark:text-slate-100" colSpan={2}>
                                        Total operating expenses
                                    </td>
                                    <td className="px-4 py-2 text-right font-heading font-bold">
                                        <MoneyCell value={opex} negative />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Statement summary — clear 4-line P&L */}
            <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden" data-testid="report-pl-statement">
                <table className="w-full text-sm">
                    <tbody>
                        <tr className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-4 py-3 font-heading font-semibold text-slate-800 dark:text-slate-200">
                                Income
                            </td>
                            <td className="px-4 py-3 text-right font-heading font-semibold tabular-nums">
                                <MoneyCell value={pl.total_income} positive />
                            </td>
                        </tr>
                        <tr className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-4 py-3 font-heading font-semibold text-slate-800 dark:text-slate-200">
                                <span className="mr-2 text-slate-400">−</span> Operating expenses
                            </td>
                            <td className="px-4 py-3 text-right font-heading font-semibold tabular-nums">
                                <MoneyCell value={opex} negative />
                            </td>
                        </tr>
                        <tr className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-4 py-3 font-heading font-semibold text-slate-800 dark:text-slate-200">
                                <span className="mr-2 text-slate-400">−</span> Purchases
                                <span className="ml-2 text-[11px] font-body font-normal text-slate-500 dark:text-slate-500">
                                    ({pl.purchases_count} {pl.purchases_count === 1 ? "invoice" : "invoices"})
                                </span>
                            </td>
                            <td className="px-4 py-3 text-right font-heading font-semibold tabular-nums">
                                <MoneyCell value={purchases} negative />
                            </td>
                        </tr>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                            <td className="px-4 py-2 text-xs font-body text-slate-500 dark:text-slate-400">
                                Total expenses incl. purchases (dashboard match)
                            </td>
                            <td className="px-4 py-2 text-right text-xs font-body text-slate-600 dark:text-slate-400 tabular-nums">
                                {formatINR(totalCharge)}
                            </td>
                        </tr>
                        <tr
                            data-testid="report-pl-net"
                            className={
                                (pl.net_profit || 0) >= 0
                                    ? "bg-emerald-50 dark:bg-emerald-900/20"
                                    : "bg-rose-50 dark:bg-rose-900/20"
                            }
                        >
                            <td className="px-4 py-4">
                                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-600 dark:text-slate-400">
                                    = Net profit
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 font-body">
                                    Income − Operating Expenses − Purchases
                                </div>
                            </td>
                            <td className="px-4 py-4 text-right">
                                <span className="text-2xl font-heading font-bold tabular-nums">
                                    <MoneyCell
                                        value={pl.net_profit}
                                        positive={(pl.net_profit || 0) >= 0}
                                        negative={(pl.net_profit || 0) < 0}
                                    />
                                </span>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </SectionCard>
    );
};

// ----- Cashflow -----
const CashflowSection = ({ cashflow, meta }) => {
    const empty = !cashflow.months || cashflow.months.length === 0;
    return (
        <SectionCard
            title="Cashflow summary"
            subtitle="Inflow, outflow and net across the selected period"
            icon={TrendingUp}
            onExport={() => exportCashflowToCsv(cashflow, meta)}
            testid="report-cashflow-section"
        >
            {empty ? (
                <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No transactions in this period.
                </div>
            ) : (
                <>
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={cashflow.months} margin={{ top: 8, right: 8, left: -8, bottom: 4 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.24)" vertical={false} />
                                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                                <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={shortINR} />
                                <Tooltip
                                    formatter={(v) => formatINR(v)}
                                    contentStyle={{ background: "rgba(15,23,42,0.92)", border: "none", color: "#fff", borderRadius: 8, fontSize: 12 }}
                                />
                                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: "12px", paddingTop: "6px" }} />
                                <Line type="monotone" dataKey="inflow" name="Inflow" stroke="#10B981" strokeWidth={2.5} dot={{ r: 3 }} />
                                <Line type="monotone" dataKey="outflow" name="Outflow" stroke="#F43F5E" strokeWidth={2.5} dot={{ r: 3 }} />
                                <Line type="monotone" dataKey="net" name="Net" stroke="#6366F1" strokeWidth={2.5} strokeDasharray="4 4" dot={{ r: 3 }} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                                <tr>
                                    <th className="text-left px-4 py-2">Month</th>
                                    <th className="text-right px-4 py-2">Inflow</th>
                                    <th className="text-right px-4 py-2">Outflow</th>
                                    <th className="text-right px-4 py-2">Net</th>
                                </tr>
                            </thead>
                            <tbody>
                                {cashflow.months.map((m) => (
                                    <tr key={m.key} className="border-t border-slate-100 dark:border-slate-800">
                                        <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{m.label}</td>
                                        <td className="px-4 py-2 text-right"><MoneyCell value={m.inflow} positive /></td>
                                        <td className="px-4 py-2 text-right"><MoneyCell value={m.outflow} negative /></td>
                                        <td className="px-4 py-2 text-right font-heading font-bold">
                                            <MoneyCell
                                                value={m.net}
                                                positive={m.net >= 0}
                                                negative={m.net < 0}
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 font-heading font-bold">
                                    <td className="px-4 py-2">Total</td>
                                    <td className="px-4 py-2 text-right"><MoneyCell value={cashflow.total_inflow} positive /></td>
                                    <td className="px-4 py-2 text-right"><MoneyCell value={cashflow.total_outflow} negative /></td>
                                    <td className="px-4 py-2 text-right"><MoneyCell value={cashflow.total_net} positive={cashflow.total_net >= 0} negative={cashflow.total_net < 0} /></td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </>
            )}
        </SectionCard>
    );
};

// ----- Category breakdown -----
const CategorySection = ({ pl, meta }) => {
    const expData = pl.expense_by_category || [];
    return (
        <SectionCard
            title="Category breakdown"
            subtitle="Where your money moved this period"
            icon={Layers}
            onExport={() => exportCategoryToCsv(pl, meta)}
            testid="report-category-section"
        >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 mb-2">
                        Expense donut
                    </div>
                    <div className="h-56">
                        {expData.length === 0 ? (
                            <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 font-body">
                                No expenses this period.
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={expData}
                                        dataKey="total"
                                        nameKey="name"
                                        innerRadius={50}
                                        outerRadius={85}
                                        paddingAngle={2}
                                        stroke="none"
                                    >
                                        {expData.map((entry, i) => (
                                            <Cell key={entry.category_id || `nc-${i}`} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip
                                        formatter={(v) => formatINR(v)}
                                        contentStyle={{ background: "rgba(15,23,42,0.92)", border: "none", color: "#fff", borderRadius: 8, fontSize: 12 }}
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </div>
                <div>
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 mb-2">
                        Ranked list
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto scrollbar-thin pr-1">
                        {expData.map((c, i) => {
                            const denom = pl.total_operating_expenses || 0;
                            const pct = denom > 0 ? (c.total / denom) * 100 : 0;
                            return (
                                <div key={c.category_id || `nc-${i}`} className="flex items-center gap-2 text-sm">
                                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                                    <span className="text-slate-700 dark:text-slate-300 truncate flex-1">{c.name}</span>
                                    <span className="text-slate-500 dark:text-slate-500 text-xs tabular-nums w-14 text-right">{pct.toFixed(1)}%</span>
                                    <span className="text-slate-900 dark:text-slate-100 font-heading font-semibold tabular-nums w-24 text-right">
                                        {formatINR(c.total)}
                                    </span>
                                </div>
                            );
                        })}
                        {expData.length === 0 && (
                            <div className="text-sm text-slate-500 dark:text-slate-400">No categories yet.</div>
                        )}
                    </div>
                </div>
            </div>
        </SectionCard>
    );
};

// ----- Vendors -----
const VendorsSection = ({ vendors, meta }) => {
    return (
        <SectionCard
            title="Vendor report"
            subtitle="Top vendors and outstanding payables"
            icon={Store}
            onExport={() => exportVendorsToCsv(vendors, meta)}
            testid="report-vendors-section"
        >
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                        <tr>
                            <th className="text-left px-4 py-2">Vendor</th>
                            <th className="text-right px-4 py-2">Purchases</th>
                            <th className="text-right px-4 py-2">Total</th>
                            <th className="text-right px-4 py-2">Outstanding</th>
                        </tr>
                    </thead>
                    <tbody>
                        {vendors.vendors.map((v) => (
                            <tr key={v.vendor_id || v.name} className="border-t border-slate-100 dark:border-slate-800">
                                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{v.name}</td>
                                <td className="px-4 py-2 text-right text-slate-500 dark:text-slate-400 text-xs">{v.purchase_count}</td>
                                <td className="px-4 py-2 text-right"><MoneyCell value={v.total_purchases} /></td>
                                <td className="px-4 py-2 text-right"><MoneyCell value={v.outstanding} negative={v.outstanding > 0} /></td>
                            </tr>
                        ))}
                        {vendors.vendors.length === 0 && (
                            <tr>
                                <td colSpan={4} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400 text-sm">
                                    No purchases in this period.
                                </td>
                            </tr>
                        )}
                    </tbody>
                    <tfoot>
                        <tr className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 font-heading font-bold">
                            <td className="px-4 py-2" colSpan={3}>Total outstanding payables</td>
                            <td className="px-4 py-2 text-right"><MoneyCell value={vendors.total_outstanding} negative={vendors.total_outstanding > 0} /></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </SectionCard>
    );
};

// ----- Payroll -----
const PayrollSection = ({ payroll, meta }) => (
    <SectionCard
        title="Payroll report"
        subtitle="Salaries paid per month + per employee"
        icon={Users}
        onExport={() => exportPayrollToCsv(payroll, meta)}
        testid="report-payroll-section"
    >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
                <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    By month
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                            <tr>
                                <th className="text-left px-3 py-2">Month</th>
                                <th className="text-right px-3 py-2">Paid</th>
                                <th className="text-right px-3 py-2">Pending</th>
                                <th className="text-right px-3 py-2">Emp</th>
                            </tr>
                        </thead>
                        <tbody>
                            {payroll.months.map((m) => (
                                <tr key={m.key} className="border-t border-slate-100 dark:border-slate-800">
                                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{m.label}</td>
                                    <td className="px-3 py-2 text-right"><MoneyCell value={m.paid} positive /></td>
                                    <td className="px-3 py-2 text-right"><MoneyCell value={m.pending} /></td>
                                    <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400 text-xs">{m.employee_count}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="mt-3 flex items-center gap-4 text-xs">
                    <div className="flex items-center gap-1.5">
                        <span className="text-slate-500 dark:text-slate-400">Total paid:</span>
                        <span className="font-heading font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatINR(payroll.total_paid)}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="text-slate-500 dark:text-slate-400">Pending:</span>
                        <span className="font-heading font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                            {formatINR(payroll.total_pending)}
                        </span>
                    </div>
                </div>
            </div>
            <div>
                <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    By employee
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden max-h-60 overflow-y-auto scrollbar-thin">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold sticky top-0">
                            <tr>
                                <th className="text-left px-3 py-2">Employee</th>
                                <th className="text-right px-3 py-2">Paid</th>
                                <th className="text-right px-3 py-2">Pending</th>
                            </tr>
                        </thead>
                        <tbody>
                            {payroll.employees.map((e) => (
                                <tr key={e.employee_id} className="border-t border-slate-100 dark:border-slate-800">
                                    <td className="px-3 py-2">
                                        <div className="font-body text-slate-800 dark:text-slate-200">{e.name}</div>
                                        <div className="text-[10px] text-slate-500 dark:text-slate-500">{e.designation}</div>
                                    </td>
                                    <td className="px-3 py-2 text-right"><MoneyCell value={e.paid} positive /></td>
                                    <td className="px-3 py-2 text-right"><MoneyCell value={e.pending} /></td>
                                </tr>
                            ))}
                            {payroll.employees.length === 0 && (
                                <tr>
                                    <td colSpan={3} className="px-3 py-4 text-center text-slate-500 dark:text-slate-400 text-xs">
                                        No payroll in period.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </SectionCard>
);

// ----- Loans -----
const LoansSection = ({ loans, meta }) => (
    <SectionCard
        title="Loans report"
        subtitle="Outstanding, interest paid, next EMI due"
        icon={Landmark}
        onExport={() => exportLoansToCsv(loans, meta)}
        testid="report-loans-section"
    >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <div className="rounded-lg border border-rose-100 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-900/10 p-3">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-rose-700 dark:text-rose-400">Taken outstanding</div>
                <div className="font-heading text-lg font-bold text-rose-800 dark:text-rose-300 tabular-nums mt-0.5">
                    {formatINR(loans.total_taken_outstanding)}
                </div>
            </div>
            <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-900/10 p-3">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-emerald-700 dark:text-emerald-400">Given outstanding</div>
                <div className="font-heading text-lg font-bold text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                    {formatINR(loans.total_given_outstanding)}
                </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Interest paid (Taken)</div>
                <div className="font-heading text-lg font-bold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                    {formatINR(loans.total_interest_paid)}
                </div>
            </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                    <tr>
                        <th className="text-left px-3 py-2">Party</th>
                        <th className="text-left px-3 py-2">Type</th>
                        <th className="text-right px-3 py-2">Principal</th>
                        <th className="text-right px-3 py-2">EMI</th>
                        <th className="text-right px-3 py-2">Outstanding</th>
                        <th className="text-right px-3 py-2">Paid</th>
                        <th className="text-left px-3 py-2">Next due</th>
                    </tr>
                </thead>
                <tbody>
                    {loans.loans.map((l) => (
                        <tr key={l.id} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2 font-body text-slate-800 dark:text-slate-200">{l.party_name}</td>
                            <td className="px-3 py-2 text-xs">
                                <span className={"inline-flex rounded-md px-1.5 py-0.5 " + (l.loan_type === "Taken" ? "bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300" : "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300")}>
                                    {l.loan_type}
                                </span>
                            </td>
                            <td className="px-3 py-2 text-right"><MoneyCell value={l.principal} /></td>
                            <td className="px-3 py-2 text-right"><MoneyCell value={l.emi_amount} /></td>
                            <td className="px-3 py-2 text-right"><MoneyCell value={l.outstanding} /></td>
                            <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400 text-xs">{l.paid_count}/{l.paid_count + l.pending_count}</td>
                            <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                                {l.next_due ? l.next_due.due_date : "—"}
                            </td>
                        </tr>
                    ))}
                    {loans.loans.length === 0 && (
                        <tr>
                            <td colSpan={7} className="px-3 py-6 text-center text-slate-500 dark:text-slate-400 text-sm">
                                No loans registered.
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    </SectionCard>
);

// ----- Assets -----
const AssetsSection = ({ assets, meta }) => (
    <SectionCard
        title="Assets report"
        subtitle="Invested vs current book value + sale P&L"
        icon={Package}
        onExport={() => exportAssetsToCsv(assets, meta)}
        testid="report-assets-section"
    >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Invested</div>
                <div className="font-heading text-lg font-bold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                    {formatINR(assets.total_invested)}
                </div>
            </div>
            <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-900/10 p-3">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-emerald-700 dark:text-emerald-400">Book value (in-use)</div>
                <div className="font-heading text-lg font-bold text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                    {formatINR(assets.total_book_value)}
                </div>
            </div>
            <div className={`rounded-lg border p-3 ${(assets.total_sold_gain || 0) >= 0 ? "border-emerald-100 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-900/10" : "border-rose-100 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-900/10"}`}>
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Sale gain / loss</div>
                <div className={`font-heading text-lg font-bold tabular-nums mt-0.5 ${(assets.total_sold_gain || 0) >= 0 ? "text-emerald-800 dark:text-emerald-300" : "text-rose-800 dark:text-rose-300"}`}>
                    {formatINR(assets.total_sold_gain)}
                </div>
            </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                    <tr>
                        <th className="text-left px-3 py-2">Asset</th>
                        <th className="text-left px-3 py-2">Type</th>
                        <th className="text-right px-3 py-2">Cost</th>
                        <th className="text-right px-3 py-2">Book</th>
                        <th className="text-right px-3 py-2">Status</th>
                        <th className="text-right px-3 py-2">G/L</th>
                    </tr>
                </thead>
                <tbody>
                    {assets.assets.map((a) => (
                        <tr key={a.id} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2 font-body text-slate-800 dark:text-slate-200">{a.name}</td>
                            <td className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">{a.asset_type}</td>
                            <td className="px-3 py-2 text-right"><MoneyCell value={a.purchase_cost} /></td>
                            <td className="px-3 py-2 text-right"><MoneyCell value={a.book_value} /></td>
                            <td className="px-3 py-2 text-right">
                                <span className={"inline-flex text-[10px] rounded-md px-1.5 py-0.5 " + (a.status === "Sold" ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400" : "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300")}>
                                    {a.status}
                                </span>
                            </td>
                            <td className="px-3 py-2 text-right">
                                {a.gain_loss != null ? <MoneyCell value={a.gain_loss} positive={a.gain_loss >= 0} negative={a.gain_loss < 0} /> : <span className="text-slate-400">—</span>}
                            </td>
                        </tr>
                    ))}
                    {assets.assets.length === 0 && (
                        <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-slate-500 dark:text-slate-400 text-sm">
                                No assets registered.
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    </SectionCard>
);

// ================ Root ================
export default function Reports() {
    const { companies, activeCompany } = useCompanies();
    const navigate = useNavigate();
    const [scope, setScope] = useState(activeCompany ? "company" : "all");
    const [period, setPeriod] = useState("this_month");
    const [customStart, setCustomStart] = useState("");
    const [customEnd, setCustomEnd] = useState("");
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);

    const load = useCallback(async () => {
        if (scope === "company" && !activeCompany) return;
        setLoading(true);
        try {
            const params = { period, scope };
            if (scope === "company") params.company_id = activeCompany.id;
            if (period === "custom") {
                if (!customStart || !customEnd) {
                    setLoading(false);
                    return;
                }
                params.start_date = customStart;
                params.end_date = customEnd;
            }
            const { data: d } = await api.get("/reports", { params });
            setData(d);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [scope, period, customStart, customEnd, activeCompany]);

    useEffect(() => {
        load();
    }, [load]);

    // Default scope aware of active company
    useEffect(() => {
        if (!activeCompany && scope === "company") setScope("all");
    }, [activeCompany, scope]);

    const meta = data?.meta;
    const canRender = data && !loading;

    const handlePrint = () => window.print();

    return (
        <div className="space-y-6 print:space-y-4" data-testid="reports-page">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 print:hidden">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-300 px-2.5 py-1 rounded-full">
                        <BarChart3 className="h-3 w-3" />
                        Reports
                    </div>
                    <h1 className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                        Financial reports
                    </h1>
                    <p className="mt-1 text-slate-500 dark:text-slate-400 font-body">
                        Statement-style P&L, cashflow, categories, vendors, payroll, loans and assets in one place.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Tabs value={scope} onValueChange={setScope} data-testid="reports-scope-tabs">
                        <TabsList className="bg-slate-100 dark:bg-slate-800 h-10">
                            <TabsTrigger value="company" disabled={!activeCompany} data-testid="reports-scope-company">
                                <Building2 className="h-3.5 w-3.5 mr-1" />
                                {activeCompany ? activeCompany.name.split(" ")[0] : "Active"}
                            </TabsTrigger>
                            <TabsTrigger value="all" data-testid="reports-scope-all">
                                <Layers className="h-3.5 w-3.5 mr-1" />
                                All companies
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                    <Select value={period} onValueChange={setPeriod}>
                        <SelectTrigger
                            data-testid="reports-period-select"
                            className="w-52 h-10 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                        >
                            <Calendar className="h-3.5 w-3.5 mr-1 text-slate-500" />
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-white dark:bg-slate-900">
                            {PERIODS.map((p) => (
                                <SelectItem key={p.value} value={p.value} data-testid={`reports-period-${p.value}`}>
                                    {p.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button
                        variant="outline"
                        onClick={handlePrint}
                        data-testid="reports-print-button"
                        className="border-slate-300 dark:border-slate-700"
                    >
                        <Printer className="h-4 w-4 mr-1.5" />
                        Print / PDF
                    </Button>
                </div>
            </div>

            {period === "custom" && (
                <div className="flex flex-wrap items-end gap-3 print:hidden bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                    <div>
                        <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 mb-1">Start date</div>
                        <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="h-10" data-testid="reports-custom-start" />
                    </div>
                    <div>
                        <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 mb-1">End date</div>
                        <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="h-10" data-testid="reports-custom-end" />
                    </div>
                    <Button onClick={load} data-testid="reports-custom-apply" className="bg-emerald-600 hover:bg-emerald-700 text-white h-10">
                        Apply
                    </Button>
                </div>
            )}

            {/* Print header */}
            {meta && (
                <div className="hidden print:block mb-4">
                    <h1 className="font-heading text-2xl font-bold text-slate-900">FinTrack Pro — Financial report</h1>
                    <div className="text-sm text-slate-600 mt-1">
                        {scope === "company" ? activeCompany?.name : "All companies"} · {meta.label} ({meta.start_date} → {meta.end_date})
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                        Generated: {new Date().toLocaleString("en-IN")}
                    </div>
                </div>
            )}

            {!canRender && (
                <div className="py-24 text-center text-sm text-slate-500 dark:text-slate-400 font-body" data-testid="reports-loading">
                    {loading ? "Building report…" : "Waiting for a period selection."}
                </div>
            )}

            {canRender && (
                <div className="space-y-6 print:space-y-4">
                    <PLSection pl={data.profit_and_loss} meta={meta} />
                    <CashflowSection cashflow={data.cashflow} meta={meta} />
                    <CategorySection pl={data.profit_and_loss} meta={meta} />
                    <VendorsSection vendors={data.vendors} meta={meta} />
                    <PayrollSection payroll={data.payroll} meta={meta} />
                    <LoansSection loans={data.loans} meta={meta} />
                    <AssetsSection assets={data.assets} meta={meta} />
                </div>
            )}

            {companies.length === 0 && (
                <div className="max-w-lg mx-auto py-16 text-center">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-10">
                        <BarChart3 className="h-8 w-8 text-emerald-600 mx-auto mb-3" />
                        <p className="font-heading text-lg font-bold text-slate-900 dark:text-slate-100">No companies yet</p>
                        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 font-body">
                            Add a company to unlock reports.
                        </p>
                        <Button className="mt-4 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => navigate("/companies")} data-testid="reports-add-company">
                            Register company
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
