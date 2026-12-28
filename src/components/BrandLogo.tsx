import React from "react";

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * Custom Minimal Blue Llama application logo.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ className = "", size = 50 }) => {
  return (
    <img
      src="/logo.png"
      alt="Ollama Chat"
      width={size}
      height={size}
      draggable={false}
      className={`object-contain rounded-[12px] select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
};
