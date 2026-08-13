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
import { Loader2 } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { formatINR } from "../lib/format";

export const PurchasePaymentDialog = ({
    open,
    onOpenChange,
    purchase,
    onSaved,
}) => {
    const [amountPaid, setAmountPaid] = useState("0");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (open && purchase) {
            setAmountPaid(String(purchase.amount_paid ?? 0));
            setError("");
        }
    }, [open, purchase]);

    const submit = async (e) => {
        e.preventDefault();
        const paid = parseFloat(amountPaid);
        if (isNaN(paid) || paid < 0) return setError("Enter a valid amount.");
        if (paid > (purchase?.total || 0) + 0.005)
            return setError("Amount paid cannot exceed total.");
        setSaving(true);
        setError("");
        try {
            await api.patch(`/purchases/${purchase.id}/payment`, {
                amount_paid: paid,
            });
            toast.success("Payment updated");
            onSaved && onSaved();
            onOpenChange(false);
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setSaving(false);
        }
    };

    if (!purchase) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="bg-white sm:max-w-md"
                data-testid="purchase-payment-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900">
                        Update payment
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        {purchase.item} · Total {formatINR(purchase.total)}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Amount paid so far (₹)
                        </Label>
                        <Input
                            data-testid="payment-amount-input"
                            type="number"
                            step="0.01"
                            min="0"
                            max={purchase.total}
                            value={amountPaid}
                            onChange={(e) => setAmountPaid(e.target.value)}
                            required
                            className="tabular-nums h-11"
                            autoFocus
                        />
                        <p className="text-[11px] text-slate-500 font-body">
                            Status will auto-set: 0 = Unpaid · Total = Paid · in
                            between = Partial.
                        </p>
                    </div>

                    {error && (
                        <div
                            data-testid="payment-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}

                    <div className="flex gap-2 flex-wrap">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setAmountPaid("0")}
                            data-testid="payment-quick-unpaid"
                            size="sm"
                        >
                            Mark Unpaid
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setAmountPaid(String(purchase.total))}
                            data-testid="payment-quick-paid"
                            size="sm"
                        >
                            Mark Fully Paid
                        </Button>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="payment-cancel"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            data-testid="payment-submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Save payment
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
