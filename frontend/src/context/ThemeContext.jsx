import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
} from "react";

const ThemeContext = createContext(null);
const STORAGE_KEY = "fintrack_theme";
export const THEMES = ["light", "dark", "system"];

const applyTheme = (mode) => {
    const root = document.documentElement;
    let effective = mode;
    if (mode === "system") {
        effective = window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
    }
    if (effective === "dark") {
        root.classList.add("dark");
    } else {
        root.classList.remove("dark");
    }
    root.dataset.theme = effective;
    root.dataset.themeMode = mode;
};

export const ThemeProvider = ({ children }) => {
    const [mode, setModeState] = useState(() => {
        const stored = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
        if (stored && THEMES.includes(stored)) return stored;
        return "light";
    });

    // Apply on mount and whenever mode changes
    useEffect(() => {
        applyTheme(mode);
    }, [mode]);

    // Listen to system changes when in "system" mode
    useEffect(() => {
        if (mode !== "system") return undefined;
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const handler = () => applyTheme("system");
        mq.addEventListener("change", handler);
        return () => mq.removeEventListener("change", handler);
    }, [mode]);

    const setMode = useCallback((next) => {
        if (!THEMES.includes(next)) return;
        localStorage.setItem(STORAGE_KEY, next);
        setModeState(next);
    }, []);

    return (
        <ThemeContext.Provider value={{ mode, setMode }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
    return ctx;
};
