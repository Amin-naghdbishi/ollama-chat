import React from "react";
import { AIActivityPhase, AIActivityState } from "../types";
import { Language } from "../lib/i18n";
import { DropletsIndicator } from "./DropletsIndicator";

interface AIStatusIndicatorProps {
  activityState?: AIActivityState | AIActivityPhase;
  language?: Language;
  variant?: "bubble" | "header" | "inline";
  className?: string;
  showIcon?: boolean;
  startedAt?: number;
}

export const AIStatusIndicator: React.FC<AIStatusIndicatorProps> = ({
  activityState = "generating",
  language = "en",
  variant = "inline",
  className = "",
  startedAt,
}) => {
  const phase: AIActivityPhase =
    typeof activityState === "string" ? activityState : activityState?.phase || "generating";

  const isThinkingPhase =
    phase === "thinking" ||
    phase === "reasoning" ||
    phase === "analyzing" ||
    phase === "planning" ||
    phase === "working_through" ||
    phase === "forming_answer";

  const ts =
    startedAt ??
    (typeof activityState === "object" && activityState?.timestamp
      ? activityState.timestamp
      : undefined);

  return (
    <DropletsIndicator
      mode={isThinkingPhase ? "thinking" : "writing"}
      startedAt={ts}
      showElapsed={variant !== "header"}
      compact={variant === "header"}
      language={language}
      className={className}
    />
  );
};
