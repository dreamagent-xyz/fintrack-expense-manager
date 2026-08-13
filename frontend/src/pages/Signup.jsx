import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Button } from "../components/ui/button";
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "../components/ui/select";
import { Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, formatApiError } from "../lib/api";

export default function Signup() {
    const { signup } = useAuth();
    const navigate = useNavigate();
    const [questions, setQuestions] = useState([]);
    const [form, setForm] = useState({
        username: "",
        full_name: "",
        password: "",
        security_question: "",
        security_answer: "",
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        api.get("/auth/security-questions")
            .then(({ data }) => {
                setQuestions(data.questions);
                setForm((f) => ({
                    ...f,
                    security_question: data.questions[0],
                }));
            })
            .catch(() => {});
    }, []);

    const setField = (key) => (e) =>
        setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        if (!form.username || form.username.length < 3) {
            setError("Username must be at least 3 characters.");
            return;
        }
        if (form.password.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }
        if (!form.security_answer.trim()) {
            setError("Please answer the security question.");
            return;
        }
        setLoading(true);
        try {
            await signup(form);
            navigate("/dashboard", { replace: true });
        } catch (err) {
            setError(formatApiError(err, "Signup failed."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="animate-in fade-in-50 duration-500">
                <span className="inline-block text-[10px] uppercase tracking-[0.2em] text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">
                    Create account
                </span>
                <h1 className="mt-4 font-heading text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                    Start managing your businesses
                </h1>
                <p className="mt-2 text-slate-500 font-body text-sm">
                    No credit card. No email needed. Just pick a username.
                </p>

                <form onSubmit={submit} className="mt-8 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="signup-username"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                Username *
                            </Label>
                            <Input
                                id="signup-username"
                                data-testid="signup-username-input"
                                value={form.username}
                                onChange={setField("username")}
                                placeholder="jsharma"
                                autoComplete="username"
                                required
                                minLength={3}
                                maxLength={30}
                                className="h-11"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="signup-fullname"
                                className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                            >
                                Full name *
                            </Label>
                            <Input
                                id="signup-fullname"
                                data-testid="signup-fullname-input"
                                value={form.full_name}
                                onChange={setField("full_name")}
                                placeholder="Jai Sharma"
                                autoComplete="name"
                                required
                                className="h-11"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label
                            htmlFor="signup-password"
                            className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                        >
                            Password *
                        </Label>
                        <Input
                            id="signup-password"
                            data-testid="signup-password-input"
                            type="password"
                            value={form.password}
                            onChange={setField("password")}
                            placeholder="At least 6 characters"
                            autoComplete="new-password"
                            required
                            minLength={6}
                            className="h-11"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 font-medium">
                            Security question *
                        </Label>
                        <Select
                            value={form.security_question}
                            onValueChange={setField("security_question")}
                        >
                            <SelectTrigger
                                data-testid="signup-security-question-select"
                                className="h-11"
                            >
                                <SelectValue placeholder="Select a question" />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                {questions.map((q) => (
                                    <SelectItem
                                        key={q}
                                        value={q}
                                        data-testid={`security-question-option-${questions.indexOf(q)}`}
                                    >
                                        {q}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <Label
                            htmlFor="signup-answer"
                            className="text-xs uppercase tracking-wider text-slate-500 font-medium"
                        >
                            Answer *
                        </Label>
                        <Input
                            id="signup-answer"
                            data-testid="signup-security-answer-input"
                            value={form.security_answer}
                            onChange={setField("security_answer")}
                            placeholder="Your answer (case-insensitive)"
                            required
                            className="h-11"
                        />
                        <p className="text-[11px] text-slate-500 font-body">
                            Used to reset your password — since we don&apos;t ask for
                            email.
                        </p>
                    </div>

                    {error && (
                        <div
                            data-testid="signup-error"
                            className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body"
                        >
                            {error}
                        </div>
                    )}

                    <Button
                        type="submit"
                        disabled={loading}
                        data-testid="signup-submit-button"
                        className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-semibold shadow-emerald transition-all active:scale-[0.98]"
                    >
                        {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        Create account
                    </Button>
                </form>

                <div className="mt-8 text-sm text-slate-500 font-body text-center">
                    Already have an account?{" "}
                    <Link
                        to="/login"
                        data-testid="signup-login-link"
                        className="text-emerald-700 hover:text-emerald-800 font-medium"
                    >
                        Sign in
                    </Link>
                </div>
            </div>
        </AuthLayout>
    );
}
