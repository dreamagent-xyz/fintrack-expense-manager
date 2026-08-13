import React, { useState } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

export const AppShell = () => {
    const [mobileOpen, setMobileOpen] = useState(false);

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors">
            <Sidebar
                mobileOpen={mobileOpen}
                onCloseMobile={() => setMobileOpen(false)}
            />
            <div className="lg:pl-64">
                <Header onOpenMobile={() => setMobileOpen(true)} />
                <main
                    data-testid="app-main"
                    className="px-4 lg:px-8 py-6 lg:py-8 animate-in fade-in-50 duration-300 min-h-[calc(100vh-4rem)] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                    <Outlet />
                </main>
            </div>
        </div>
    );
};
