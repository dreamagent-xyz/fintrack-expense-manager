import React from "react";
import { Button } from "./ui/button";

export const EmptyState = ({
    icon: Icon,
    title,
    description,
    actionLabel,
    onAction,
    testid,
    tone = "default",
}) => {
    const iconBg = tone === "muted" ? "bg-slate-100" : "bg-emerald-50";
    const iconClr = tone === "muted" ? "text-slate-400" : "text-emerald-600";
    return (
        <div
            data-testid={testid}
            className="px-6 py-14 text-center animate-in fade-in-50 duration-300"
        >
            {Icon && (
                <div
                    className={`h-14 w-14 rounded-2xl ${iconBg} border border-slate-200 flex items-center justify-center mx-auto`}
                >
                    <Icon className={`h-6 w-6 ${iconClr}`} />
                </div>
            )}
            <div className="mt-4 font-heading text-base font-semibold text-slate-900">
                {title}
            </div>
            {description && (
                <div className="mt-1 text-sm text-slate-500 font-body max-w-md mx-auto">
                    {description}
                </div>
            )}
            {actionLabel && onAction && (
                <Button
                    onClick={onAction}
                    data-testid={testid ? `${testid}-action` : undefined}
                    className="mt-5 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                    {actionLabel}
                </Button>
            )}
        </div>
    );
};
