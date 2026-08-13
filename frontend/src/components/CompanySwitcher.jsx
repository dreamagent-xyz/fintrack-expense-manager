import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuLabel,
} from "./ui/dropdown-menu";
import { Input } from "./ui/input";
import { Check, ChevronsUpDown, Plus, Search, Building2 } from "lucide-react";
import { useCompanies } from "../context/CompanyContext";
import { CompanyLogoBadge } from "./CompanyLogoBadge";

export const CompanySwitcher = ({ onAddCompany }) => {
    const { companies, activeCompany, setActiveCompanyId } = useCompanies();
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return companies;
        return companies.filter(
            (c) =>
                c.name.toLowerCase().includes(q) ||
                (c.gstin || "").toLowerCase().includes(q) ||
                c.industry.toLowerCase().includes(q),
        );
    }, [companies, query]);

    return (
        <DropdownMenu open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    data-testid="company-switcher-trigger"
                    className="group flex items-center gap-3 h-11 px-3 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:shadow-sm transition-all min-w-[220px] max-w-[320px]"
                >
                    {activeCompany ? (
                        <>
                            <CompanyLogoBadge company={activeCompany} size="sm" />
                            <div className="flex-1 min-w-0 text-left">
                                <div className="font-heading text-sm font-semibold text-slate-900 truncate leading-tight">
                                    {activeCompany.name}
                                </div>
                                <div className="text-[10px] text-slate-500 font-body truncate uppercase tracking-wider">
                                    {activeCompany.industry}
                                    {activeCompany.gstin
                                        ? ` · ${activeCompany.gstin}`
                                        : ""}
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center">
                                <Building2 className="h-4 w-4 text-slate-400" />
                            </div>
                            <div className="flex-1 text-left text-sm text-slate-500 font-body">
                                No company selected
                            </div>
                        </>
                    )}
                    <ChevronsUpDown className="h-4 w-4 text-slate-400 group-hover:text-slate-600 transition-colors" />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                sideOffset={8}
                className="w-[320px] bg-white border-slate-200 shadow-lg"
                data-testid="company-switcher-menu"
            >
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-slate-500 font-medium">
                    Switch company
                </DropdownMenuLabel>
                <div className="px-2 pb-2">
                    <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <Input
                            data-testid="company-switcher-search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search companies…"
                            className="h-8 pl-8 text-sm bg-slate-50 border-slate-200"
                        />
                    </div>
                </div>
                <div className="max-h-[280px] overflow-y-auto scrollbar-thin">
                    {filtered.length === 0 && (
                        <div className="px-3 py-6 text-center text-sm text-slate-500 font-body">
                            No companies match.
                        </div>
                    )}
                    {filtered.map((c) => {
                        const isActive = activeCompany?.id === c.id;
                        return (
                            <DropdownMenuItem
                                key={c.id}
                                onSelect={() => {
                                    setActiveCompanyId(c.id);
                                    setOpen(false);
                                }}
                                data-testid={`company-switcher-item-${c.id}`}
                                className="flex items-center gap-2.5 py-2 cursor-pointer"
                            >
                                <CompanyLogoBadge company={c} size="sm" />
                                <div className="flex-1 min-w-0">
                                    <div className="text-sm font-medium text-slate-900 truncate">
                                        {c.name}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate uppercase tracking-wider">
                                        {c.industry}
                                        {c.gstin ? ` · ${c.gstin}` : ""}
                                    </div>
                                </div>
                                {isActive && (
                                    <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                                )}
                            </DropdownMenuItem>
                        );
                    })}
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                    onSelect={() => {
                        setOpen(false);
                        if (onAddCompany) onAddCompany();
                        else navigate("/companies");
                    }}
                    data-testid="company-switcher-add"
                    className="text-emerald-700 font-medium cursor-pointer"
                >
                    <Plus className="h-4 w-4 mr-2" />
                    Register new company
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};
