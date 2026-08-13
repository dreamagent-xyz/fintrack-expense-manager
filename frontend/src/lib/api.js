import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API_BASE = `${BACKEND_URL}/api`;

export const TOKEN_KEY = "fintrack_token";
export const ACTIVE_COMPANY_KEY = "fintrack_active_company_id";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export const api = axios.create({
    baseURL: API_BASE,
    headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
    const token = getToken();
    if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Endpoints that can legitimately return 401 for domain reasons (not
// token-expiry) — do NOT auto-logout when these fire.
const NON_AUTH_401_ALLOWLIST = ["/auth/change-password"];

api.interceptors.response.use(
    (r) => r,
    (error) => {
        if (error?.response?.status === 401) {
            const reqUrl = error?.config?.url || "";
            const isAllowlisted = NON_AUTH_401_ALLOWLIST.some((p) =>
                reqUrl.includes(p),
            );
            const path = window.location.pathname;
            const isAuthPage =
                path === "/login" ||
                path === "/signup" ||
                path === "/forgot-password";
            if (!isAuthPage && !isAllowlisted) {
                clearToken();
                localStorage.removeItem(ACTIVE_COMPANY_KEY);
                window.location.href = "/login";
            }
        }
        return Promise.reject(error);
    },
);

export const formatApiError = (err, fallback = "Something went wrong.") => {
    const detail = err?.response?.data?.detail;
    if (detail == null) return err?.message || fallback;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
        return detail
            .map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e)))
            .filter(Boolean)
            .join(" ");
    }
    if (typeof detail === "object" && typeof detail.msg === "string")
        return detail.msg;
    return String(detail);
};
