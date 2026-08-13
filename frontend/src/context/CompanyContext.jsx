import React, {
    createContext,
    useContext,
    useEffect,
    useState,
    useCallback,
} from "react";
import { api, ACTIVE_COMPANY_KEY } from "../lib/api";
import { useAuth } from "./AuthContext";

const CompanyContext = createContext(null);

export const CompanyProvider = ({ children }) => {
    const { user } = useAuth();
    const [companies, setCompanies] = useState([]);
    const [activeCompanyId, setActiveCompanyIdState] = useState(
        () => localStorage.getItem(ACTIVE_COMPANY_KEY) || null,
    );
    const [loading, setLoading] = useState(false);

    const setActiveCompanyId = useCallback((id) => {
        setActiveCompanyIdState(id);
        if (id) localStorage.setItem(ACTIVE_COMPANY_KEY, id);
        else localStorage.removeItem(ACTIVE_COMPANY_KEY);
    }, []);

    const refresh = useCallback(async () => {
        if (!user) return [];
        setLoading(true);
        try {
            const { data } = await api.get("/companies");
            setCompanies(data);
            // Ensure activeCompanyId is valid, else pick first
            const stored = localStorage.getItem(ACTIVE_COMPANY_KEY);
            const valid = data.find((c) => c.id === stored);
            if (valid) {
                setActiveCompanyIdState(valid.id);
            } else if (data.length > 0) {
                setActiveCompanyId(data[0].id);
            } else {
                setActiveCompanyId(null);
            }
            return data;
        } finally {
            setLoading(false);
        }
    }, [user, setActiveCompanyId]);

    useEffect(() => {
        if (user) {
            refresh();
        } else if (user === null) {
            setCompanies([]);
            setActiveCompanyIdState(null);
        }
    }, [user, refresh]);

    const activeCompany =
        companies.find((c) => c.id === activeCompanyId) || null;

    return (
        <CompanyContext.Provider
            value={{
                companies,
                activeCompany,
                activeCompanyId,
                setActiveCompanyId,
                refresh,
                loading,
            }}
        >
            {children}
        </CompanyContext.Provider>
    );
};

export const useCompanies = () => {
    const ctx = useContext(CompanyContext);
    if (!ctx) throw new Error("useCompanies must be used within CompanyProvider");
    return ctx;
};
