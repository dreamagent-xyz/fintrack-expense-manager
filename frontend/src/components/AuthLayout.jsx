import React from "react";
import { ShieldCheck, TrendingUp, Wallet } from "lucide-react";

export const AuthLayout = ({ children }) => {
    return (
        <div className="min-h-screen w-full grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] bg-slate-50">
            {/* Left brand panel */}
            <aside className="hidden lg:flex flex-col justify-between relative overflow-hidden emerald-mesh text-slate-100 p-12">
                <div className="absolute inset-0 noise-overlay opacity-40 pointer-events-none" />
                <div className="relative z-10">
                    <div className="flex items-center gap-3">
                        <div className="h-11 w-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center backdrop-blur-sm">
                            <Wallet className="h-6 w-6 text-emerald-300" />
                        </div>
                        <div>
                            <div className="font-heading text-xl font-bold tracking-tight text-white">
                                FinTrack Pro
                            </div>
                            <div className="text-xs uppercase tracking-[0.2em] text-emerald-300/80 font-medium">
                                Business Finance OS
                            </div>
                        </div>
                    </div>
                </div>
                <div className="relative z-10 space-y-8">
                    <div>
                        <h1 className="font-heading text-4xl xl:text-5xl font-extrabold leading-tight text-white">
                            Run every company
                            <br />
                            from{" "}
                            <span className="text-emerald-300">one dashboard.</span>
                        </h1>
                        <p className="mt-4 max-w-md text-slate-300/90 font-body text-base leading-relaxed">
                            Track expenses, income, salaries, loans, assets and
                            projects across all your businesses — in Indian rupees,
                            with the clarity of a founder-grade ledger.
                        </p>
                    </div>
                    <ul className="space-y-3 font-body text-sm text-slate-200/90">
                        <li className="flex items-start gap-3">
                            <TrendingUp className="h-4 w-4 mt-0.5 text-emerald-300" />
                            <span>Multi-company financial rollups in ₹ INR</span>
                        </li>
                        <li className="flex items-start gap-3">
                            <ShieldCheck className="h-4 w-4 mt-0.5 text-emerald-300" />
                            <span>Private, self-hosted — your data stays yours</span>
                        </li>
                        <li className="flex items-start gap-3">
                            <Wallet className="h-4 w-4 mt-0.5 text-emerald-300" />
                            <span>Expenses, EMI, assets & payroll — unified</span>
                        </li>
                    </ul>
                </div>
                <div className="relative z-10 text-xs text-slate-400 font-body">
                    © {new Date().getFullYear()} FinTrack Pro · Phase 1
                </div>
            </aside>

            {/* Right form panel */}
            <main className="flex flex-col justify-center items-center px-6 py-12 lg:px-16">
                <div className="w-full max-w-md">
                    <div className="lg:hidden mb-8 flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                            <Wallet className="h-5 w-5 text-emerald-600" />
                        </div>
                        <div>
                            <div className="font-heading text-lg font-bold text-slate-900">
                                FinTrack Pro
                            </div>
                            <div className="text-[10px] uppercase tracking-[0.2em] text-emerald-700 font-medium">
                                Business Finance OS
                            </div>
                        </div>
                    </div>
                    {children}
                </div>
            </main>
        </div>
    );
};
