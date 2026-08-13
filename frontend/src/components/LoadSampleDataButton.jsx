import React, { useCallback, useEffect, useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { useCompanies } from "../context/CompanyContext";
import { Button } from "./ui/button";
import { toast } from "sonner";

/**
 * Shows a compact CTA to seed a small realistic dataset into the currently
 * active company. Auto-hides once the company already has any data.
 */
export const LoadSampleDataButton = ({ onLoaded }) => {
    const { activeCompanyId, activeCompany } = useCompanies();
    const [hasData, setHasData] = useState(null); // null = unknown, true/false = known
    const [loading, setLoading] = useState(false);

    const refresh = useCallback(async () => {
        if (!activeCompanyId) {
            setHasData(null);
            return;
        }
        try {
            const { data } = await api.get(
                `/companies/${activeCompanyId}/has-data`,
            );
            setHasData(Boolean(data.has_data));
        } catch {
            setHasData(true); // fail-safe: hide button
        }
    }, [activeCompanyId]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    if (!activeCompanyId || hasData !== false) return null;

    const load = async () => {
        setLoading(true);
        try {
            const { data } = await api.post(
                `/companies/${activeCompanyId}/load-sample-data`,
            );
            const total = Object.values(data.counters || {}).reduce(
                (a, b) => a + Number(b || 0),
                0,
            );
            toast.success(`Seeded ${total} sample records into ${activeCompany?.name}`);
            setHasData(true);
            onLoaded && onLoaded();
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            data-testid="load-sample-data-card"
            className="rounded-2xl border border-dashed border-emerald-300 dark:border-emerald-700/50 bg-emerald-50/60 dark:bg-emerald-900/10 p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3"
        >
            <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="flex-1">
                <div className="font-heading text-sm font-bold text-slate-900 dark:text-slate-100">
                    Try FinTrack Pro with sample data
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 font-body mt-0.5">
                    Instantly populate <span className="font-medium text-slate-900 dark:text-slate-200">{activeCompany?.name}</span> with realistic expenses, incomes, purchases, payroll, a loan and a few assets.
                </div>
            </div>
            <Button
                onClick={load}
                disabled={loading}
                data-testid="load-sample-data-button"
                className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
            >
                {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Load sample data
            </Button>
        </div>
    );
};
