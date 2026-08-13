import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Button } from "../components/ui/button";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { formatApiError } from "../lib/api";

export default function Login() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [showPw, setShowPw] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const from = location.state?.from || "/dashboard";

    const submit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        try {
            await login(username.trim(), password);
            navigate(from, { replace: true });
        } catch (err) {
            setError(formatApiError(err, "Login failed."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="animate-in fade-in-50 duration-500">
                <span className="inline-block text-[10px] uppercase tracking-[0.2em] text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                    Welcome back
                </span>
                <h1 className="mt-4 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                    Sign in to FinTrack Pro
                </h1>
                <p className="mt-2 text-slate-500 font-body text-sm">
                    Enter your credentials to access your business dashboard.
                </p>

                <form onSubmit={submit} className="mt-8 space-y-5">
                    <div className="space-y-1.5">
                        <Label
                            htmlFor="login-username"
                            className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                        >
                            Username
                        </Label>
                        <Input
                            id="login-username"
                            data-testid="login-username-input"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="demo"
                            autoComplete="username"
                            required
                            className="h-11"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <Label
                                htmlFor="login-password"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                Password
                            </Label>
                            <Link
                                to="/forgot-password"
                                data-testid="login-forgot-link"
                                className="text-xs text-emerald-700 hover:text-emerald-800 font-medium"
                            >
                                Forgot password?
                            </Link>
                        </div>
                        <div className="relative">
                            <Input
                                id="login-password"
                                data-testid="login-password-input"
                                type={showPw ? "text" : "password"}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="••••••••"
                                autoComplete="current-password"
                                required
                                className="h-11 pr-10"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPw((v) => !v)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                                aria-label={showPw ? "Hide password" : "Show password"}
                                data-testid="login-toggle-password"
                            >
                                {showPw ? (
                                    <EyeOff className="h-4 w-4" />
                                ) : (
                                    <Eye className="h-4 w-4" />
                                )}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <div
                            data-testid="login-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}

                    <Button
                        type="submit"
                        disabled={loading}
                        data-testid="login-submit-button"
                        className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-semibold shadow-emerald transition-all active:scale-[0.98]"
                    >
                        {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        Sign in
                    </Button>
                </form>

                <div className="mt-8 text-sm text-slate-500 font-body text-center">
                    New to FinTrack Pro?{" "}
                    <Link
                        to="/signup"
                        data-testid="login-signup-link"
                        className="text-emerald-700 hover:text-emerald-800 font-medium"
                    >
                        Create an account
                    </Link>
                </div>

                <div className="mt-6 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-500 font-body">
                    <div className="font-medium text-slate-700 mb-1">
                        Demo account
                    </div>
                    Username: <span className="text-slate-800">demo</span> · Password:{" "}
                    <span className="text-slate-800">Demo@123</span>
                </div>

                <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-2.5" data-testid="login-feature-grid">
                    {[
                        { label: "Multi-company", icon: "🏢" },
                        { label: "Payroll", icon: "💼" },
                        { label: "EMI tracking", icon: "📊" },
                        { label: "Reports", icon: "📈" },
                    ].map((f) => (
                        <div
                            key={f.label}
                            className="rounded-xl border border-slate-200 bg-white px-2.5 py-3 text-center hover:border-emerald-300 transition-colors"
                            data-testid={`login-feature-${f.label.toLowerCase().replace(/\s|-/g, "")}`}
                        >
                            <div className="text-base" aria-hidden>{f.icon}</div>
                            <div className="mt-1 text-[11px] font-medium text-slate-700 font-body">
                                {f.label}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </AuthLayout>
    );
}
