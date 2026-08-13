// CSV + print helpers for the Reports page.

import { formatINR } from "./format";

const csvEscape = (v) => {
    if (v == null) return "";
    let s = String(v);
    // F-07 defence: prefix dangerous leading chars so spreadsheets don't
    // interpret the cell as a formula. Applies to =, +, -, @, TAB and CR.
    if (s.length > 0 && ["=", "+", "-", "@", "\t", "\r"].includes(s[0])) {
        s = "'" + s;
    }
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
};

export const downloadCsv = (filename, rows) => {
    const body = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

export const exportPLtoCsv = (pl, meta) => {
    const opex = pl.total_operating_expenses ?? 0;
    const purchases = pl.purchases_total ?? 0;
    const totalCharge = pl.total_expenses_incl_purchases ?? (opex + purchases);
    const rows = [
        [`FinTrack Pro — P&L Statement`],
        [`Period`, meta.label],
        [`Range`, meta.start_date, "to", meta.end_date],
        [],
        ["Income by category"],
        ["Category", "Entries", "Amount (INR)"],
        ...(pl.income_by_category || []).map((c) => [c.name, c.count, c.total]),
        ["Total income", "", pl.total_income],
        [],
        ["Operating expenses by category"],
        ["Category", "Entries", "Amount (INR)"],
        ...(pl.expense_by_category || []).map((c) => [c.name, c.count, c.total]),
        ["Total operating expenses", "", opex],
        [],
        ["Purchases", pl.purchases_count, purchases],
        [],
        ["Statement summary"],
        ["Income", "", pl.total_income],
        ["− Operating expenses", "", opex],
        ["− Purchases", "", purchases],
        ["Total expenses incl. purchases", "", totalCharge],
        ["NET PROFIT", "", pl.net_profit],
    ];
    downloadCsv(`fintrack-pnl-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const exportCashflowToCsv = (cashflow, meta) => {
    const rows = [
        ["FinTrack Pro — Cashflow"],
        ["Period", meta.label],
        [],
        ["Month", "Inflow", "Outflow", "Net"],
        ...cashflow.months.map((m) => [m.label, m.inflow, m.outflow, m.net]),
        [],
        ["Total", cashflow.total_inflow, cashflow.total_outflow, cashflow.total_net],
    ];
    downloadCsv(`fintrack-cashflow-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const exportVendorsToCsv = (vendors, meta) => {
    const rows = [
        ["FinTrack Pro — Vendor Report"],
        ["Period", meta.label],
        [],
        ["Vendor", "Purchases", "Total (INR)", "Outstanding (INR)"],
        ...vendors.vendors.map((v) => [v.name, v.purchase_count, v.total_purchases, v.outstanding]),
        [],
        ["Total outstanding", "", "", vendors.total_outstanding],
    ];
    downloadCsv(`fintrack-vendors-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const exportPayrollToCsv = (payroll, meta) => {
    const rows = [
        ["FinTrack Pro — Payroll Report"],
        ["Period", meta.label],
        [],
        ["Month", "Paid (INR)", "Pending (INR)", "Employees"],
        ...payroll.months.map((m) => [m.label, m.paid, m.pending, m.employee_count]),
        [],
        ["Per employee"],
        ["Name", "Designation", "Paid", "Pending", "Payments"],
        ...payroll.employees.map((e) => [e.name, e.designation, e.paid, e.pending, e.count]),
        [],
        ["Total paid", "", payroll.total_paid],
        ["Total pending", "", payroll.total_pending],
    ];
    downloadCsv(`fintrack-payroll-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const exportLoansToCsv = (loans, meta) => {
    const rows = [
        ["FinTrack Pro — Loans Report"],
        ["As of", meta.label],
        [],
        ["Party", "Type", "Principal", "Rate %", "Tenure", "EMI", "Outstanding", "Interest paid", "Paid EMIs", "Next due"],
        ...loans.loans.map((l) => [
            l.party_name,
            l.loan_type,
            l.principal,
            l.interest_rate_pct,
            l.tenure_months,
            l.emi_amount,
            l.outstanding,
            l.interest_paid,
            `${l.paid_count}/${l.paid_count + l.pending_count}`,
            l.next_due ? l.next_due.due_date : "—",
        ]),
        [],
        ["Total taken outstanding", "", loans.total_taken_outstanding],
        ["Total given outstanding", "", loans.total_given_outstanding],
        ["Total interest paid (Taken)", "", loans.total_interest_paid],
    ];
    downloadCsv(`fintrack-loans-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const exportAssetsToCsv = (assets, meta) => {
    const rows = [
        ["FinTrack Pro — Assets Report"],
        ["As of", meta.label],
        [],
        ["Asset", "Type", "Purchase date", "Cost", "Book value", "Current value", "Status", "Sale price", "Gain/loss"],
        ...assets.assets.map((a) => [
            a.name,
            a.asset_type,
            a.purchase_date,
            a.purchase_cost,
            a.book_value,
            a.current_value,
            a.status,
            a.sale_price ?? "",
            a.gain_loss ?? "",
        ]),
        [],
        ["Total invested", "", assets.total_invested],
        ["Total book value (in-use)", "", assets.total_book_value],
        ["Total sold gain/loss", "", assets.total_sold_gain],
    ];
    downloadCsv(`fintrack-assets-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const exportCategoryToCsv = (pl, meta) => {
    const rows = [
        ["FinTrack Pro — Category Breakdown"],
        ["Period", meta.label],
        [],
        ["Income"],
        ["Category", "Entries", "Total (INR)"],
        ...(pl.income_by_category || []).map((c) => [c.name, c.count, c.total]),
        [],
        ["Expenses"],
        ["Category", "Entries", "Total (INR)"],
        ...(pl.expense_by_category || []).map((c) => [c.name, c.count, c.total]),
    ];
    downloadCsv(`fintrack-categories-${meta.start_date}-to-${meta.end_date}.csv`, rows);
};

export const shortINR = (n) => {
    const v = Number(n || 0);
    const sign = v < 0 ? "-" : "";
    const a = Math.abs(v);
    if (a >= 10000000) return `${sign}₹${(a / 10000000).toFixed(1)}Cr`;
    if (a >= 100000) return `${sign}₹${(a / 100000).toFixed(1)}L`;
    if (a >= 1000) return `${sign}₹${(a / 1000).toFixed(1)}k`;
    return `${sign}₹${a.toFixed(0)}`;
};

export const fmtINR = formatINR;
