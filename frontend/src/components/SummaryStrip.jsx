import React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "../lib/utils.js";

export const SummaryCard = ({
    label,
    value,
    icon: Icon,
    accent,
    testid,
    hint,
    trend,
}) => {
    let TrendIcon = Minus;
    let trendClass = "text-slate-400";
    if (trend !== null && trend !== undefined) {
        if (trend > 0) {
            TrendIcon = TrendingUp;
            trendClass = "text-emerald-600";
        } else if (trend < 0) {
            TrendIcon = TrendingDown;
            trendClass = "text-rose-600";
        }
    }
    return (
        <div
            data-testid={testid}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card hover:shadow-lift hover:-translate-y-0.5 transition-all duration-200"
        >
            <div className="flex items-start justify-between">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                    {label}
                </div>
                {Icon && (
                    <div
                        className="h-9 w-9 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: accent?.bg, color: accent?.text }}
                    >
                        <Icon className="h-4 w-4" />
                    </div>
                )}
            </div>
            <div className="mt-3 font-heading text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {value}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
                {trend !== null && trend !== undefined && (
                    <span
                        className={cn(
                            "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
                            trendClass,
                        )}
                    >
                        <TrendIcon className="h-3 w-3" />
                        {Math.abs(trend).toFixed(1)}%
                    </span>
                )}
                {hint && (
                    <span className="text-xs text-slate-500 font-body">{hint}</span>
                )}
            </div>
        </div>
    );
};

export const SummaryStrip = ({ children }) => (
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
        {children}
    </section>
);
