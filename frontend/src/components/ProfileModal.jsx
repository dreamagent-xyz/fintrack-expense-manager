import React, { useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Button } from "./ui/button";
import { Loader2, User as UserIcon, KeyRound, Eye, EyeOff, Check } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { setToken } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { toast } from "sonner";

export const ProfileModal = ({ open, onOpenChange }) => {
    const { user, refresh } = useAuth();
    const [fullName, setFullName] = useState("");
    const [savingName, setSavingName] = useState(false);
    const [nameError, setNameError] = useState("");
    const [nameOK, setNameOK] = useState(false);

    // Change password state
    const [currentPw, setCurrentPw] = useState("");
    const [newPw, setNewPw] = useState("");
    const [showCurrent, setShowCurrent] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const [pwError, setPwError] = useState("");
    const [pwOK, setPwOK] = useState(false);
    const [savingPw, setSavingPw] = useState(false);

    useEffect(() => {
        if (open) {
            setFullName(user?.full_name || "");
            setNameError("");
            setNameOK(false);
            setCurrentPw("");
            setNewPw("");
            setPwError("");
            setPwOK(false);
        }
    }, [open, user]);

    const saveName = async (e) => {
        e.preventDefault();
        setNameError("");
        setNameOK(false);
        const trimmed = fullName.trim();
        if (trimmed.length < 2) {
            setNameError("Enter at least 2 characters.");
            return;
        }
        setSavingName(true);
        try {
            await api.patch("/auth/profile", { full_name: trimmed });
            await refresh();
            setNameOK(true);
            toast.success("Profile updated");
        } catch (err) {
            setNameError(formatApiError(err));
        } finally {
            setSavingName(false);
        }
    };

    const changePassword = async (e) => {
        e.preventDefault();
        setPwError("");
        setPwOK(false);
        if (newPw.length < 6) {
            setPwError("New password must be at least 6 characters.");
            return;
        }
        if (currentPw === newPw) {
            setPwError("New password must differ from current.");
            return;
        }
        setSavingPw(true);
        try {
            const { data } = await api.post("/auth/change-password", {
                current_password: currentPw,
                new_password: newPw,
            });
            // Backend bumps token_version → old token is now dead. Store the
            // fresh token it returned so the user stays logged in.
            if (data?.access_token) {
                setToken(data.access_token);
            }
            setPwOK(true);
            toast.success("Password changed");
            setCurrentPw("");
            setNewPw("");
        } catch (err) {
            setPwError(formatApiError(err));
        } finally {
            setSavingPw(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid="profile-modal"
                className="bg-white dark:bg-slate-950 sm:max-w-md border border-slate-200 dark:border-slate-800"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900 dark:text-slate-100">
                        My profile
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500 dark:text-slate-400">
                        Update your display name and account password.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={saveName} className="space-y-3 pt-2">
                    <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                        <UserIcon className="h-3.5 w-3.5" /> Profile
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-medium">
                            Full name
                        </Label>
                        <Input
                            data-testid="profile-fullname-input"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="h-11"
                            required
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-medium">
                            Username
                        </Label>
                        <Input value={`@${user?.username || ""}`} disabled className="h-11 opacity-60" />
                    </div>
                    {nameError && (
                        <div className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-900/40 rounded-md px-3 py-2">
                            {nameError}
                        </div>
                    )}
                    {nameOK && (
                        <div className="text-sm text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-900/40 rounded-md px-3 py-2 flex items-center gap-2">
                            <Check className="h-4 w-4" /> Profile updated.
                        </div>
                    )}
                    <div className="flex justify-end">
                        <Button
                            type="submit"
                            disabled={savingName}
                            data-testid="profile-save-name-button"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {savingName && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Save profile
                        </Button>
                    </div>
                </form>

                <hr className="my-2 border-slate-200 dark:border-slate-800" />

                <form onSubmit={changePassword} className="space-y-3">
                    <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                        <KeyRound className="h-3.5 w-3.5" /> Change password
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-medium">
                            Current password
                        </Label>
                        <div className="relative">
                            <Input
                                data-testid="profile-current-password"
                                type={showCurrent ? "text" : "password"}
                                value={currentPw}
                                onChange={(e) => setCurrentPw(e.target.value)}
                                className="h-11 pr-10"
                                required
                            />
                            <button
                                type="button"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                                onClick={() => setShowCurrent((v) => !v)}
                                aria-label="Toggle password visibility"
                            >
                                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-medium">
                            New password
                        </Label>
                        <div className="relative">
                            <Input
                                data-testid="profile-new-password"
                                type={showNew ? "text" : "password"}
                                value={newPw}
                                onChange={(e) => setNewPw(e.target.value)}
                                minLength={6}
                                className="h-11 pr-10"
                                required
                            />
                            <button
                                type="button"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                                onClick={() => setShowNew((v) => !v)}
                                aria-label="Toggle password visibility"
                            >
                                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                    </div>
                    {pwError && (
                        <div className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-900/40 rounded-md px-3 py-2" data-testid="profile-pw-error">
                            {pwError}
                        </div>
                    )}
                    {pwOK && (
                        <div className="text-sm text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-900/40 rounded-md px-3 py-2 flex items-center gap-2" data-testid="profile-pw-success">
                            <Check className="h-4 w-4" /> Password changed. Use the new password next login.
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onOpenChange(false)}
                            data-testid="profile-close-button"
                        >
                            Close
                        </Button>
                        <Button
                            type="submit"
                            disabled={savingPw}
                            data-testid="profile-change-password-button"
                            className="bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-white"
                        >
                            {savingPw && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Change password
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
