import React, { useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "./ui/select";
import { Loader2 } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

const STATUSES = ["Active", "Inactive"];
const todayIso = () => new Date().toISOString().slice(0, 10);

const empty = () => ({
    name: "",
    designation: "",
    department: "",
    phone: "",
    email: "",
    join_date: todayIso(),
    monthly_salary: "",
    status: "Active",
    bank_account: "",
    ifsc: "",
    notes: "",
});

export const EmployeeFormDialog = ({
    open,
    onOpenChange,
    companyId,
    editing,
    onSaved,
}) => {
    const [form, setForm] = useState(empty());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) return;
        setError("");
        if (editing) {
            setForm({
                name: editing.name || "",
                designation: editing.designation || "",
                department: editing.department || "",
                phone: editing.phone || "",
                email: editing.email || "",
                join_date: editing.join_date || todayIso(),
                monthly_salary: String(editing.monthly_salary ?? ""),
                status: editing.status || "Active",
                bank_account: editing.bank_account || "",
                ifsc: editing.ifsc || "",
                notes: editing.notes || "",
            });
        } else {
            setForm(empty());
        }
    }, [open, editing]);

    const setField = (k) => (e) => {
        const v = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [k]: v }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.name.trim() || !form.designation.trim())
            return setError("Name and designation required.");
        const sal = parseFloat(form.monthly_salary);
        if (isNaN(sal) || sal < 0) return setError("Enter valid salary.");
        setSaving(true);
        setError("");
        const payload = { ...form, monthly_salary: sal };
        try {
            if (editing) {
                await api.put(`/employees/${editing.id}`, payload);
                toast.success("Employee updated");
            } else {
                await api.post(`/companies/${companyId}/employees`, payload);
                toast.success("Employee added");
            }
            onSaved && onSaved();
            onOpenChange(false);
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="bg-white sm:max-w-lg max-h-[92vh] overflow-y-auto scrollbar-thin"
                data-testid="employee-form-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        {editing ? "Edit employee" : "Add employee"}
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Team roster for {editing ? editing.name : "this company"}.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Name *
                            </Label>
                            <Input
                                data-testid="employee-name-input"
                                value={form.name}
                                onChange={setField("name")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Designation *
                            </Label>
                            <Input
                                data-testid="employee-designation-input"
                                value={form.designation}
                                onChange={setField("designation")}
                                required
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Department
                            </Label>
                            <Input
                                data-testid="employee-department-input"
                                value={form.department}
                                onChange={setField("department")}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Monthly salary (₹) *
                            </Label>
                            <Input
                                data-testid="employee-salary-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.monthly_salary}
                                onChange={setField("monthly_salary")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Phone
                            </Label>
                            <Input
                                data-testid="employee-phone-input"
                                value={form.phone}
                                onChange={setField("phone")}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Email
                            </Label>
                            <Input
                                data-testid="employee-email-input"
                                type="email"
                                value={form.email}
                                onChange={setField("email")}
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Join date *
                            </Label>
                            <Input
                                data-testid="employee-join-input"
                                type="date"
                                value={form.join_date}
                                onChange={setField("join_date")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Status *
                            </Label>
                            <Select value={form.status} onValueChange={setField("status")}>
                                <SelectTrigger data-testid="employee-status-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {STATUSES.map((s) => (
                                        <SelectItem key={s} value={s}>
                                            {s}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Bank account
                            </Label>
                            <Input
                                data-testid="employee-bank-input"
                                value={form.bank_account}
                                onChange={setField("bank_account")}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                IFSC
                            </Label>
                            <Input
                                data-testid="employee-ifsc-input"
                                value={form.ifsc}
                                onChange={setField("ifsc")}
                            />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="employee-notes-input"
                            rows={2}
                            value={form.notes}
                            onChange={setField("notes")}
                        />
                    </div>
                    {error && (
                        <div
                            data-testid="employee-form-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="employee-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="employee-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {editing ? "Save changes" : "Add employee"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

// -------- Salary payment dialog --------
const PAYMENT_METHODS = ["Cash", "UPI", "Bank Transfer", "Card", "Cheque"];
const emptyPay = (emp, year, month) => ({
    year: String(year),
    month: String(month),
    base_amount: String(emp?.monthly_salary ?? ""),
    bonus: "0",
    deductions: "0",
    payment_date: todayIso(),
    payment_method: "Bank Transfer",
    status: "Paid",
    notes: "",
});

export const SalaryPaymentDialog = ({
    open,
    onOpenChange,
    employee,
    year,
    month,
    existing,
    onSaved,
}) => {
    const [form, setForm] = useState(emptyPay(employee, year, month));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) return;
        setError("");
        if (existing) {
            setForm({
                year: String(existing.year),
                month: String(existing.month),
                base_amount: String(existing.base_amount ?? ""),
                bonus: String(existing.bonus ?? 0),
                deductions: String(existing.deductions ?? 0),
                payment_date: existing.payment_date || todayIso(),
                payment_method: existing.payment_method || "Bank Transfer",
                status: existing.status || "Paid",
                notes: existing.notes || "",
            });
        } else {
            setForm(emptyPay(employee, year, month));
        }
    }, [open, existing, employee, year, month]);

    const net = () =>
        Math.max(
            0,
            (parseFloat(form.base_amount) || 0) +
                (parseFloat(form.bonus) || 0) -
                (parseFloat(form.deductions) || 0),
        );

    const setField = (k) => (e) => {
        const v = e?.target ? e.target.value : e;
        setForm((f) => ({ ...f, [k]: v }));
    };

    const submit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        const payload = {
            year: parseInt(form.year, 10),
            month: parseInt(form.month, 10),
            base_amount: parseFloat(form.base_amount) || 0,
            bonus: parseFloat(form.bonus) || 0,
            deductions: parseFloat(form.deductions) || 0,
            payment_date: form.payment_date,
            payment_method: form.payment_method,
            status: form.status,
            notes: form.notes || null,
        };
        try {
            if (existing) {
                await api.put(`/salary-payments/${existing.id}`, payload);
                toast.success("Payment updated");
            } else {
                await api.post(
                    `/employees/${employee.id}/salary-payments`,
                    payload,
                );
                toast.success("Payment recorded");
            }
            onSaved && onSaved();
            onOpenChange(false);
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setSaving(false);
        }
    };

    if (!employee) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="bg-white sm:max-w-md"
                data-testid="salary-payment-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        Salary payment
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        {employee.name} · {form.year}-
                        {String(form.month).padStart(2, "0")}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Base
                            </Label>
                            <Input
                                data-testid="salary-base-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.base_amount}
                                onChange={setField("base_amount")}
                                required
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Bonus
                            </Label>
                            <Input
                                data-testid="salary-bonus-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.bonus}
                                onChange={setField("bonus")}
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Deductions
                            </Label>
                            <Input
                                data-testid="salary-deductions-input"
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.deductions}
                                onChange={setField("deductions")}
                                className="tabular-nums"
                            />
                        </div>
                    </div>
                    <div className="text-sm text-slate-600 font-body tabular-nums">
                        Net payable:{" "}
                        <span
                            className="font-heading font-bold text-emerald-700"
                            data-testid="salary-net-preview"
                        >
                            ₹{net().toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Payment date *
                            </Label>
                            <Input
                                data-testid="salary-date-input"
                                type="date"
                                value={form.payment_date}
                                onChange={setField("payment_date")}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                                Method *
                            </Label>
                            <Select
                                value={form.payment_method}
                                onValueChange={setField("payment_method")}
                            >
                                <SelectTrigger data-testid="salary-method-select">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white">
                                    {PAYMENT_METHODS.map((m) => (
                                        <SelectItem key={m} value={m}>
                                            {m}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Status *
                        </Label>
                        <Select value={form.status} onValueChange={setField("status")}>
                            <SelectTrigger data-testid="salary-status-select">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                {["Paid", "Pending"].map((s) => (
                                    <SelectItem key={s} value={s}>
                                        {s}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Notes
                        </Label>
                        <Textarea
                            data-testid="salary-notes-input"
                            rows={2}
                            value={form.notes}
                            onChange={setField("notes")}
                        />
                    </div>
                    {error && (
                        <div
                            data-testid="salary-form-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="salary-form-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="salary-form-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {existing ? "Save changes" : "Record payment"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
