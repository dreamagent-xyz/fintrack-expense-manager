import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    ShoppingBag,
    Plus,
    Search,
    Filter,
    Pencil,
    Trash2,
    MoreHorizontal,
    Sparkles,
    Users,
    Wallet,
    IndianRupee,
    CreditCard,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "../components/ui/select";
import {
    Table,
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
} from "../components/ui/table";
import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
} from "../components/ui/tabs";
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
import { PurchaseFormDialog } from "../components/PurchaseFormDialog";
import { PurchasePaymentDialog } from "../components/PurchasePaymentDialog";
import { VendorFormDialog } from "../components/VendorFormDialog";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";
import { EmptyState } from "../components/EmptyState";

const ALL = "__all__";
const STATUSES = ["Paid", "Partial", "Unpaid"];

const monthRange = (offset = 0) => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
    const iso = (d) => d.toISOString().slice(0, 10);
    return { from: iso(first), to: iso(last) };
};

const StatusPill = ({ status }) => {
    const map = {
        Paid: "bg-emerald-50 text-emerald-800 border-emerald-100",
        Partial: "bg-amber-50 text-amber-800 border-amber-100",
        Unpaid: "bg-rose-50 text-rose-800 border-rose-100",
    };
    return (
        <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${map[status] || "bg-slate-100 text-slate-700 border-slate-200"}`}
        >
            {status}
        </span>
    );
};

// ------------------------- Purchases tab -------------------------
const PurchasesTab = ({ companyId }) => {
    const [rows, setRows] = useState([]);
    const [vendors, setVendors] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState("");
    const [vendorFilter, setVendorFilter] = useState(ALL);
    const [statusFilter, setStatusFilter] = useState(ALL);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [showRange, setShowRange] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [paymentOpen, setPaymentOpen] = useState(false);
    const [paymentTarget, setPaymentTarget] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        const params = {};
        if (search.trim()) params.search = search.trim();
        if (vendorFilter !== ALL) params.vendor_id = vendorFilter;
        if (statusFilter !== ALL) params.payment_status = statusFilter;
        if (dateFrom) params.date_from = dateFrom;
        if (dateTo) params.date_to = dateTo;
        try {
            const [{ data: p }, { data: v }] = await Promise.all([
                api.get(`/companies/${companyId}/purchases`, { params }),
                api.get(`/companies/${companyId}/vendors`),
            ]);
            setRows(p);
            setVendors(v);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, search, vendorFilter, statusFilter, dateFrom, dateTo]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const stats = useMemo(() => {
        const cur = monthRange(0);
        const monthTotal = rows
            .filter((r) => r.date >= cur.from && r.date <= cur.to)
            .reduce((s, r) => s + Number(r.total || 0), 0);
        const outstanding = rows.reduce(
            (s, r) => s + Number(r.outstanding || 0),
            0,
        );
        const outstandingCount = rows.filter(
            (r) => Number(r.outstanding) > 0,
        ).length;
        const filteredTotal = rows.reduce((s, r) => s + Number(r.total || 0), 0);
        return { monthTotal, outstanding, outstandingCount, filteredTotal };
    }, [rows]);

    const doDelete = async () => {
        if (!confirmDelete) return;
        try {
            await api.delete(`/purchases/${confirmDelete.id}`);
            toast.success("Purchase deleted");
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const clearFilters = () => {
        setSearch("");
        setVendorFilter(ALL);
        setStatusFilter(ALL);
        setDateFrom("");
        setDateTo("");
    };

    return (
        <div className="space-y-6" data-testid="purchases-tab">
            <SummaryStrip>
                <SummaryCard
                    label="This month"
                    testid="purchases-summary-month"
                    value={formatINR(stats.monthTotal)}
                    icon={ShoppingBag}
                    accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                />
                <SummaryCard
                    label="Outstanding"
                    testid="purchases-summary-outstanding"
                    value={formatINR(stats.outstanding)}
                    icon={Wallet}
                    accent={{ bg: "#FEF2F2", text: "#B91C1C" }}
                    hint={`${stats.outstandingCount} unpaid / partial`}
                />
                <SummaryCard
                    label="Filtered total"
                    testid="purchases-summary-filtered"
                    value={formatINR(stats.filteredTotal)}
                    icon={IndianRupee}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                    hint={`${rows.length} entr${rows.length === 1 ? "y" : "ies"}`}
                />
                <SummaryCard
                    label="Active vendors"
                    testid="purchases-summary-vendors"
                    value={vendors.length}
                    icon={Users}
                    accent={{ bg: "#F5F3FF", text: "#6D28D9" }}
                />
            </SummaryStrip>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex flex-wrap gap-2 items-center bg-white border border-slate-200 rounded-2xl px-3 py-2 shadow-card flex-1">
                    <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <Input
                            data-testid="purchases-search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search items…"
                            className="pl-8 h-9 bg-slate-50 border-slate-200"
                        />
                    </div>
                    <Select value={vendorFilter} onValueChange={setVendorFilter}>
                        <SelectTrigger
                            data-testid="purchases-filter-vendor"
                            className="h-9 w-[170px] bg-slate-50 border-slate-200"
                        >
                            <SelectValue placeholder="All vendors" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value={ALL}>All vendors</SelectItem>
                            {vendors.map((v) => (
                                <SelectItem key={v.id} value={v.id}>
                                    {v.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger
                            data-testid="purchases-filter-status"
                            className="h-9 w-[130px] bg-slate-50 border-slate-200"
                        >
                            <SelectValue placeholder="Any status" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value={ALL}>Any status</SelectItem>
                            {STATUSES.map((s) => (
                                <SelectItem key={s} value={s}>
                                    {s}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-9 border-slate-200"
                        onClick={() => setShowRange((v) => !v)}
                        data-testid="purchases-toggle-range"
                    >
                        <Filter className="h-4 w-4 mr-1.5" />
                        Date range
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 text-slate-500"
                        onClick={clearFilters}
                        data-testid="purchases-reset-filters"
                    >
                        Reset
                    </Button>
                </div>
                <Button
                    onClick={() => {
                        setEditing(null);
                        setFormOpen(true);
                    }}
                    data-testid="purchases-add-button"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald whitespace-nowrap"
                >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Add purchase
                </Button>
            </div>
            {showRange && (
                <div className="grid grid-cols-2 gap-3 max-w-lg">
                    <Input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                        data-testid="purchases-date-from"
                    />
                    <Input
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        data-testid="purchases-date-to"
                    />
                </div>
            )}

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="purchases-table-container"
            >
                {loading && rows.length === 0 && (
                    <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">
                        Loading…
                    </div>
                )}
                {!loading && rows.length === 0 && (
                    <EmptyState
                        icon={ShoppingBag}
                        title="No purchases match"
                        description="Record purchases against vendors and track outstanding payments."
                        actionLabel="Add purchase"
                        onAction={() => {
                            setEditing(null);
                            setFormOpen(true);
                        }}
                        testid="purchases-empty"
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
                                    Item
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">
                                    Vendor
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden lg:table-cell text-right">
                                    Qty × Unit
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">
                                    Total
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right hidden md:table-cell">
                                    Outstanding
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                    Status
                                </TableHead>
                                <TableHead className="w-10" />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((r) => (
                                <TableRow
                                    key={r.id}
                                    data-testid={`purchase-row-${r.id}`}
                                    className="hover:bg-slate-50/70 transition-colors"
                                >
                                    <TableCell className="text-sm text-slate-600 font-body tabular-nums whitespace-nowrap">
                                        {formatDate(r.date)}
                                    </TableCell>
                                    <TableCell className="py-3">
                                        <div className="font-heading text-sm font-semibold text-slate-900">
                                            {r.item}
                                        </div>
                                        {r.project_name && (
                                            <div className="text-[11px] text-slate-500 font-body">
                                                proj: {r.project_name}
                                            </div>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-700 font-body hidden md:table-cell">
                                        {r.vendor_name || "—"}
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-600 font-body hidden lg:table-cell text-right tabular-nums">
                                        {Number(r.quantity)} × {formatINR(r.unit_price)}
                                    </TableCell>
                                    <TableCell className="text-right font-heading text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                        {formatINR(r.total)}
                                    </TableCell>
                                    <TableCell className="text-right text-sm font-body tabular-nums hidden md:table-cell">
                                        {r.outstanding > 0 ? (
                                            <span className="text-rose-600 font-semibold">
                                                {formatINR(r.outstanding)}
                                            </span>
                                        ) : (
                                            <span className="text-slate-400">—</span>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <StatusPill status={r.payment_status} />
                                    </TableCell>
                                    <TableCell>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button
                                                    type="button"
                                                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                    data-testid={`purchase-actions-${r.id}`}
                                                    aria-label="Row actions"
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="bg-white">
                                                <DropdownMenuItem
                                                    onSelect={() => {
                                                        setPaymentTarget(r);
                                                        setPaymentOpen(true);
                                                    }}
                                                    data-testid={`purchase-payment-${r.id}`}
                                                >
                                                    <CreditCard className="h-4 w-4 mr-2" /> Update payment
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    onSelect={() => {
                                                        setEditing(r);
                                                        setFormOpen(true);
                                                    }}
                                                    data-testid={`purchase-edit-${r.id}`}
                                                >
                                                    <Pencil className="h-4 w-4 mr-2" /> Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    className="text-rose-600 focus:text-rose-700"
                                                    onSelect={() => setConfirmDelete(r)}
                                                    data-testid={`purchase-delete-${r.id}`}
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

            <PurchaseFormDialog
                open={formOpen}
                onOpenChange={setFormOpen}
                companyId={companyId}
                editing={editing}
                onSaved={fetchAll}
            />
            <PurchasePaymentDialog
                open={paymentOpen}
                onOpenChange={setPaymentOpen}
                purchase={paymentTarget}
                onSaved={fetchAll}
            />

            <AlertDialog
                open={!!confirmDelete}
                onOpenChange={(v) => !v && setConfirmDelete(null)}
            >
                <AlertDialogContent
                    className="bg-white"
                    data-testid="purchase-delete-dialog"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete this purchase?</AlertDialogTitle>
                        <AlertDialogDescription>
                            &quot;{confirmDelete?.item}&quot; · {formatINR(confirmDelete?.total || 0)} will be removed.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel data-testid="purchase-delete-cancel">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                doDelete();
                            }}
                            data-testid="purchase-delete-confirm"
                            className="bg-rose-600 hover:bg-rose-700 text-white"
                        >
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};

// ------------------------- Vendors tab -------------------------
const VendorsTab = ({ companyId }) => {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [summaries, setSummaries] = useState({}); // vendor_id -> summary

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const { data } = await api.get(`/companies/${companyId}/vendors`, {
                params: search.trim() ? { search: search.trim() } : {},
            });
            setRows(data);
            const results = await Promise.all(
                data.map((v) =>
                    api
                        .get(`/vendors/${v.id}/summary`)
                        .then((r) => [v.id, r.data])
                        .catch(() => [v.id, null]),
                ),
            );
            setSummaries(Object.fromEntries(results));
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, search]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const doDelete = async () => {
        if (!confirmDelete) return;
        try {
            await api.delete(`/vendors/${confirmDelete.id}`);
            toast.success("Vendor deleted");
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <div className="space-y-4" data-testid="vendors-tab">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <Input
                        data-testid="vendors-search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search vendors…"
                        className="pl-8 h-10 bg-white border-slate-200"
                    />
                </div>
                <Button
                    onClick={() => {
                        setEditing(null);
                        setFormOpen(true);
                    }}
                    data-testid="vendors-add-button"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald whitespace-nowrap"
                >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Add vendor
                </Button>
            </div>

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="vendors-table-container"
            >
                {loading && rows.length === 0 && (
                    <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">
                        Loading…
                    </div>
                )}
                {!loading && rows.length === 0 && (
                    <EmptyState
                        icon={Users}
                        title="No vendors yet"
                        description="Add your regular suppliers so their purchases and outstanding payments roll up automatically."
                        actionLabel="Add vendor"
                        onAction={() => {
                            setEditing(null);
                            setFormOpen(true);
                        }}
                        testid="vendors-empty"
                    />
                )}
                {rows.length > 0 && (
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                    Vendor
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">
                                    Contact
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden lg:table-cell">
                                    GSTIN
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">
                                    Purchased
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right hidden md:table-cell">
                                    Outstanding
                                </TableHead>
                                <TableHead className="w-10" />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((v) => {
                                const s = summaries[v.id];
                                return (
                                    <TableRow
                                        key={v.id}
                                        data-testid={`vendor-row-${v.id}`}
                                        className="hover:bg-slate-50/70"
                                    >
                                        <TableCell className="py-3">
                                            <div className="font-heading text-sm font-semibold text-slate-900">
                                                {v.name}
                                            </div>
                                            {v.address && (
                                                <div className="text-[11px] text-slate-500 font-body truncate max-w-[220px]">
                                                    {v.address}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="hidden md:table-cell text-sm font-body text-slate-600">
                                            <div>{v.phone || "—"}</div>
                                            {v.email && (
                                                <div className="text-[11px] text-slate-500">
                                                    {v.email}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="hidden lg:table-cell text-sm font-body text-slate-600 tabular-nums">
                                            {v.gstin || "—"}
                                        </TableCell>
                                        <TableCell className="text-right font-heading text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                            {s ? formatINR(s.total_purchases) : "—"}
                                            {s && (
                                                <div className="text-[10px] text-slate-500 font-body">
                                                    {s.purchase_count} entries
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right text-sm font-body tabular-nums hidden md:table-cell">
                                            {s && s.outstanding > 0 ? (
                                                <span className="text-rose-600 font-semibold">
                                                    {formatINR(s.outstanding)}
                                                </span>
                                            ) : (
                                                <span className="text-slate-400">—</span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <button
                                                        type="button"
                                                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                        data-testid={`vendor-actions-${v.id}`}
                                                        aria-label="Vendor actions"
                                                    >
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end" className="bg-white">
                                                    <DropdownMenuItem
                                                        onSelect={() => {
                                                            setEditing(v);
                                                            setFormOpen(true);
                                                        }}
                                                        data-testid={`vendor-edit-${v.id}`}
                                                    >
                                                        <Pencil className="h-4 w-4 mr-2" /> Edit
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem
                                                        className="text-rose-600 focus:text-rose-700"
                                                        onSelect={() => setConfirmDelete(v)}
                                                        data-testid={`vendor-delete-${v.id}`}
                                                    >
                                                        <Trash2 className="h-4 w-4 mr-2" /> Delete
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </div>

            <VendorFormDialog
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
                    data-testid="vendor-delete-dialog"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete this vendor?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Purchases will keep &quot;{confirmDelete?.name}&quot; as a
                            free-text snapshot but will no longer link to this vendor
                            record.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel data-testid="vendor-delete-cancel">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                doDelete();
                            }}
                            data-testid="vendor-delete-confirm"
                            className="bg-rose-600 hover:bg-rose-700 text-white"
                        >
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};

export default function Purchases() {
    const { activeCompany } = useCompanies();
    const [tab, setTab] = useState("purchases");
    return (
        <NoCompanyGuard testid="no-company-purchases">
            <div className="space-y-6" data-testid="purchases-page">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                        <Sparkles className="h-3 w-3" />
                        {activeCompany?.name}
                    </div>
                    <h1
                        data-testid="purchases-title"
                        className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                    >
                        Purchases & Vendors
                    </h1>
                    <p className="mt-1 text-slate-500 font-body">
                        Track goods you buy and who you owe.
                    </p>
                </div>

                <Tabs value={tab} onValueChange={setTab}>
                    <TabsList
                        className="grid grid-cols-2 max-w-xs bg-slate-100"
                        data-testid="purchases-vendors-tabs"
                    >
                        <TabsTrigger value="purchases" data-testid="tab-purchases">
                            Purchases
                        </TabsTrigger>
                        <TabsTrigger value="vendors" data-testid="tab-vendors">
                            Vendors
                        </TabsTrigger>
                    </TabsList>
                    <TabsContent value="purchases" className="mt-6">
                        <PurchasesTab companyId={activeCompany?.id} />
                    </TabsContent>
                    <TabsContent value="vendors" className="mt-6">
                        <VendorsTab companyId={activeCompany?.id} />
                    </TabsContent>
                </Tabs>
            </div>
        </NoCompanyGuard>
    );
}
