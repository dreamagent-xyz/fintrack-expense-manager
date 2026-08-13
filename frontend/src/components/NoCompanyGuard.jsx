import React from "react";
import { Building2, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "./ui/button";
import { useCompanies } from "../context/CompanyContext";

// Renders a friendly prompt when the user has no active company selected
// (e.g. brand-new signup). Returns null when a company is active.
export const NoCompanyGuard = ({ children, testid }) => {
    const { activeCompany, companies, loading } = useCompanies();
    const navigate = useNavigate();

    if (loading && companies.length === 0) {
        return (
            <div
                data-testid="page-loading"
                className="py-16 text-center text-sm text-slate-500 font-body"
            >
                Loading…
            </div>
        );
    }

    if (!activeCompany) {
        return (
            <div
                data-testid={testid || "no-company-guard"}
                className="max-w-2xl mx-auto py-12 lg:py-16"
            >
                <div className="rounded-2xl border border-slate-200 bg-white p-10 lg:p-12 text-center shadow-sm">
                    <div className="h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto">
                        <Building2 className="h-6 w-6 text-emerald-600" />
                    </div>
                    <h2 className="mt-5 font-heading text-2xl font-bold text-slate-900">
                        Register a company first
                    </h2>
                    <p className="mt-2 text-slate-500 font-body max-w-md mx-auto">
                        Every entry in FinTrack Pro belongs to a company. Add your
                        first business to start tracking finances.
                    </p>
                    <Button
                        onClick={() => navigate("/companies")}
                        data-testid="no-company-cta"
                        className="mt-6 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                        <Plus className="h-4 w-4 mr-1.5" />
                        Go to Companies
                    </Button>
                </div>
            </div>
        );
    }

    return children;
};
