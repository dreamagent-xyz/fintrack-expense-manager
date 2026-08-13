import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import {
    LayoutDashboard,
    Building2,
    TrendingDown,
    TrendingUp,
    ShoppingBag,
    Users,
    Landmark,
    Building,
    Briefcase,
    PieChart,
    FileText,
    Bell,
    BarChart3,
    Wallet,
    X,
} from "lucide-react";
import { cn } from "../lib/utils.js";

export const NAV_ITEMS = [
    { name: "Dashboard", path: "/dashboard", icon: LayoutDashboard, testid: "dashboard" },
    { name: "Companies", path: "/companies", icon: Building2, testid: "companies" },
    { name: "Expenses", path: "/expenses", icon: TrendingDown, testid: "expenses" },
    { name: "Income / Sales", path: "/income", icon: TrendingUp, testid: "income" },
    { name: "Purchases", path: "/purchases", icon: ShoppingBag, testid: "purchases" },
    { name: "Employees & Salary", path: "/employees", icon: Users, testid: "employees" },
    { name: "Loans & EMI", path: "/loans", icon: Landmark, testid: "loans" },
    { name: "Assets & Property", path: "/assets", icon: Building, testid: "assets" },
    { name: "Projects", path: "/projects", icon: Briefcase, testid: "projects" },
    { name: "Budgets", path: "/budgets", icon: PieChart, testid: "budgets" },
    { name: "Notes", path: "/notes", icon: FileText, testid: "notes" },
    { name: "Reminders", path: "/reminders", icon: Bell, testid: "reminders" },
    { name: "Reports", path: "/reports", icon: BarChart3, testid: "reports" },
];

const NavList = ({ onNavigate }) => (
    <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
                <NavLink
                    key={item.path}
                    to={item.path}
                    end
                    onClick={onNavigate}
                    data-testid={`sidebar-nav-${item.testid}`}
                    className={({ isActive }) =>
                        cn(
                            "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-body transition-all duration-150 border-l-2",
                            isActive
                                ? "bg-slate-800/80 text-emerald-300 border-emerald-400 font-medium"
                                : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border-transparent",
                        )
                    }
                >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.name}</span>
                </NavLink>
            );
        })}
    </nav>
);

export const Sidebar = ({ mobileOpen, onCloseMobile }) => {
    return (
        <>
            {/* Desktop sidebar */}
            <aside
                className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-[#0F172A] border-r border-slate-800 z-30"
                data-testid="sidebar-desktop"
            >
                <SidebarHeader />
                <NavList />
                <SidebarFooter />
            </aside>

            {/* Mobile drawer */}
            {mobileOpen && (
                <div className="lg:hidden fixed inset-0 z-40" data-testid="sidebar-mobile-overlay">
                    <div
                        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
                        onClick={onCloseMobile}
                    />
                    <aside className="absolute inset-y-0 left-0 w-72 flex flex-col bg-[#0F172A] border-r border-slate-800 animate-in slide-in-from-left duration-200">
                        <SidebarHeader onClose={onCloseMobile} />
                        <NavList onNavigate={onCloseMobile} />
                        <SidebarFooter />
                    </aside>
                </div>
            )}
        </>
    );
};

const SidebarHeader = ({ onClose }) => (
    <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <Wallet className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
                <div className="font-heading text-[15px] font-bold tracking-tight text-white leading-none">
                    FinTrack Pro
                </div>
                <div className="text-[9px] uppercase tracking-[0.2em] text-emerald-400/80 font-medium mt-1">
                    Business Finance
                </div>
            </div>
        </div>
        {onClose && (
            <button
                onClick={onClose}
                className="text-slate-400 hover:text-white transition-colors"
                data-testid="sidebar-close-mobile"
                aria-label="Close menu"
            >
                <X className="h-5 w-5" />
            </button>
        )}
    </div>
);

const SidebarFooter = () => (
    <div className="px-5 py-4 border-t border-slate-800 text-[11px] text-slate-500 font-body">
        <div className="flex items-center justify-between">
            <span>Phase 1 · v1.0</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-400/90">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live
            </span>
        </div>
    </div>
);
