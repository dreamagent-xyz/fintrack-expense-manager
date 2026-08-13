import React, { useState } from "react";
import { Button } from "../components/ui/button";
import {
    Table,
    TableHeader,
    TableRow,
    TableHead,
    TableBody,
    TableCell,
} from "../components/ui/table";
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
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from "../components/ui/dropdown-menu";
import {
    Building2,
    Plus,
    MoreHorizontal,
    Pencil,
    Trash2,
    Sparkles,
} from "lucide-react";
import { useCompanies } from "../context/CompanyContext";
import { CompanyLogoBadge } from "../components/CompanyLogoBadge";
import { CompanyFormDialog } from "../components/CompanyFormDialog";
import { formatDate } from "../lib/format";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

export default function Companies() {
    const { companies, refresh, loading, activeCompanyId, setActiveCompanyId } =
        useCompanies();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const openCreate = () => {
        setEditing(null);
        setDialogOpen(true);
    };
    const openEdit = (c) => {
        setEditing(c);
        setDialogOpen(true);
    };

    const doDelete = async () => {
        if (!confirmDelete) return;
        setDeleting(true);
        try {
            await api.delete(`/companies/${confirmDelete.id}`);
            toast.success("Company deleted");
            if (activeCompanyId === confirmDelete.id) setActiveCompanyId(null);
            await refresh();
            setConfirmDelete(null);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="space-y-6" data-testid="companies-page">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                        <Sparkles className="h-3 w-3" />
                        Multi-company
                    </div>
                    <h1
                        data-testid="companies-title"
                        className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                    >
                        Companies
                    </h1>
                    <p className="mt-1 text-slate-500 font-body">
                        Add every business you run under a single roof.
                    </p>
                </div>
                <Button
                    onClick={openCreate}
                    data-testid="add-company-button"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald active:scale-[0.98] transition-all"
                >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Register company
                </Button>
            </div>

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="companies-table-container"
            >
                {loading && companies.length === 0 && (
                    <div className="px-5 py-10 text-center text-sm text-slate-500 font-body">
                        Loading companies…
                    </div>
                )}
                {!loading && companies.length === 0 && (
                    <div className="px-5 py-16 text-center">
                        <div className="h-14 w-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto">
                            <Building2 className="h-6 w-6 text-slate-400" />
                        </div>
                        <div className="mt-4 font-heading text-base font-semibold text-slate-900">
                            No companies yet
                        </div>
                        <div className="mt-1 text-sm text-slate-500 font-body">
                            Register your first company to start tracking finances.
                        </div>
                        <Button
                            onClick={openCreate}
                            data-testid="companies-empty-add"
                            className="mt-5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            <Plus className="h-4 w-4 mr-1.5" />
                            Register company
                        </Button>
                    </div>
                )}
                {companies.length > 0 && (
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                    Company
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                                    Industry
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden md:table-cell">
                                    GSTIN
                                </TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold hidden lg:table-cell">
                                    Added
                                </TableHead>
                                <TableHead className="w-10" />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {companies.map((c) => (
                                <TableRow
                                    key={c.id}
                                    data-testid={`company-row-${c.id}`}
                                    className="hover:bg-slate-50/70 transition-colors"
                                >
                                    <TableCell className="py-3">
                                        <div className="flex items-center gap-3">
                                            <CompanyLogoBadge company={c} />
                                            <div className="min-w-0">
                                                <div className="font-heading text-sm font-semibold text-slate-900 truncate">
                                                    {c.name}
                                                </div>
                                                {c.address && (
                                                    <div className="text-[11px] text-slate-500 font-body truncate max-w-[240px]">
                                                        {c.address}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-700 font-body">
                                        {c.industry}
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-500 font-body hidden md:table-cell tabular-nums">
                                        {c.gstin || "—"}
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-500 font-body hidden lg:table-cell">
                                        {formatDate(c.created_at)}
                                    </TableCell>
                                    <TableCell>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button
                                                    type="button"
                                                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500"
                                                    data-testid={`company-actions-${c.id}`}
                                                    aria-label="Company actions"
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent
                                                align="end"
                                                className="bg-white"
                                            >
                                                <DropdownMenuItem
                                                    className="cursor-pointer"
                                                    onSelect={() => openEdit(c)}
                                                    data-testid={`company-edit-${c.id}`}
                                                >
                                                    <Pencil className="h-4 w-4 mr-2" />
                                                    Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    className="cursor-pointer text-rose-600 focus:text-rose-700"
                                                    onSelect={() =>
                                                        setConfirmDelete(c)
                                                    }
                                                    data-testid={`company-delete-${c.id}`}
                                                >
                                                    <Trash2 className="h-4 w-4 mr-2" />
                                                    Delete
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

            <CompanyFormDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                editing={editing}
            />

            <AlertDialog
                open={!!confirmDelete}
                onOpenChange={(v) => !v && setConfirmDelete(null)}
            >
                <AlertDialogContent
                    className="bg-white"
                    data-testid="delete-confirm-dialog"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle className="font-heading text-lg font-bold text-slate-900">
                            Delete this company?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="font-body text-slate-500">
                            This will permanently remove{" "}
                            <span className="font-medium text-slate-800">
                                {confirmDelete?.name}
                            </span>{" "}
                            and all its financial data (expenses, income, salaries,
                            loans, notes and reminders). This action cannot be
                            undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            data-testid="delete-cancel"
                            disabled={deleting}
                        >
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                doDelete();
                            }}
                            disabled={deleting}
                            data-testid="delete-confirm"
                            className="bg-rose-600 hover:bg-rose-700 text-white"
                        >
                            {deleting ? "Deleting…" : "Delete company"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
