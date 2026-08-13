import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Circle, CheckCircle2, ArrowRight, AlertTriangle } from "lucide-react";
import {
    Popover,
    PopoverTrigger,
    PopoverContent,
} from "./ui/popover";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

const TYPE_COLOR = {
    Payment: "text-blue-700 bg-blue-50 border-blue-100",
    EMI: "text-purple-700 bg-purple-50 border-purple-100",
    Salary: "text-emerald-700 bg-emerald-50 border-emerald-100",
    Renewal: "text-amber-700 bg-amber-50 border-amber-100",
    GST: "text-rose-700 bg-rose-50 border-rose-100",
    Other: "text-slate-700 bg-slate-100 border-slate-200",
};

const formatRelative = (iso) => {
    try {
        const d = new Date(iso);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const target = new Date(d);
        target.setHours(0, 0, 0, 0);
        const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
        const time = d.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
        });
        if (diffDays < 0) {
            const n = Math.abs(diffDays);
            return `${n} day${n === 1 ? "" : "s"} overdue · ${time}`;
        }
        if (diffDays === 0) return `Today · ${time}`;
        return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
    } catch {
        return iso;
    }
};

const isOverdue = (iso) => {
    try {
        const d = new Date(iso);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const target = new Date(d);
        target.setHours(0, 0, 0, 0);
        return target < today;
    } catch {
        return false;
    }
};

export const RemindersBell = () => {
    const navigate = useNavigate();
    const [count, setCount] = useState(0);
    const [items, setItems] = useState([]);
    const [open, setOpen] = useState(false);
    const [busyId, setBusyId] = useState(null);

    const fetchBell = useCallback(async () => {
        try {
            const { data } = await api.get(`/reminders/bell`);
            setCount(data.count || 0);
            setItems(data.items || []);
        } catch {
            /* silent */
        }
    }, []);

    useEffect(() => {
        fetchBell();
        const t = setInterval(fetchBell, 60_000);
        return () => clearInterval(t);
    }, [fetchBell]);

    const markDone = async (r, e) => {
        e.stopPropagation();
        e.preventDefault();
        setBusyId(r.id);
        try {
            await api.patch(`/reminders/${r.id}/done`);
            toast.success("Marked done");
            await fetchBell();
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setBusyId(null);
        }
    };

    const goToItem = () => {
        setOpen(false);
        navigate("/reminders");
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid="header-reminders-bell"
                    className="relative h-10 w-10 rounded-full hover:bg-slate-100 flex items-center justify-center transition-colors"
                    aria-label="Reminders"
                >
                    <Bell className="h-4.5 w-4.5 text-slate-600" />
                    {count > 0 && (
                        <span
                            data-testid="header-reminders-badge"
                            className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center leading-none ring-2 ring-white"
                        >
                            {count > 99 ? "99+" : count}
                        </span>
                    )}
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                sideOffset={10}
                className="w-[360px] p-0 bg-white border-slate-200"
                data-testid="header-reminders-popover"
            >
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                    <div>
                        <div className="font-heading text-sm font-bold text-slate-900">
                            Reminders
                        </div>
                        <div className="text-[11px] text-slate-500 font-body">
                            {count === 0
                                ? "You're all caught up"
                                : `${count} due · overdue + today`}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={goToItem}
                        className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                        data-testid="header-reminders-view-all"
                    >
                        View all <ArrowRight className="h-3 w-3" />
                    </button>
                </div>
                <div className="max-h-[380px] overflow-y-auto scrollbar-thin">
                    {items.length === 0 && (
                        <div
                            className="px-4 py-8 text-center"
                            data-testid="header-reminders-empty"
                        >
                            <div className="mx-auto h-10 w-10 rounded-full bg-emerald-50 flex items-center justify-center mb-2">
                                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                            </div>
                            <p className="text-sm font-heading font-semibold text-slate-800">
                                Nothing due right now
                            </p>
                            <p className="mt-1 text-xs text-slate-500 font-body">
                                We&apos;ll ping you here when something is overdue or due today.
                            </p>
                        </div>
                    )}
                    {items.map((r) => {
                        const overdue = isOverdue(r.due_at);
                        return (
                            <div
                                key={r.id}
                                onClick={goToItem}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        goToItem();
                                    }
                                }}
                                role="button"
                                tabIndex={0}
                                data-testid={`header-reminder-item-${r.id}`}
                                className="w-full text-left flex items-start gap-3 px-4 py-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50/70 transition-colors group cursor-pointer focus:outline-none focus:bg-slate-50/70"
                            >
                                <span
                                    className={`shrink-0 mt-0.5 h-8 w-8 rounded-full flex items-center justify-center border ${overdue ? "bg-rose-50 border-rose-100" : "bg-amber-50 border-amber-100"}`}
                                >
                                    {overdue ? (
                                        <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                                    ) : (
                                        <Bell className="h-3.5 w-3.5 text-amber-600" />
                                    )}
                                </span>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="font-heading text-sm font-semibold text-slate-900 truncate">
                                            {r.title}
                                        </span>
                                        <span
                                            className={`shrink-0 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium border ${TYPE_COLOR[r.reminder_type] || TYPE_COLOR.Other}`}
                                        >
                                            {r.reminder_type}
                                        </span>
                                    </div>
                                    <div
                                        className={`text-[11px] font-body mt-0.5 ${overdue ? "text-rose-600" : "text-slate-500"}`}
                                    >
                                        {formatRelative(r.due_at)}
                                        {r.company_name ? ` · ${r.company_name}` : ""}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => markDone(r, e)}
                                    disabled={busyId === r.id}
                                    data-testid={`header-reminder-done-${r.id}`}
                                    className="shrink-0 h-7 w-7 rounded-full flex items-center justify-center text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                                    aria-label="Mark done"
                                >
                                    <Circle className="h-4 w-4 group-hover:hidden" />
                                    <CheckCircle2 className="h-4 w-4 hidden group-hover:block" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            </PopoverContent>
        </Popover>
    );
};
