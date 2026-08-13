import React from "react";
import { getLogoColor } from "../lib/constants";
import { initials } from "../lib/format";

export const CompanyLogoBadge = ({ company, size = "md", className = "" }) => {
    const color = getLogoColor(company?.logo_color);
    const dims =
        size === "sm"
            ? "h-8 w-8 text-xs"
            : size === "lg"
              ? "h-14 w-14 text-lg"
              : "h-10 w-10 text-sm";
    return (
        <div
            className={`${dims} rounded-xl flex items-center justify-center font-heading font-bold shrink-0 ${className}`}
            style={{
                backgroundColor: color.bg,
                color: color.text,
                boxShadow: `inset 0 0 0 1px ${color.hex}22`,
            }}
            aria-hidden="true"
        >
            {initials(company?.name || "?")}
        </div>
    );
};
