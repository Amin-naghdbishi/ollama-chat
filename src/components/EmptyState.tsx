import React, { useMemo } from "react";
import { Language, isRtlText } from "../lib/i18n";
import { BrandLogo } from "./BrandLogo";

interface EmptyStateProps {
  language?: Language;
}

const WELCOME_SENTENCES_EN = [
  "How can I help you today?",
  "What’s on your mind?",
  "What would you like to explore?",
  "What can we work on together?",
  "What would you like to know?",
  "What shall we create today?",
];

const WELCOME_SENTENCES_FA = [
  "امروز چطور می‌توانم کمکتان کنم؟",
  "به چه موضوعی فکر می‌کنید؟",
  "دوست دارید چه چیزی را بررسی کنیم؟",
  "روی چه کاری می‌توانیم با هم کار کنیم؟",
  "دوست دارید چه چیزی بدانید؟",
  "امروز چه چیزی خلق کنیم؟",
];

export const EmptyState: React.FC<EmptyStateProps> = ({
  language = "en",
}) => {
  const greeting = useMemo(() => {
    const list = language === "fa" ? WELCOME_SENTENCES_FA : WELCOME_SENTENCES_EN;
    const randomIndex = Math.floor(Math.random() * list.length);
    return list[randomIndex];
  }, [language]);

  const isRtl = language === "fa" || isRtlText(greeting);

  return (
    <div className="w-full flex flex-col items-center justify-center select-none text-center animate-fadeIn">
      <div
        dir={isRtl ? "rtl" : "ltr"}
        className="flex flex-row items-center justify-center gap-2 max-w-[680px]"
      >
        <BrandLogo size={63} className="hidden sm:block shrink-0 w-[63px] h-[63px]" />
        <h1 className="font-serif-display text-[30px] sm:text-[36px] font-medium text-[var(--text)] text-center leading-[1.28] tracking-[-0.02em] [text-wrap:balance] select-none">
          {greeting}
        </h1>
      </div>
    </div>
  );
};
