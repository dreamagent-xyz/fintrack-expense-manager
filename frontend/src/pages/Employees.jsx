import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    Users,
    Plus,
    Pencil,
    Trash2,
    MoreHorizontal,
    Sparkles,
    Wallet,
    CheckCircle2,
    Clock,
} from "lucide-react";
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
import {
    EmployeeFormDialog,
    SalaryPaymentDialog,
} from "../components/EmployeeDialogs";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";
import { EmptyState } from "../components/EmptyState";

const ALL = "__all__";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const StatusPill = ({ status }) => {
    const map = {
        Active: "bg-emerald-50 text-emerald-800 border-emerald-100",
        Inactive: "bg-slate-100 text-slate-500 border-slate-200",
        Paid: "bg-emerald-50 text-emerald-800 border-emerald-100",
        Pending: "bg-amber-50 text-amber-800 border-amber-100",
    };
    return (
        <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${map[status] || "bg-slate-100 text-slate-700 border-slate-200"}`}
        >
            {status}
        </span>
    );
};

// -------- Employees tab --------
const EmployeesTab = ({ companyId }) => {
    const [rows, setRows] = useState([]);
    const [statusFilter, setStatusFilter] = useState(ALL);
    const [loading, setLoading] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);

    const fetchAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const params = statusFilter === ALL ? {} : { status: statusFilter };
            const { data } = await api.get(
                `/companies/${companyId}/employees`,
                { params },
            );
            setRows(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, statusFilter]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const doDelete = async () => {
        if (!confirmDelete) return;
        try {
            await api.delete(`/employees/${confirmDelete.id}`);
            toast.success("Employee removed");
            setConfirmDelete(null);
            await fetchAll();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    const totals = useMemo(() => {
        const active = rows.filter((r) => r.status === "Active");
        return {
            count: rows.length,
            active_count: active.length,
            monthly_payroll: active.reduce(
                (s, r) => s + Number(r.monthly_salary || 0),
                0,
            ),
        };
    }, [rows]);

    return (
        <div className="space-y-6" data-testid="employees-tab">
            <SummaryStrip>
                <SummaryCard
                    label="Total employees"
                    testid="employees-kpi-total"
                    value={totals.count}
                    icon={Users}
                    accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                    hint={`${totals.active_count} active`}
                />
                <SummaryCard
                    label="Monthly payroll"
                    testid="employees-kpi-payroll"
                    value={formatINR(totals.monthly_payroll)}
                    icon={Wallet}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                    hint="active only"
                />
                <SummaryCard
                    label="Avg salary"
                    testid="employees-kpi-avg"
                    value={
                        totals.active_count > 0
                            ? formatINR(totals.monthly_payroll / totals.active_count)
                            : "—"
                    }
                    icon={Sparkles}
                    accent={{ bg: "#FEF3C7", text: "#B45309" }}
                />
                <SummaryCard
                    label="Departments"
                    testid="employees-kpi-departments"
                    value={new Set(rows.map((r) => r.department).filter(Boolean)).size}
                    icon={Users}
                    accent={{ bg: "#FDF4FF", text: "#86198F" }}
                />
            </SummaryStrip>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger
                        data-testid="employees-filter-status"
                        className="h-10 max-w-[180px] bg-white border-slate-200"
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                        <SelectItem value={ALL}>All statuses</SelectItem>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Inactive">Inactive</SelectItem>
                    </SelectContent>
                </Select>
                <Button
                    onClick={() => {
                        setEditing(null);
                        setFormOpen(true);
                    }}
                    data-testid="employees-add-button"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald"
                >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Add employee
                </Button>
            </div>

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="employees-table-container"
            >
                {loading && rows.length === 0 && (
                    <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
                )}
                {!loading && rows.length === 0 && (
                    <EmptyState
                        icon={Users}
                        title="No employees yet"
                        description="Add your team so their salaries roll into your P&L automatically."
                        actionLabel="Add employee"
                        onAction={() => {
                            setEditing(null);
                            setFormOpen(true);
                        }}
                        testid="employees-empty"
                    />
                )}
                {rows.length > 0 && (
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Name</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">Department</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden lg:table-cell">Joined</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">Salary</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Status</TableHead>
                                <TableHead className="w-10" />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((e) => (
                                <TableRow key={e.id} data-testid={`employee-row-${e.id}`} className="hover:bg-slate-50/70">
                                    <TableCell className="py-3">
                                        <div className="font-heading text-sm font-semibold text-slate-900">{e.name}</div>
                                        <div className="text-[11px] text-slate-500 font-body">{e.designation}</div>
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-600 font-body hidden md:table-cell">
                                        {e.department || "—"}
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-500 font-body hidden lg:table-cell tabular-nums">
                                        {formatDate(e.join_date)}
                                    </TableCell>
                                    <TableCell className="text-right font-heading text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                        {formatINR(e.monthly_salary)}
                                    </TableCell>
                                    <TableCell>
                                        <StatusPill status={e.status} />
                                    </TableCell>
                                    <TableCell>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button
                                                    type="button"
                                                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                    data-testid={`employee-actions-${e.id}`}
                                                    aria-label="Row actions"
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="bg-white">
                                                <DropdownMenuItem onSelect={() => { setEditing(e); setFormOpen(true); }} data-testid={`employee-edit-${e.id}`}>
                                                    <Pencil className="h-4 w-4 mr-2" /> Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    className="text-rose-600 focus:text-rose-700"
                                                    onSelect={() => setConfirmDelete(e)}
                                                    data-testid={`employee-delete-${e.id}`}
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

            <EmployeeFormDialog
                open={formOpen}
                onOpenChange={setFormOpen}
                companyId={companyId}
                editing={editing}
                onSaved={fetchAll}
            />

            <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
                <AlertDialogContent className="bg-white" data-testid="employee-delete-dialog">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remove this employee?</AlertDialogTitle>
                        <AlertDialogDescription>
                            All their salary payments (and linked P&L expenses) will
                            be removed. This cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel data-testid="employee-delete-cancel">Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => { e.preventDefault(); doDelete(); }}
                            data-testid="employee-delete-confirm"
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

// -------- Payroll tab --------
const PayrollTab = ({ companyId }) => {
    const now = new Date();
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [payDialog, setPayDialog] = useState({ open: false, employee: null, existing: null });

    const fetchGrid = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const { data } = await api.get(
                `/companies/${companyId}/payroll/${year}/${month}`,
            );
            setData(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    }, [companyId, year, month]);

    useEffect(() => {
        fetchGrid();
    }, [fetchGrid]);

    const shift = (delta) => {
        let m = month + delta;
        let y = year;
        while (m > 12) { m -= 12; y += 1; }
        while (m < 1) { m += 12; y -= 1; }
        setYear(y);
        setMonth(m);
    };

    return (
        <div className="space-y-6" data-testid="payroll-tab">
            <SummaryStrip>
                <SummaryCard
                    label="Expected payroll"
                    testid="payroll-kpi-expected"
                    value={loading ? "—" : formatINR(data?.totals.expected || 0)}
                    icon={Wallet}
                    accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                    hint="active team"
                />
                <SummaryCard
                    label="Paid"
                    testid="payroll-kpi-paid"
                    value={loading ? "—" : formatINR(data?.totals.paid || 0)}
                    icon={CheckCircle2}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                />
                <SummaryCard
                    label="Pending"
                    testid="payroll-kpi-pending"
                    value={loading ? "—" : formatINR(data?.totals.pending || 0)}
                    icon={Clock}
                    accent={{ bg: "#FEF3C7", text: "#B45309" }}
                />
                <SummaryCard
                    label="Not yet recorded"
                    testid="payroll-kpi-unrecorded"
                    value={loading ? "—" : formatINR(data?.totals.unrecorded || 0)}
                    icon={Users}
                    accent={{ bg: "#F1F5F9", text: "#475569" }}
                />
            </SummaryStrip>

            <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => shift(-1)} data-testid="payroll-prev-month" className="border-slate-300">
                    ‹ Prev
                </Button>
                <div
                    className="font-heading text-lg font-bold text-slate-900 min-w-[120px] text-center"
                    data-testid="payroll-month-label"
                >
                    {MONTHS[month - 1]} {year}
                </div>
                <Button variant="outline" size="sm" onClick={() => shift(1)} data-testid="payroll-next-month" className="border-slate-300">
                    Next ›
                </Button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden" data-testid="payroll-grid-container">
                {loading && !data && (
                    <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">Loading…</div>
                )}
                {data && data.rows.length === 0 && (
                    <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">
                        No active employees for this month.
                    </div>
                )}
                {data && data.rows.length > 0 && (
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Employee</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">Base salary</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">Net paid</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Status</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold" />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.rows.map((r) => (
                                <TableRow key={r.employee_id} data-testid={`payroll-row-${r.employee_id}`} className="hover:bg-slate-50/70">
                                    <TableCell className="py-3">
                                        <div className="font-heading text-sm font-semibold text-slate-900">{r.name}</div>
                                        <div className="text-[11px] text-slate-500 font-body">{r.designation}</div>
                                    </TableCell>
                                    <TableCell className="text-right font-body text-sm text-slate-700 tabular-nums whitespace-nowrap">
                                        {formatINR(r.monthly_salary)}
                                    </TableCell>
                                    <TableCell className="text-right font-heading text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                        {r.payment ? formatINR(r.payment.net_amount) : "—"}
                                    </TableCell>
                                    <TableCell>
                                        {r.payment ? (
                                            <StatusPill status={r.payment.status} />
                                        ) : (
                                            <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                                                Not recorded
                                            </span>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <Button
                                            size="sm"
                                            variant={r.payment && r.payment.status === "Paid" ? "outline" : "default"}
                                            className={r.payment && r.payment.status === "Paid" ? "border-slate-200" : "bg-emerald-600 hover:bg-emerald-700 text-white"}
                                            onClick={() => setPayDialog({
                                                open: true,
                                                employee: { id: r.employee_id, name: r.name, monthly_salary: r.monthly_salary },
                                                existing: r.payment,
                                            })}
                                            data-testid={`payroll-action-${r.employee_id}`}
                                        >
                                            {r.payment ? "Edit" : "Record"}
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </div>

            <SalaryPaymentDialog
                open={payDialog.open}
                onOpenChange={(v) => setPayDialog((s) => ({ ...s, open: v }))}
                employee={payDialog.employee}
                year={year}
                month={month}
                existing={payDialog.existing}
                onSaved={fetchGrid}
            />
        </div>
    );
};

export default function Employees() {
    const { activeCompany } = useCompanies();
    const [tab, setTab] = useState("employees");

    return (
        <NoCompanyGuard testid="no-company-employees">
            <div className="space-y-6" data-testid="employees-page">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                        <Sparkles className="h-3 w-3" />
                        {activeCompany?.name}
                    </div>
                    <h1
                        data-testid="employees-title"
                        className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                    >
                        Employees & Salary
                    </h1>
                    <p className="mt-1 text-slate-500 font-body">
                        Team roster and monthly payroll. Paid salaries auto-post to
                        your expenses.
                    </p>
                </div>
                <Tabs value={tab} onValueChange={setTab}>
                    <TabsList className="grid grid-cols-2 max-w-xs bg-slate-100" data-testid="employees-tabs">
                        <TabsTrigger value="employees" data-testid="tab-employees">Employees</TabsTrigger>
                        <TabsTrigger value="payroll" data-testid="tab-payroll">Payroll</TabsTrigger>
                    </TabsList>
                    <TabsContent value="employees" className="mt-6">
                        <EmployeesTab companyId={activeCompany?.id} />
                    </TabsContent>
                    <TabsContent value="payroll" className="mt-6">
                        <PayrollTab companyId={activeCompany?.id} />
                    </TabsContent>
                </Tabs>
            </div>
        </NoCompanyGuard>
    );
}
