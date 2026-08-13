import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    ArrowLeft,
    Landmark,
    Wallet,
    Calendar,
    CheckCircle2,
    Undo2,
} from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR, formatDate } from "../lib/format";
import { Button } from "../components/ui/button";
import {
    Table,
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
} from "../components/ui/table";
import { SummaryCard, SummaryStrip } from "../components/SummaryStrip";

export default function LoanDetail() {
    const { loanId } = useParams();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    const fetchDetail = useCallback(async () => {
        setLoading(true);
        try {
            const { data: d } = await api.get(`/loans/${loanId}/detail`);
            setData(d);
        } catch (err) {
            toast.error(formatApiError(err, "Loan not found."));
            navigate("/loans", { replace: true });
        } finally {
            setLoading(false);
        }
    }, [loanId, navigate]);

    useEffect(() => {
        fetchDetail();
    }, [fetchDetail]);

    const togglePay = async (inst) => {
        try {
            const endpoint =
                inst.status === "Paid"
                    ? `/loan-installments/${inst.id}/unpay`
                    : `/loan-installments/${inst.id}/pay`;
            await api.patch(endpoint);
            toast.success(inst.status === "Paid" ? "Marked unpaid" : "Marked paid");
            await fetchDetail();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    if (loading || !data) {
        return (
            <div
                className="py-16 text-center text-sm text-slate-500 font-body"
                data-testid="loan-detail-loading"
            >
                Loading loan…
            </div>
        );
    }

    const { loan, installments, summary } = data;
    const paidPct = Math.round(
        (summary.paid_so_far / summary.total_payable) * 100 || 0,
    );

    return (
        <div className="space-y-6" data-testid="loan-detail-page">
            <button
                type="button"
                onClick={() => navigate("/loans")}
                data-testid="loan-detail-back"
                className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 font-body transition-colors"
            >
                <ArrowLeft className="h-3.5 w-3.5" />
                All loans
            </button>
            <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                    <Landmark className="h-3 w-3" />
                    {loan.loan_type} · {loan.interest_method}
                </div>
                <h1
                    data-testid="loan-detail-name"
                    className="mt-3 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900"
                >
                    {loan.party_name}
                </h1>
                <p className="mt-1 text-slate-500 font-body">
                    ₹{Number(loan.principal).toLocaleString("en-IN")} · {loan.interest_rate_pct}% p.a. · {loan.tenure_months} months
                </p>
            </div>

            <SummaryStrip>
                <SummaryCard
                    label="EMI"
                    testid="loan-detail-emi"
                    value={formatINR(summary.emi_amount)}
                    icon={Wallet}
                    accent={{ bg: "#EFF6FF", text: "#1D4ED8" }}
                />
                <SummaryCard
                    label="Total payable"
                    testid="loan-detail-total"
                    value={formatINR(summary.total_payable)}
                    icon={Calendar}
                    accent={{ bg: "#ECFDF5", text: "#047857" }}
                    hint={`incl. interest ${formatINR(summary.total_interest)}`}
                />
                <SummaryCard
                    label="Paid so far"
                    testid="loan-detail-paid"
                    value={formatINR(summary.paid_so_far)}
                    icon={CheckCircle2}
                    accent={{ bg: "#F0FDFA", text: "#0F766E" }}
                    hint={`${summary.installments_paid}/${summary.installments_total} EMIs`}
                />
                <SummaryCard
                    label="Outstanding"
                    testid="loan-detail-outstanding"
                    value={formatINR(summary.outstanding)}
                    icon={Landmark}
                    accent={{ bg: "#FEF2F2", text: "#B91C1C" }}
                    hint={
                        summary.next_due_date
                            ? `next ${formatDate(summary.next_due_date)}`
                            : "fully paid"
                    }
                />
            </SummaryStrip>

            <div
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card"
                data-testid="loan-progress-bar"
            >
                <div className="flex items-center justify-between mb-2 text-sm font-body">
                    <div className="text-slate-500">Repayment progress</div>
                    <div className="font-heading font-bold text-slate-900 tabular-nums">{paidPct}%</div>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                        className="h-full bg-emerald-500 transition-all duration-500"
                        style={{ width: `${paidPct}%` }}
                    />
                </div>
            </div>

            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-card overflow-hidden"
                data-testid="loan-schedule-container"
            >
                <div className="px-5 py-3.5 border-b border-slate-100">
                    <h2 className="font-heading text-base font-bold text-slate-900">Amortisation schedule</h2>
                    <p className="text-xs text-slate-500 font-body">{installments.length} installments</p>
                </div>
                <div className="max-h-[540px] overflow-y-auto scrollbar-thin">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-slate-50/70 hover:bg-slate-50/70 sticky top-0 z-10">
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">#</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Due</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right">EMI</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right hidden md:table-cell">Principal</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right hidden md:table-cell">Interest</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold text-right hidden lg:table-cell">Balance</TableHead>
                                <TableHead className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Status</TableHead>
                                <TableHead />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {installments.map((i) => (
                                <TableRow
                                    key={i.id}
                                    data-testid={`installment-row-${i.installment_number}`}
                                    className={i.status === "Paid" ? "bg-emerald-50/30 hover:bg-emerald-50/50" : "hover:bg-slate-50/70"}
                                >
                                    <TableCell className="text-sm text-slate-600 font-body tabular-nums whitespace-nowrap">
                                        {i.installment_number}
                                    </TableCell>
                                    <TableCell className="text-sm text-slate-700 font-body tabular-nums whitespace-nowrap">
                                        {formatDate(i.due_date)}
                                    </TableCell>
                                    <TableCell className="text-right font-heading text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                        {formatINR(i.emi_amount)}
                                    </TableCell>
                                    <TableCell className="text-right font-body text-sm text-slate-600 tabular-nums hidden md:table-cell">
                                        {formatINR(i.principal_amount)}
                                    </TableCell>
                                    <TableCell className="text-right font-body text-sm text-slate-600 tabular-nums hidden md:table-cell">
                                        {formatINR(i.interest_amount)}
                                    </TableCell>
                                    <TableCell className="text-right font-body text-sm text-slate-500 tabular-nums hidden lg:table-cell">
                                        {formatINR(i.remaining_balance)}
                                    </TableCell>
                                    <TableCell>
                                        {i.status === "Paid" ? (
                                            <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border bg-emerald-50 text-emerald-800 border-emerald-100">
                                                <CheckCircle2 className="h-3 w-3" /> Paid
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border bg-amber-50 text-amber-800 border-amber-100">
                                                Pending
                                            </span>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <Button
                                            size="sm"
                                            variant={i.status === "Paid" ? "ghost" : "default"}
                                            className={i.status === "Paid" ? "text-slate-500" : "bg-emerald-600 hover:bg-emerald-700 text-white h-8"}
                                            onClick={() => togglePay(i)}
                                            data-testid={`installment-toggle-${i.installment_number}`}
                                        >
                                            {i.status === "Paid" ? (
                                                <><Undo2 className="h-3.5 w-3.5 mr-1" /> Unpay</>
                                            ) : (
                                                "Mark paid"
                                            )}
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </div>
        </div>
    );
}
