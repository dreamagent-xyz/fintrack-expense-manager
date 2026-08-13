import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "./ui/dialog";
import { Search, Loader2, ArrowRight } from "lucide-react";
import { api } from "../lib/api";
import { useCompanies } from "../context/CompanyContext";
import { formatINR } from "../lib/format";

const TYPE_STYLE = {
    expense: { color: "text-rose-700 bg-rose-50 border-rose-100 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-900/40" },
    income: { color: "text-emerald-700 bg-emerald-50 border-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-900/40" },
    purchase: { color: "text-blue-700 bg-blue-50 border-blue-100 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-900/40" },
    vendor: { color: "text-slate-700 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
    employee: { color: "text-indigo-700 bg-indigo-50 border-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-900/40" },
    loan: { color: "text-purple-700 bg-purple-50 border-purple-100 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-900/40" },
    asset: { color: "text-amber-700 bg-amber-50 border-amber-100 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-900/40" },
    project: { color: "text-teal-700 bg-teal-50 border-teal-100 dark:bg-teal-900/30 dark:text-teal-300 dark:border-teal-900/40" },
    note: { color: "text-slate-700 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
    reminder: { color: "text-orange-700 bg-orange-50 border-orange-100 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-900/40" },
};

const routeFor = (group, item) => {
    if (item.route) return item.route;
    return group.route_prefix;
};

export const GlobalSearch = ({ open, onOpenChange }) => {
    const navigate = useNavigate();
    const { activeCompanyId } = useCompanies();
    const [q, setQ] = useState("");
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const inputRef = useRef(null);
    const timerRef = useRef(null);

    useEffect(() => {
        if (open) {
            setTimeout(() => inputRef.current?.focus(), 60);
        } else {
            setQ("");
            setData(null);
        }
    }, [open]);

    const runSearch = useCallback(
        async (query) => {
            if (!query || query.trim().length < 2) {
                setData(null);
                return;
            }
            setLoading(true);
            try {
                const { data: d } = await api.get("/search", {
                    params: {
                        q: query,
                        ...(activeCompanyId ? { company_id: activeCompanyId } : {}),
                    },
                });
                setData(d);
            } catch {
                setData(null);
            } finally {
                setLoading(false);
            }
        },
        [activeCompanyId],
    );

    useEffect(() => {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => runSearch(q), 220);
        return () => timerRef.current && clearTimeout(timerRef.current);
    }, [q, runSearch]);

    const goTo = (group, item) => {
        onOpenChange(false);
        navigate(routeFor(group, item));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="bg-white dark:bg-slate-950 sm:max-w-xl p-0 border border-slate-200 dark:border-slate-800 gap-0"
                data-testid="global-search-dialog"
            >
                <DialogHeader className="sr-only">
                    <DialogTitle>Global search</DialogTitle>
                </DialogHeader>
                <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 px-4 h-14">
                    {loading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                    ) : (
                        <Search className="h-4 w-4 text-slate-400" />
                    )}
                    <input
                        ref={inputRef}
                        data-testid="global-search-input"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Search expenses, income, vendors, employees, loans, assets…"
                        className="flex-1 bg-transparent outline-none text-sm font-body text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                    <kbd className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                        Esc
                    </kbd>
                </div>
                <div className="max-h-[420px] overflow-y-auto scrollbar-thin">
                    {!q && (
                        <div className="px-4 py-10 text-center" data-testid="global-search-hint">
                            <Search className="h-6 w-6 text-slate-300 dark:text-slate-600 mx-auto" />
                            <div className="mt-2 text-sm text-slate-500 dark:text-slate-400 font-body">
                                Type to search across all your financials
                            </div>
                            <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500 font-body">
                                Tip: press <kbd className="font-mono px-1 rounded bg-slate-100 dark:bg-slate-800">Ctrl</kbd> + <kbd className="font-mono px-1 rounded bg-slate-100 dark:bg-slate-800">K</kbd> to open anywhere
                            </div>
                        </div>
                    )}
                    {q && q.length < 2 && (
                        <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400 font-body">
                            Keep typing…
                        </div>
                    )}
                    {q && q.length >= 2 && data && data.total === 0 && (
                        <div className="px-4 py-10 text-center" data-testid="global-search-empty">
                            <div className="text-sm text-slate-500 dark:text-slate-400 font-body">
                                No matches for “{q}”
                            </div>
                        </div>
                    )}
                    {data && data.groups.map((g) => (
                        <div key={g.type} data-testid={`global-search-group-${g.type}`}>
                            <div className="px-4 pt-3 pb-1 text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                                {g.label}
                                <span className="ml-1.5 text-slate-400 dark:text-slate-500">({g.items.length})</span>
                            </div>
                            {g.items.map((it) => (
                                <button
                                    key={`${g.type}-${it.id}`}
                                    type="button"
                                    onClick={() => goTo(g, it)}
                                    data-testid={`global-search-result-${g.type}-${it.id}`}
                                    className="w-full text-left flex items-start gap-3 px-4 py-2.5 hover:bg-emerald-50/60 dark:hover:bg-emerald-900/20 transition-colors group border-b border-slate-100 dark:border-slate-800/60 last:border-b-0"
                                >
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-body text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                                {it.title}
                                            </span>
                                            <span className={`text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded border ${TYPE_STYLE[g.type]?.color || TYPE_STYLE.note.color}`}>
                                                {g.type}
                                            </span>
                                        </div>
                                        {(it.subtitle || it.date) && (
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 font-body">
                                                {it.subtitle}
                                                {it.subtitle && it.date ? " · " : ""}
                                                {it.date}
                                            </div>
                                        )}
                                    </div>
                                    {it.amount != null && (
                                        <div className="text-sm font-heading font-semibold tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                            {formatINR(it.amount)}
                                        </div>
                                    )}
                                    <ArrowRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 self-center" />
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
};

// Global keyboard shortcut hook — attach in App shell
export const useGlobalSearchShortcut = (onOpen) => {
    useEffect(() => {
        const onKey = (e) => {
            const meta = e.metaKey || e.ctrlKey;
            if (meta && (e.key === "k" || e.key === "K")) {
                e.preventDefault();
                onOpen();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onOpen]);
};
