import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
    TrendingDown,
    TrendingUp,
    Plus,
    Download,
    Search,
    Pencil,
    Trash2,
    MoreHorizontal,
    Filter,
    Sparkles,
    ArrowUpRight,
    ArrowDownRight,
} from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "./ui/select";
import {
    Table,
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
} from "./ui/table";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from "./ui/dropdown-menu";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "./ui/alert-dialog";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR, formatDate } from "../lib/format";
import { downloadCSV } from "../lib/csv";
import { NoCompanyGuard } from "./NoCompanyGuard";
import { useCompanies } from "../context/CompanyContext";
import { TransactionFormDialog } from "./TransactionFormDialog";
import { CategoryManagerDialog } from "./CategoryManagerDialog";
import { SummaryCard, SummaryStrip } from "./SummaryStrip";
import { EmptyState } from "./EmptyState";

const PAYMENT_METHODS = ["Cash", "UPI", "Bank Transfer", "Card", "Cheque"];
const UNCAT_KEY = "uncategorized";
const ALL = "__all__";

const monthRange = (offset = 0) => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + offset;
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);
    const iso = (d) => d.toISOString().slice(0, 10);
    return { from: iso(first), to: iso(last) };
};

export const TransactionListPage = ({ kind }) => {
    const isExpense = kind === "expense";
    const collection = isExpense ? "expenses" : "incomes";
    const { activeCompany } = useCompanies();
    const companyId = activeCompany?.id;

    const [rows, setRows] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(false);

    // Filters
    const [search, setSearch] = useState("");
    const [categoryId, setCategoryId] = useState(ALL);
    const [paymentMethod, setPaymentMethod] = useState(ALL);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [categoriesDialogOpen, setCategoriesDialogOpen] = useState(false);

    const buildQuery = useCallback(() => {
        const params = {};
        if (search.trim()) params.search = search.trim();
        if (categoryId !== ALL) params.category_id = categoryId || UNCAT_KEY;
        if (paymentMethod !== ALL) params.payment_method = paymentMethod;
        if (dateFrom) params.date_from = dateFrom;
        if (dateTo) params.date_to = dateTo;
        return params;
    }, [search, categoryId, paymentMethod, dateFrom, dateTo]);

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const [{ data: txns }, { data: cats }] = await Promise.all([
                api.get(`/companies/${companyId}/${collection}`, {
                    params: buildQuery(),
                }),
                api.get(`/companies/${companyId}/categories?type=${kind}`),
            ]);
            setRows(txns);
            setCategories(cats);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, buildQuery, collection, kind]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    // ---- Summary stats ----
    const stats = useMemo(() => {
        const cur = monthRange(0);
        const prev = monthRange(-1);
        const sumBetween = (from, to) =>
            rows
                .filter((r) => r.date >= from && r.date <= to)
                .reduce((s, r) => s + Number(r.amount || 0), 0);
        const curTotal = sumBetween(cur.from, cur.to);
        const prevTotal = sumBetween(prev.from, prev.to);
        const pctChange =
            prevTotal <= 0
                ? null
                : ((curTotal - prevTotal) / prevTotal) * 100;
        // Top category (current month)
        const catSum = {};
        for (const r of rows.filter((x) => x.date >= cur.from && x.date <= cur.to)) {
            const key = r.category_name || "Uncategorized";
            catSum[key] = (catSum[key] || 0) + Number(r.amount || 0);
        }
        const top = Object.entries(catSum).sort((a, b) => b[1] - a[1])[0];
        return {
            thisMonth: curTotal,
            lastMonth: prevTotal,
            pctChange,
            topCategory: top ? { name: top[0], amount: top[1] } : null,
            visibleTotal: rows.reduce((s, r) => s + Number(r.amount || 0), 0),
        };
    }, [rows]);

    const exportCSV = () => {
        const header = [
            "Date",
            "Title",
            "Category",
            "Amount (₹)",
            "Payment method",
            isExpense ? "Vendor" : "Customer",
            "Project",
            "GST (₹)",
            isExpense ? "Bill #" : "Invoice #",
            "Notes",
        ];
        const body = rows.map((r) => [
            r.date,
            r.title,
            r.category_name || "Uncategorized",
            Number(r.amount || 0).toFixed(2),
            r.payment_method,
            r.counterparty || "",
            r.project_name || "",
            r.gst_amount != null ? Number(r.gst_amount).toFixed(2) : "",
            r.reference || "",
            r.notes || "",
        ]);
        downloadCSV([header, ...body], `${collection}-${new Date().toISOString().slice(0, 10)}.csv`);
        toast.success(`${rows.length} rows exported`);
    };

    const openCreate = () => {
        setEditing(null);
        setDialogOpen(true);
    };
    const openEdit = (r) => {
        setEditing(r);
        setDialogOpen(true);
    };

    const doDelete = async () => {
        if (!confirmDelete) return;
        try {
            await api.delete(`/${collection}/${confirmDelete.id}`);
            toast.success(`${isExpense ? "Expense" : "Income"} deleted`);
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const clearFilters = () => {
        setSearch("");
        setCategoryId(ALL);
        setPaymentMethod(ALL);
        setDateFrom("");
        setDateTo("");
    };

    const AccentIcon = isExpense ? TrendingDown : TrendingUp;
    const label = isExpense ? "Expenses" : "Income & Sales";
    const accent = isExpense
        ? { bg: "#FEF2F2", text: "#B91C1C" }
        : { bg: "#ECFDF5", text: "#047857" };

    return (
        <NoCompanyGuard testid={`no-company-${kind}`}>
            <div className="space-y-6" data-testid={`${kind}-page`}>
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                            <Sparkles className="h-3 w-3" />
                            {activeCompany?.name}
                        </div>
                        <h1
                            data-testid={`${kind}-title`}
                            className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                        >
                            {label}
                        </h1>
                        <p className="mt-1 text-slate-500 font-body">
                            {isExpense
                                ? "Log outgoing money and see where it went."
                                : "Track every rupee that comes in."}
                        </p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                        <Button
                            onClick={exportCSV}
                            variant="outline"
                            data-testid={`${kind}-export-csv`}
                            disabled={rows.length === 0}
                            className="border-slate-300"
                        >
                            <Download className="h-4 w-4 mr-1.5" />
                            Export CSV
                        </Button>
                        <Button
                            onClick={openCreate}
                            data-testid={`${kind}-add-button`}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald active:scale-[0.98]"
                        >
                            <Plus className="h-4 w-4 mr-1.5" />
                            Add {isExpense ? "expense" : "income"}
                        </Button>
                    </div>
                </div>

                <SummaryStrip>
                    <SummaryCard
                        label="This month"
                        testid={`${kind}-summary-this-month`}
                        value={formatINR(stats.thisMonth)}
                        icon={AccentIcon}
                        accent={accent}
                        trend={stats.pctChange}
                        hint={stats.pctChange !== null ? "vs last month" : "no prior data"}
                    />
                    <SummaryCard
                        label="Last month"
                        testid={`${kind}-summary-last-month`}
                        value={formatINR(stats.lastMonth)}
                        icon={isExpense ? ArrowDownRight : ArrowUpRight}
                        accent={{ bg: "#F1F5F9", text: "#475569" }}
                    />
                    <SummaryCard
                        label="Filtered total"
                        testid={`${kind}-summary-filtered`}
                        value={formatINR(stats.visibleTotal)}
                        icon={Filter}
                        accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                        hint={`${rows.length} entr${rows.length === 1 ? "y" : "ies"}`}
                    />
                    <SummaryCard
                        label="Top category (month)"
                        testid={`${kind}-summary-top-cat`}
                        value={
                            stats.topCategory
                                ? formatINR(stats.topCategory.amount)
                                : "—"
                        }
                        icon={Sparkles}
                        accent={{ bg: "#FDF4FF", text: "#86198F" }}
                        hint={stats.topCategory?.name || "no data yet"}
                    />
                </SummaryStrip>

                {/* Filters */}
                <div className="bg-white border border-slate-200 rounded-2xl shadow-card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[220px]">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                            <Input
                                data-testid={`${kind}-search-input`}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={`Search ${kind}s by title…`}
                                className="pl-8 h-10 bg-slate-50 border-slate-200"
                            />
                        </div>
                        <Select value={categoryId} onValueChange={setCategoryId}>
                            <SelectTrigger
                                data-testid={`${kind}-filter-category`}
                                className="h-10 w-[180px] bg-slate-50 border-slate-200"
                            >
                                <SelectValue placeholder="All categories" />
                            </SelectTrigger>
                            <SelectContent className="bg-white max-h-64">
                                <SelectItem value={ALL}>All categories</SelectItem>
                                <SelectItem value={UNCAT_KEY}>Uncategorized</SelectItem>
                                {categories.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                        {c.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                            <SelectTrigger
                                data-testid={`${kind}-filter-payment`}
                                className="h-10 w-[150px] bg-slate-50 border-slate-200"
                            >
                                <SelectValue placeholder="Any method" />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                <SelectItem value={ALL}>Any method</SelectItem>
                                {PAYMENT_METHODS.map((m) => (
                                    <SelectItem key={m} value={m}>
                                        {m}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setFiltersOpen((v) => !v)}
                            data-testid={`${kind}-toggle-date-filter`}
                            className="h-10 border-slate-200"
                            size="sm"
                        >
                            <Filter className="h-4 w-4 mr-1.5" />
                            Date range
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={clearFilters}
                            data-testid={`${kind}-clear-filters`}
                            className="h-10 text-slate-500"
                            size="sm"
                        >
                            Reset
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCategoriesDialogOpen(true)}
                            data-testid={`${kind}-manage-cats-btn`}
                            className="h-10 text-emerald-700 ml-auto"
                        >
                            Manage categories
                        </Button>
                    </div>
                    {filtersOpen && (
                        <div className="grid grid-cols-2 gap-3 mt-3">
                            <div>
                                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-medium mb-1">
                                    From
                                </div>
                                <Input
                                    data-testid={`${kind}-date-from`}
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) => setDateFrom(e.target.value)}
                                    className="h-10"
                                />
                            </div>
                            <div>
                                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-medium mb-1">
                                    To
                                </div>
                                <Input
                                    data-testid={`${kind}-date-to`}
                                    type="date"
                                    value={dateTo}
                                    onChange={(e) => setDateTo(e.target.value)}
                                    className="h-10"
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* Table */}
                <div
                    className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                    data-testid={`${kind}-table-container`}
                >
                    {loading && rows.length === 0 && (
                        <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">
                            Loading…
                        </div>
                    )}
                    {!loading && rows.length === 0 && (
                        <EmptyState
                            icon={AccentIcon}
                            title={`No ${kind}s match`}
                            description={
                                isExpense
                                    ? "Log your first expense to start tracking outflows."
                                    : "Record your first income entry to start tracking revenue."
                            }
                            actionLabel={`Add ${kind}`}
                            onAction={openCreate}
                            testid={`${kind}-empty`}
                        />
                    )}
                    {rows.length > 0 && (
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                        Date
                                    </TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                        Title
                                    </TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">
                                        Category
                                    </TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden lg:table-cell">
                                        Method
                                    </TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden xl:table-cell">
                                        Project
                                    </TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">
                                        Amount
                                    </TableHead>
                                    <TableHead className="w-10" />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((r) => (
                                    <TableRow
                                        key={r.id}
                                        data-testid={`${kind}-row-${r.id}`}
                                        className="hover:bg-slate-50/70 transition-colors"
                                    >
                                        <TableCell className="text-sm text-slate-600 font-body tabular-nums whitespace-nowrap">
                                            {formatDate(r.date)}
                                        </TableCell>
                                        <TableCell className="py-3">
                                            <div className="font-heading text-sm font-semibold text-slate-900">
                                                {r.title}
                                            </div>
                                            {r.counterparty && (
                                                <div className="text-[11px] text-slate-500 font-body">
                                                    {isExpense ? "→" : "←"} {r.counterparty}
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
                                        </TableCell>
                                        <TableCell className="text-sm text-slate-600 font-body hidden lg:table-cell">
                                            {r.payment_method}
                                        </TableCell>
                                        <TableCell className="text-sm text-slate-600 font-body hidden xl:table-cell">
                                            {r.project_name || "—"}
                                        </TableCell>
                                        <TableCell className="text-right font-heading text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                            {formatINR(r.amount)}
                                        </TableCell>
                                        <TableCell>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <button
                                                        type="button"
                                                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                        data-testid={`${kind}-actions-${r.id}`}
                                                        aria-label="Row actions"
                                                    >
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end" className="bg-white">
                                                    <DropdownMenuItem
                                                        onSelect={() => openEdit(r)}
                                                        data-testid={`${kind}-edit-${r.id}`}
                                                    >
                                                        <Pencil className="h-4 w-4 mr-2" /> Edit
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem
                                                        className="text-rose-600 focus:text-rose-700"
                                                        onSelect={() => setConfirmDelete(r)}
                                                        data-testid={`${kind}-delete-${r.id}`}
                                                    >
                                                        <Trash2 className="h-4 w-4 mr-2" /> Delete
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>

                <TransactionFormDialog
                    open={dialogOpen}
                    onOpenChange={setDialogOpen}
                    kind={kind}
                    companyId={companyId}
                    editing={editing}
                    onSaved={fetchAll}
                    onManageCategories={() => {
                        setDialogOpen(false);
                        setCategoriesDialogOpen(true);
                    }}
                />

                <CategoryManagerDialog
                    open={categoriesDialogOpen}
                    onOpenChange={setCategoriesDialogOpen}
                    companyId={companyId}
                    initialType={kind}
                    onChanged={fetchAll}
                />

                <AlertDialog
                    open={!!confirmDelete}
                    onOpenChange={(v) => !v && setConfirmDelete(null)}
                >
                    <AlertDialogContent
                        className="bg-white"
                        data-testid={`${kind}-delete-dialog`}
                    >
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete this {kind}?</AlertDialogTitle>
                            <AlertDialogDescription>
                                &quot;{confirmDelete?.title}&quot; ·{" "}
                                {formatINR(confirmDelete?.amount || 0)} will be
                                removed. This cannot be undone.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel data-testid={`${kind}-delete-cancel`}>
                                Cancel
                            </AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => {
                                    e.preventDefault();
                                    doDelete();
                                }}
                                data-testid={`${kind}-delete-confirm`}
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
};
