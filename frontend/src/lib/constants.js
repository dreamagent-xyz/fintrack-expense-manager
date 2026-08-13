export const INDUSTRIES = [
    "Retail",
    "Manufacturing",
    "Services",
    "IT",
    "Construction",
    "Trading",
    "Other",
];

// Order must match backend LOGO_COLORS
export const LOGO_COLORS = [
    {
        id: "emerald",
        name: "Emerald",
        hex: "#10B981",
        bg: "#ECFDF5",
        text: "#047857",
    },
    {
        id: "royal_blue",
        name: "Royal Blue",
        hex: "#2563EB",
        bg: "#EFF6FF",
        text: "#1D4ED8",
    },
    {
        id: "indigo",
        name: "Indigo",
        hex: "#6366F1",
        bg: "#EEF2FF",
        text: "#4338CA",
    },
    {
        id: "violet",
        name: "Violet",
        hex: "#8B5CF6",
        bg: "#F5F3FF",
        text: "#6D28D9",
    },
    {
        id: "amber",
        name: "Amber",
        hex: "#F59E0B",
        bg: "#FEF3C7",
        text: "#B45309",
    },
    {
        id: "rose",
        name: "Rose",
        hex: "#F43F5E",
        bg: "#FFF1F2",
        text: "#BE123C",
    },
    {
        id: "teal",
        name: "Teal",
        hex: "#0D9488",
        bg: "#F0FDFA",
        text: "#0F766E",
    },
    {
        id: "slate",
        name: "Slate",
        hex: "#475569",
        bg: "#F1F5F9",
        text: "#1E293B",
    },
];

export const LOGO_COLOR_MAP = Object.fromEntries(
    LOGO_COLORS.map((c) => [c.id, c]),
);

export const getLogoColor = (id) =>
    LOGO_COLOR_MAP[id] || LOGO_COLOR_MAP.emerald;
