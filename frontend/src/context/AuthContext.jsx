import React, {
    createContext,
    useContext,
    useEffect,
    useState,
    useCallback,
} from "react";
import { api, setToken, clearToken, getToken, ACTIVE_COMPANY_KEY } from "../lib/api";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    // undefined = loading, null = unauthenticated, object = authenticated
    const [user, setUser] = useState(undefined);

    const hydrate = useCallback(async () => {
        const token = getToken();
        if (!token) {
            setUser(null);
            return;
        }
        try {
            const { data } = await api.get("/auth/me");
            setUser(data);
        } catch {
            clearToken();
            setUser(null);
        }
    }, []);

    useEffect(() => {
        hydrate();
    }, [hydrate]);

    const login = async (username, password) => {
        const { data } = await api.post("/auth/login", { username, password });
        setToken(data.access_token);
        setUser(data.user);
        return data.user;
    };

    const signup = async (payload) => {
        const { data } = await api.post("/auth/signup", payload);
        setToken(data.access_token);
        setUser(data.user);
        return data.user;
    };

    const resetPassword = async (payload) => {
        const { data } = await api.post("/auth/reset-password", payload);
        setToken(data.access_token);
        setUser(data.user);
        return data.user;
    };

    const logout = async () => {
        // Ask the server to invalidate this token too (bumps token_version).
        try {
            await api.post("/auth/logout");
        } catch {
            // Non-blocking: even if the request fails (network etc.) we still
            // clear local state so the UI logs out.
        }
        clearToken();
        localStorage.removeItem(ACTIVE_COMPANY_KEY);
        setUser(null);
    };

    return (
        <AuthContext.Provider
            value={{ user, login, signup, resetPassword, logout, refresh: hydrate }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error("useAuth must be used within AuthProvider");
    return ctx;
};
