import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    Building,
    Plus,
    Pencil,
    Trash2,
    MoreHorizontal,
    Sparkles,
    Wallet,
    TrendingUp,
    Package,
    Tag,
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
    Table,
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
} from "../components/ui/table";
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
import {
    AssetFormDialog,
    SellAssetDialog,
} from "../components/AssetDialogs";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";
import { EmptyState } from "../components/EmptyState";

const ALL = "__all__";
const TYPES = ["Property", "Vehicle", "Machinery", "Equipment", "Furniture", "Electronics", "Other"];

const StatusPill = ({ status }) => {
    const map = {
        "In Use": "bg-emerald-50 text-emerald-800 border-emerald-100",
        Sold: "bg-slate-100 text-slate-600 border-slate-200",
        Disposed: "bg-rose-50 text-rose-800 border-rose-100",
    };
    return (
        <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${map[status] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
            {status}
        </span>
    );
};

export default function Assets() {
    const { activeCompany } = useCompanies();
    const [rows, setRows] = useState([]);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(false);
    const [typeFilter, setTypeFilter] = useState(ALL);
    const [statusFilter, setStatusFilter] = useState(ALL);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [sellDialog, setSellDialog] = useState({ open: false, asset: null });
    const [confirmDelete, setConfirmDelete] = useState(null);

    const companyId = activeCompany?.id;

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const params = {};
            if (typeFilter !== ALL) params.asset_type = typeFilter;
            if (statusFilter !== ALL) params.status = statusFilter;
            const [{ data }, { data: s }] = await Promise.all([
                api.get(`/companies/${companyId}/assets`, { params }),
                api.get(`/companies/${companyId}/assets/summary`),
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
            await api.delete(`/assets/${confirmDelete.id}`);
            toast.success("Asset removed");
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <NoCompanyGuard testid="no-company-assets">
            <div className="space-y-6" data-testid="assets-page">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                            <Sparkles className="h-3 w-3" />
                            {activeCompany?.name}
                        </div>
                        <h1 data-testid="assets-title" className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                            Assets & Property
                        </h1>
                        <p className="mt-1 text-slate-500 font-body">
                            Fixed asset register with depreciation and sale P&L.
                        </p>
                    </div>
                    <Button
                        onClick={() => { setEditing(null); setFormOpen(true); }}
                        data-testid="assets-add-button"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald"
                    >
                        <Plus className="h-4 w-4 mr-1.5" />
                        Register asset
                    </Button>
                </div>

                <SummaryStrip>
                    <SummaryCard
                        label="Total value (in-use)"
                        testid="assets-kpi-value"
                        value={loading ? "—" : formatINR(summary?.total_value || 0)}
                        icon={Wallet}
                        accent={{ bg: "#ECFDF5", text: "#047857" }}
                        hint={`${summary?.count_in_use || 0} in use`}
                    />
                    <SummaryCard
                        label="Total invested"
                        testid="assets-kpi-invested"
                        value={loading ? "—" : formatINR(summary?.total_invested || 0)}
                        icon={Package}
                        accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                        hint="lifetime cost"
                    />
                    <SummaryCard
                        label="Sale gain / loss"
                        testid="assets-kpi-gain"
                        value={loading ? "—" : formatINR(summary?.sold_gain_loss || 0)}
                        icon={TrendingUp}
                        accent={{
                            bg: (summary?.sold_gain_loss || 0) >= 0 ? "#F0FDFA" : "#FFF1F2",
                            text: (summary?.sold_gain_loss || 0) >= 0 ? "#0F766E" : "#BE123C",
                        }}
                        hint={`${summary?.count_sold || 0} sold`}
                    />
                    <SummaryCard
                        label="Types tracked"
                        testid="assets-kpi-types"
                        value={loading ? "—" : Object.keys(summary?.by_type || {}).length}
                        icon={Tag}
                        accent={{ bg: "#FDF4FF", text: "#86198F" }}
                    />
                </SummaryStrip>

                <div className="flex flex-wrap gap-2 items-center">
                    <Select value={typeFilter} onValueChange={setTypeFilter}>
                        <SelectTrigger data-testid="assets-filter-type" className="h-10 w-[160px] bg-white border-slate-200">
                            <SelectValue placeholder="All types" />
                        </SelectTrigger>
                        <SelectContent className="bg-white max-h-64">
                            <SelectItem value={ALL}>All types</SelectItem>
                            {TYPES.map((t) => (
                                <SelectItem key={t} value={t}>{t}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger data-testid="assets-filter-status" className="h-10 w-[160px] bg-white border-slate-200">
                            <SelectValue placeholder="Any status" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value={ALL}>Any status</SelectItem>
                            <SelectItem value="In Use">In Use</SelectItem>
                            <SelectItem value="Sold">Sold</SelectItem>
                            <SelectItem value="Disposed">Disposed</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden" data-testid="assets-table-container">
                    {loading && rows.length === 0 && (
                        <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
                    )}
                    {!loading && rows.length === 0 && (
                        <EmptyState
                            icon={Building}
                            title="No assets registered"
                            description="Track properties, vehicles, machinery and other fixed assets here."
                            actionLabel="Register asset"
                            onAction={() => { setEditing(null); setFormOpen(true); }}
                            testid="assets-empty"
                        />
                    )}
                    {rows.length > 0 && (
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Asset</TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">Type</TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden lg:table-cell">Purchased</TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">Cost</TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right hidden md:table-cell">Current value</TableHead>
                                    <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Status</TableHead>
                                    <TableHead className="w-10" />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((a) => (
                                    <TableRow key={a.id} data-testid={`asset-row-${a.id}`} className="hover:bg-slate-50/70">
                                        <TableCell className="py-3">
                                            <div className="font-heading text-sm font-semibold text-slate-900">{a.name}</div>
                                            {a.location && <div className="text-[11px] text-slate-500 font-body">{a.location}</div>}
                                        </TableCell>
                                        <TableCell className="text-sm text-slate-600 font-body hidden md:table-cell">{a.asset_type}</TableCell>
                                        <TableCell className="text-sm text-slate-500 font-body hidden lg:table-cell tabular-nums">{formatDate(a.purchase_date)}</TableCell>
                                        <TableCell className="text-right font-body text-sm text-slate-700 tabular-nums whitespace-nowrap">{formatINR(a.purchase_cost)}</TableCell>
                                        <TableCell className="text-right hidden md:table-cell">
                                            {a.status === "Sold" ? (
                                                <div className="text-sm">
                                                    <div className="font-heading font-bold text-slate-900 tabular-nums">
                                                        {formatINR(a.sale_price)}
                                                    </div>
                                                    <div className={`text-[11px] font-body tabular-nums ${a.gain_loss >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                                        {a.gain_loss >= 0 ? "+" : ""}{formatINR(a.gain_loss || 0)}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="font-heading text-sm font-bold text-slate-900 tabular-nums">
                                                    {formatINR(a.current_value)}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell><StatusPill status={a.status} /></TableCell>
                                        <TableCell>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <button
                                                        type="button"
                                                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                        data-testid={`asset-actions-${a.id}`}
                                                        aria-label="Row actions"
                                                    >
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end" className="bg-white">
                                                    <DropdownMenuItem
                                                        onSelect={() => { setEditing(a); setFormOpen(true); }}
                                                        data-testid={`asset-edit-${a.id}`}
                                                    >
                                                        <Pencil className="h-4 w-4 mr-2" /> Edit
                                                    </DropdownMenuItem>
                                                    {a.status !== "Sold" && (
                                                        <DropdownMenuItem
                                                            onSelect={() => setSellDialog({ open: true, asset: a })}
                                                            data-testid={`asset-sell-${a.id}`}
                                                        >
                                                            <TrendingUp className="h-4 w-4 mr-2" /> Mark sold
                                                        </DropdownMenuItem>
                                                    )}
                                                    <DropdownMenuItem
                                                        className="text-rose-600 focus:text-rose-700"
                                                        onSelect={() => setConfirmDelete(a)}
                                                        data-testid={`asset-delete-${a.id}`}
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

                <AssetFormDialog
                    open={formOpen}
                    onOpenChange={setFormOpen}
                    companyId={companyId}
                    editing={editing}
                    onSaved={fetchAll}
                />
                <SellAssetDialog
                    open={sellDialog.open}
                    onOpenChange={(v) => setSellDialog((s) => ({ ...s, open: v }))}
                    asset={sellDialog.asset}
                    onSaved={fetchAll}
                />

                <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
                    <AlertDialogContent className="bg-white" data-testid="asset-delete-dialog">
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete this asset?</AlertDialogTitle>
                            <AlertDialogDescription>
                                {confirmDelete?.name} will be removed. This cannot be undone.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel data-testid="asset-delete-cancel">Cancel</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => { e.preventDefault(); doDelete(); }}
                                data-testid="asset-delete-confirm"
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
