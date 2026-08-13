import React from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { ArrowRight } from "lucide-react";

export default function Placeholder({
    title,
    description,
    Icon,
    testidKey,
}) {
    const navigate = useNavigate();
    return (
        <div
            className="max-w-3xl mx-auto py-8 lg:py-12"
            data-testid={`placeholder-${testidKey}`}
        >
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 lg:p-14 text-center shadow-sm">
                <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-700 font-semibold bg-emerald-50 px-3 py-1 rounded-full">
                    Coming in Phase 2
                </div>
                {Icon && (
                    <div className="mt-6 h-16 w-16 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto">
                        <Icon className="h-7 w-7 text-emerald-600" />
                    </div>
                )}
                <h1 className="mt-6 font-heading text-3xl font-bold tracking-tight text-slate-900">
                    {title}
                </h1>
                <p className="mt-3 text-slate-500 font-body max-w-md mx-auto">
                    {description}
                </p>
                <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Button
                        onClick={() => navigate("/dashboard")}
                        variant="outline"
                        data-testid={`placeholder-${testidKey}-back`}
                        className="border-slate-300"
                    >
                        Back to dashboard
                        <ArrowRight className="h-4 w-4 ml-1" />
                    </Button>
                </div>
            </div>
        </div>
    );
}
