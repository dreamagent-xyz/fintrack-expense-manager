import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Button } from "../components/ui/button";
import { Loader2, ArrowLeft, ShieldQuestion } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export default function ForgotPassword() {
    const navigate = useNavigate();
    const { resetPassword } = useAuth();
    const [step, setStep] = useState(1); // 1: username, 2: answer+new pw
    const [username, setUsername] = useState("");
    const [question, setQuestion] = useState("");
    const [answer, setAnswer] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const fetchQuestion = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        try {
            const { data } = await api.get(
                `/auth/security-question?username=${encodeURIComponent(username.trim())}`,
            );
            setQuestion(data.security_question);
            setStep(2);
        } catch (err) {
            setError(formatApiError(err, "Account not found."));
        } finally {
            setLoading(false);
        }
    };

    const resetPw = async (e) => {
        e.preventDefault();
        if (newPassword.length < 6) {
            setError("New password must be at least 6 characters.");
            return;
        }
        setLoading(true);
        setError("");
        try {
            await resetPassword({
                username: username.trim(),
                security_answer: answer,
                new_password: newPassword,
            });
            navigate("/dashboard", { replace: true });
        } catch (err) {
            setError(formatApiError(err, "Incorrect answer."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="animate-in fade-in-50 duration-500">
                <Link
                    to="/login"
                    data-testid="forgot-back-link"
                    className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 font-body mb-6 transition-colors"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to sign in
                </Link>

                <span className="inline-block text-[10px] uppercase tracking-[0.2em] text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                    Step {step} of 2
                </span>
                <h1 className="mt-4 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                    {step === 1 ? "Recover your account" : "Verify & set new password"}
                </h1>
                <p className="mt-2 text-slate-500 font-body text-sm">
                    {step === 1
                        ? "Enter your username to see your security question."
                        : "Answer your security question to reset your password."}
                </p>

                {step === 1 && (
                    <form onSubmit={fetchQuestion} className="mt-8 space-y-5">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="forgot-username"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                Username
                            </Label>
                            <Input
                                id="forgot-username"
                                data-testid="forgot-username-input"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder="demo"
                                autoComplete="username"
                                required
                                className="h-11"
                            />
                        </div>

                        {error && (
                            <div
                                data-testid="forgot-error"
                                className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                            >
                                {error}
                            </div>
                        )}

                        <Button
                            type="submit"
                            disabled={loading}
                            data-testid="forgot-continue-button"
                            className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-semibold shadow-emerald transition-all active:scale-[0.98]"
                        >
                            {loading && (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            )}
                            Continue
                        </Button>
                    </form>
                )}

                {step === 2 && (
                    <form onSubmit={resetPw} className="mt-8 space-y-5">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                            <div className="flex items-start gap-2.5">
                                <ShieldQuestion className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0" />
                                <div>
                                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-medium">
                                        Security question
                                    </div>
                                    <div
                                        data-testid="forgot-question"
                                        className="text-sm text-slate-900 font-body mt-0.5"
                                    >
                                        {question}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label
                                htmlFor="forgot-answer"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                Your answer
                            </Label>
                            <Input
                                id="forgot-answer"
                                data-testid="forgot-answer-input"
                                value={answer}
                                onChange={(e) => setAnswer(e.target.value)}
                                placeholder="Case-insensitive"
                                required
                                className="h-11"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label
                                htmlFor="forgot-newpw"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                New password
                            </Label>
                            <Input
                                id="forgot-newpw"
                                data-testid="forgot-newpw-input"
                                type="password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="At least 6 characters"
                                required
                                minLength={6}
                                className="h-11"
                            />
                        </div>

                        {error && (
                            <div
                                data-testid="forgot-error"
                                className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                            >
                                {error}
                            </div>
                        )}

                        <Button
                            type="submit"
                            disabled={loading}
                            data-testid="forgot-reset-button"
                            className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-semibold shadow-emerald transition-all active:scale-[0.98]"
                        >
                            {loading && (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            )}
                            Reset password
                        </Button>

                        <button
                            type="button"
                            onClick={() => {
                                setStep(1);
                                setAnswer("");
                                setNewPassword("");
                                setError("");
                            }}
                            data-testid="forgot-change-username"
                            className="w-full text-center text-sm text-slate-500 hover:text-slate-800 font-body transition-colors"
                        >
                            Use a different username
                        </button>
                    </form>
                )}
            </div>
        </AuthLayout>
    );
}
