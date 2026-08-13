import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Loader2 } from "lucide-react";

export const ProtectedRoute = ({ children }) => {
    const { user } = useAuth();
    const location = useLocation();

    if (user === undefined) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <div className="flex items-center gap-3 text-slate-500">
                    <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
                    <span className="font-body text-sm">Loading FinTrack Pro…</span>
                </div>
            </div>
        );
    }

    if (user === null) {
        return (
            <Navigate to="/login" replace state={{ from: location.pathname }} />
        );
    }

    return children;
};

export const RedirectIfAuthed = ({ children }) => {
    const { user } = useAuth();
    if (user === undefined) return null;
    if (user) return <Navigate to="/dashboard" replace />;
    return children;
};
