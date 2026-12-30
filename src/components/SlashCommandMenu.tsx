import React, { useEffect, useRef } from "react";
import { SlashCommandDefinition, SlashCommandOption } from "../lib/slashCommands";
import { Language } from "../lib/i18n";

export type SlashMenuItem =
  | { kind: "command"; command: SlashCommandDefinition }
  | { kind: "option"; command: SlashCommandDefinition; option: SlashCommandOption };

interface SlashCommandMenuProps {
  items: SlashMenuItem[];
  activeIndex: number;
  language: Language;
  headerCommand?: SlashCommandDefinition | null;
  onHoverIndex: (index: number) => void;
  onSelect: (item: SlashMenuItem, trigger: "click" | "enter" | "tab") => void;
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  items,
  activeIndex,
  language,
  onHoverIndex,
  onSelect,
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const isFa = language === "fa";

  useEffect(() => {
    const activeEl = itemRefs.current[activeIndex];
    if (activeEl && listRef.current) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, items.length]);

  return (
    <div
      role="listbox"
      aria-label={isFa ? "پیشنهادهای دستور" : "Command suggestions"}
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      className="glass-menu absolute bottom-full start-0 mb-2 w-max min-w-[160px] max-w-[260px] rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] shadow-lg z-50 overflow-hidden animate-fadeIn"
    >
      <div
        ref={listRef}
        className="max-h-[260px] overflow-y-auto custom-scrollbar p-1 flex flex-col gap-0.5"
      >
        {items.length === 0 ? (
          <div className="px-3 py-2 text-[12.5px] text-[var(--text-2)]">
            {isFa ? "یافت نشد" : "No match"}
          </div>
        ) : (
          items.map((item, index) => {
            const isActive = index === activeIndex;
            const label =
              item.kind === "command"
                ? `/${item.command.name}`
                : isFa
                  ? item.option.labelFa
                  : item.option.labelEn;

            return (
              <button
                key={
                  item.kind === "command"
                    ? item.command.id
                    : `${item.command.id}-${item.option.value}`
                }
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => onHoverIndex(index)}
                onClick={() => onSelect(item, "click")}
                dir="ltr"
                className={`w-full px-3 py-1.5 rounded-[var(--radius-control)] font-mono text-[13px] text-left whitespace-nowrap transition-colors duration-[120ms] cursor-pointer ${
                  isActive
                    ? "bg-[var(--sidebar-active)] text-[var(--accent)] font-medium"
                    : "text-[var(--text)] hover:bg-[var(--sidebar-hover)]"
                }`}
              >
                {label}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
