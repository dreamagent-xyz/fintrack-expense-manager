// Indian Rupee formatter with Indian digit grouping (₹1,23,456.50)
export const formatINR = (amount) => {
    if (amount === null || amount === undefined || isNaN(Number(amount))) {
        return "₹0.00";
    }
    return (
        "₹" +
        Number(amount).toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })
    );
};

export const formatDate = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    } catch {
        return "—";
    }
};

export const initials = (name = "") => {
    return name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || "")
        .join("") || "?";
};
