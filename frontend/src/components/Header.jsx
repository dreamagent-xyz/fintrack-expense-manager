import React, { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Menu,
    LogOut,
    User as UserIcon,
    Search as SearchIcon,
    Sun,
    Moon,
    Monitor,
    Check,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme, THEMES } from "../context/ThemeContext";
import { CompanySwitcher } from "./CompanySwitcher";
import { RemindersBell } from "./RemindersBell";
import { GlobalSearch, useGlobalSearchShortcut } from "./GlobalSearch";
import { ProfileModal } from "./ProfileModal";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubTrigger,
    DropdownMenuSubContent,
    DropdownMenuPortal,
} from "./ui/dropdown-menu";
import { initials } from "../lib/format";

const THEME_ICON = { light: Sun, dark: Moon, system: Monitor };

export const Header = ({ onOpenMobile }) => {
    const { user, logout } = useAuth();
    const { mode, setMode } = useTheme();
    const navigate = useNavigate();
    const [searchOpen, setSearchOpen] = useState(false);
    const [profileOpen, setProfileOpen] = useState(false);

    const openSearch = useCallback(() => setSearchOpen(true), []);
    useGlobalSearchShortcut(openSearch);

    const ThemeIcon = THEME_ICON[mode] || Sun;

    return (
        <header
            data-testid="app-header"
            className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-slate-950/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 px-4 lg:px-8 print:hidden"
        >
            <button
                type="button"
                onClick={onOpenMobile}
                className="lg:hidden -ml-1 p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                data-testid="header-mobile-menu-button"
                aria-label="Open menu"
            >
                <Menu className="h-5 w-5" />
            </button>

            <CompanySwitcher />

            <button
                type="button"
                onClick={openSearch}
                data-testid="header-search-button"
                className="ml-2 hidden md:flex items-center gap-2 h-9 pl-2.5 pr-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 hover:bg-white dark:hover:bg-slate-800/70 transition-colors text-slate-500 dark:text-slate-400 min-w-[260px]"
                aria-label="Search"
            >
                <SearchIcon className="h-3.5 w-3.5" />
                <span className="text-xs font-body">Search everything…</span>
                <kbd className="ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900">
                    ⌘K
                </kbd>
            </button>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
                <button
                    type="button"
                    onClick={openSearch}
                    data-testid="header-search-icon-button"
                    className="md:hidden h-10 w-10 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                    aria-label="Search"
                >
                    <SearchIcon className="h-4 w-4" />
                </button>
                <RemindersBell />
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            data-testid="user-menu-trigger"
                            className="flex items-center gap-2.5 h-10 pl-1 pr-3 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                            <div className="h-8 w-8 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-heading font-bold text-xs flex items-center justify-center">
                                {initials(user?.full_name || user?.username || "?")}
                            </div>
                            <div className="hidden sm:block text-left">
                                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 font-body leading-tight">
                                    {user?.full_name}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-body">
                                    @{user?.username}
                                </div>
                            </div>
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        sideOffset={8}
                        className="w-60 bg-white dark:bg-slate-950 dark:border-slate-800"
                        data-testid="user-menu"
                    >
                        <DropdownMenuLabel className="font-body">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                {user?.full_name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                                @{user?.username}
                            </div>
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            className="cursor-pointer"
                            onSelect={() => setProfileOpen(true)}
                            data-testid="user-menu-profile"
                        >
                            <UserIcon className="h-4 w-4 mr-2" />
                            My profile
                        </DropdownMenuItem>
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger
                                data-testid="user-menu-theme-trigger"
                                className="cursor-pointer"
                            >
                                <ThemeIcon className="h-4 w-4 mr-2" />
                                <span>Theme</span>
                                <span className="ml-auto text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                    {mode}
                                </span>
                            </DropdownMenuSubTrigger>
                            <DropdownMenuPortal>
                                <DropdownMenuSubContent className="bg-white dark:bg-slate-950 dark:border-slate-800">
                                    {THEMES.map((t) => {
                                        const Icon = THEME_ICON[t];
                                        return (
                                            <DropdownMenuItem
                                                key={t}
                                                onSelect={() => setMode(t)}
                                                data-testid={`theme-option-${t}`}
                                                className="cursor-pointer capitalize"
                                            >
                                                <Icon className="h-4 w-4 mr-2" />
                                                {t}
                                                {mode === t && <Check className="h-3.5 w-3.5 ml-auto text-emerald-600" />}
                                            </DropdownMenuItem>
                                        );
                                    })}
                                </DropdownMenuSubContent>
                            </DropdownMenuPortal>
                        </DropdownMenuSub>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            className="cursor-pointer text-rose-600 focus:text-rose-700"
                            onSelect={() => {
                                logout();
                                navigate("/login", { replace: true });
                            }}
                            data-testid="user-menu-logout"
                        >
                            <LogOut className="h-4 w-4 mr-2" />
                            Log out
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
            <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
        </header>
    );
};
