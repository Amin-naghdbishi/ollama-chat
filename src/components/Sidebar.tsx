import React, { useState, useEffect } from "react";
import {
  Plus,
  MessageSquare,
  Search,
  PanelLeftClose,
  PanelLeft,
  Settings,
  Trash2,
  Pin,
  PinOff,
  Edit2,
  Check,
  X,
  Cpu,
  Star,
  Archive,
  Copy,
  Folder,
  ChevronRight,
  MoreHorizontal,
  FolderInput,
  RotateCcw,
  User,
} from "lucide-react";
import { Conversation, ChatFolder, OllamaModel, ConnectionStatus } from "../types";
import { Language, getTranslation } from "../lib/i18n";
import { ChatsFilterTab } from "./views/ChatsView";

interface SidebarProps {
  conversations: Conversation[];
  folders?: ChatFolder[];
  activeConversationId: string | null;
  activeViewType?: string;
  activeChatsTab?: ChatsFilterTab;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onTogglePinConversation: (id: string) => void;
  onToggleFavoriteConversation?: (id: string) => void;
  onToggleArchiveConversation?: (id: string) => void;
  onDuplicateConversation?: (id: string) => void;
  onCreateFolder?: (name: string) => void;
  onRenameFolder?: (folderId: string, newName: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onToggleFolderCollapse?: (folderId: string) => void;
  onMoveConversationToFolder?: (conversationId: string, folderId?: string) => void;
  onExportConversation: (id: string, format: "json" | "md") => void;
  selectedModel?: string | null;
  models?: OllamaModel[];
  onOpenModelPicker?: () => void;
  onOpenChats?: (tab?: ChatsFilterTab) => void;
  onOpenSettings: () => void;
  onOpenAccount?: () => void;
  accountLabel?: string;
  onOpenContextExplorer?: () => void;
  onOpenTroubleshooter?: () => void;
  onOpenCommandPalette: () => void;
  connectionStatus?: ConnectionStatus;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  language?: Language;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  folders = [],
  activeConversationId,
  activeViewType = "chat",
  activeChatsTab,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onRenameConversation,
  onTogglePinConversation,
  onToggleFavoriteConversation,
  onToggleArchiveConversation,
  onDuplicateConversation,
  onMoveConversationToFolder,
  onOpenChats,
  onOpenSettings,
  onOpenAccount,
  accountLabel,
  onOpenCommandPalette,
  isCollapsed,
  onToggleCollapse,
  language = "en",
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [movingToFolderChatId, setMovingToFolderChatId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".dropdown-menu-container")) {
        setOpenMenuId(null);
        setMovingToFolderChatId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const startRename = (c: Conversation) => {
    setEditingId(c.id);
    setEditTitle(c.title);
    setOpenMenuId(null);
  };

  const saveRename = (id: string) => {
    if (editTitle.trim()) {
      onRenameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const activeChats = conversations.filter((c) => !c.isArchived);
  const pinnedChats = [...activeChats]
    .filter((c) => c.isPinned)
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  const recentChats = [...activeChats]
    .filter((c) => !c.isPinned)
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

  const renderConversationRow = (c: Conversation, isMobile: boolean = false) => {
    const isActive = activeViewType === "chat" && c.id === activeConversationId;
    const isEditing = editingId === c.id;
    const isMenuOpen = openMenuId === c.id;
    const isMoving = movingToFolderChatId === c.id;
    const isConfirmDelete = confirmDeleteId === c.id;

    return (
      <div
        key={c.id}
        className={`group relative flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-[var(--radius-control)] cursor-pointer transition-colors duration-[150ms] ${
          isActive
            ? "bg-[var(--sidebar-active)] text-[var(--text)]"
            : "text-[var(--text-2)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]"
        }`}
        onClick={() => {
          if (isEditing || isConfirmDelete) return;
          onSelectConversation(c.id);
          if (isMobile) onCloseMobile?.();
        }}
      >
        {isEditing ? (
          <div className="flex items-center gap-1 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              dir="auto"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveRename(c.id);
                if (e.key === "Escape") setEditingId(null);
              }}
              className="w-full bg-[var(--input-bg)] text-[var(--text)] text-[14px] px-2 py-0.5 rounded-[var(--radius-control)] border border-[var(--border-strong-token)]"
              autoFocus
            />
            <button
              type="button"
              onClick={() => saveRename(c.id)}
              className="p-1 text-[var(--text)] hover:opacity-80 cursor-pointer shrink-0"
              aria-label="Save title"
            >
              <Check className="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          </div>
        ) : isConfirmDelete ? (
          <div className="flex items-center justify-between gap-1 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
            <span className="text-[13px] text-[var(--danger)] truncate">
              {language === "fa" ? "حذف شود؟" : "Delete?"}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onDeleteConversation(c.id);
                  setConfirmDeleteId(null);
                }}
                className="px-2 py-0.5 text-[12px] rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] cursor-pointer"
              >
                {language === "fa" ? "بله" : "Yes"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-1.5 py-0.5 text-[12px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
              >
                {language === "fa" ? "لغو" : "No"}
              </button>
            </div>
          </div>
        ) : (
          <>
            <span
              dir="auto"
              className={`truncate flex-1 text-start text-[14px] leading-snug ${
                isActive ? "font-medium" : "font-normal"
              }`}
              title={c.title}
            >
              {c.title}
            </span>

            {/* ... Menu Button (hover, focus, active, or touch) */}
            <div className="relative dropdown-menu-container shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(isMenuOpen ? null : c.id);
                  setMovingToFolderChatId(null);
                }}
                className={`p-1 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-all duration-[150ms] cursor-pointer ${
                  isMenuOpen
                    ? "opacity-100 text-[var(--text)]"
                    : "opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                }`}
                aria-label={language === "fa" ? `عملیات برای ${c.title}` : `Actions for ${c.title}`}
                title={language === "fa" ? "عملیات چت" : "Chat actions"}
              >
                <MoreHorizontal className="w-4 h-4" strokeWidth={1.6} />
              </button>

              {isMenuOpen && (
                <div className="glass-menu absolute end-0 top-7 w-48 bg-[var(--surface-raised)] border border-[var(--border)] rounded-[var(--radius-card)] py-1.5 z-50 text-[13px] animate-fadeIn">
                  <button
                    type="button"
                    onClick={() => startRename(c)}
                    className="w-full text-start px-3 py-1.5 hover:bg-[var(--sidebar-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                    <span>{t("renameChat")}</span>
                  </button>

                  {onToggleFavoriteConversation && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleFavoriteConversation(c.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full text-start px-3 py-1.5 hover:bg-[var(--sidebar-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Star
                        className={`w-3.5 h-3.5 text-[var(--text-3)] shrink-0 ${c.isFavorite ? "fill-current text-[var(--text)]" : ""}`}
                        strokeWidth={1.6}
                      />
                      <span>
                        {c.isFavorite
                          ? language === "fa"
                            ? "حذف از علاقه‌مندی‌ها"
                            : "Remove favorite"
                          : t("favoriteChat")}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onTogglePinConversation(c.id);
                      setOpenMenuId(null);
                    }}
                    className="w-full text-start px-3 py-1.5 hover:bg-[var(--sidebar-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    {c.isPinned ? (
                      <>
                        <PinOff className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                        <span>{t("unpinChat")}</span>
                      </>
                    ) : (
                      <>
                        <Pin className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                        <span>{t("pinChat")}</span>
                      </>
                    )}
                  </button>

                  {onMoveConversationToFolder && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setMovingToFolderChatId(isMoving ? null : c.id)}
                        className="w-full text-start px-3 py-1.5 hover:bg-[var(--sidebar-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <FolderInput className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                          <span>{t("moveToFolder")}</span>
                        </span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-[var(--text-3)] transition-transform rtl:rotate-180 ${isMoving ? "rotate-90" : ""}`}
                          strokeWidth={1.6}
                        />
                      </button>

                      {isMoving && (
                        <div className="border-y border-[var(--border-subtle-token)] py-1 my-1">
                          {c.folderId && (
                            <button
                              type="button"
                              onClick={() => {
                                onMoveConversationToFolder(c.id, undefined);
                                setOpenMenuId(null);
                                setMovingToFolderChatId(null);
                              }}
                              className="w-full text-start ps-6 pe-3 py-1 text-[12px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] cursor-pointer"
                            >
                              {t("removeFromFolder")}
                            </button>
                          )}
                          {folders.length === 0 ? (
                            <div className="ps-6 pe-3 py-1 text-[12px] text-[var(--text-3)]">
                              {t("noFoldersCreated")}
                            </div>
                          ) : (
                            folders.map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => {
                                  onMoveConversationToFolder(c.id, f.id);
                                  setOpenMenuId(null);
                                  setMovingToFolderChatId(null);
                                }}
                                className={`w-full text-start ps-6 pe-3 py-1 text-[12px] hover:bg-[var(--sidebar-hover)] flex items-center gap-2 cursor-pointer ${
                                  c.folderId === f.id ? "text-[var(--text)] font-medium" : "text-[var(--text-2)]"
                                }`}
                              >
                                <Folder className="w-3 h-3 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                                <span dir="auto" className="truncate">{f.name}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {onToggleArchiveConversation && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleArchiveConversation(c.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full text-start px-3 py-1.5 hover:bg-[var(--sidebar-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      {c.isArchived ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                          <span>{t("unarchiveChat")}</span>
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                          <span>{t("archiveChat")}</span>
                        </>
                      )}
                    </button>
                  )}

                  {onDuplicateConversation && (
                    <button
                      type="button"
                      onClick={() => {
                        onDuplicateConversation(c.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full text-start px-3 py-1.5 hover:bg-[var(--sidebar-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                      <span>{t("duplicateChat")}</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-[var(--border-subtle-token)]" />

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(c.id);
                      setOpenMenuId(null);
                    }}
                    className="w-full text-start px-3 py-1.5 hover:bg-[var(--danger-soft)] text-[var(--danger)] flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                    <span>{t("deleteChat")}</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderSidebarBody = (isMobile: boolean = false) => {
    const isChatsActive = activeViewType === "chats" && activeChatsTab !== "folders";
    const isFoldersActive = activeViewType === "chats" && activeChatsTab === "folders";

    return (
      <>
        {/* Top Row: Brand Name + Collapse Button */}
        <div className="flex items-center justify-between px-3 pt-3 pb-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 px-1.5">
            <Cpu className="w-[18px] h-[18px] text-[var(--text-2)] shrink-0" strokeWidth={1.6} />
            <span className="text-[15px] font-medium tracking-[-0.01em] text-[var(--text)] truncate">
              {t("appName")}
            </span>
          </div>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={language === "fa" ? "بستن منو" : "Close sidebar"}
              aria-label={language === "fa" ? "بستن منو" : "Close sidebar"}
            >
              <X className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={t("collapseSidebar")}
              aria-label={t("collapseSidebar")}
            >
              <PanelLeftClose className="w-[18px] h-[18px] rtl:rotate-180" strokeWidth={1.6} />
            </button>
          )}
        </div>

        {/* Primary Quiet Navigation */}
        <nav className="px-2 pt-1 pb-3 space-y-0.5 shrink-0" aria-label={language === "fa" ? "ناوبری اصلی" : "Primary navigation"}>
          {/* Quiet New Chat row */}
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              if (isMobile) onCloseMobile?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] text-[14px] font-medium cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px] text-[var(--text-2)] shrink-0" strokeWidth={1.6} />
            <span className="truncate">{t("newChat")}</span>
          </button>

          {/* Search */}
          <button
            type="button"
            onClick={() => {
              onOpenCommandPalette();
              if (isMobile) onCloseMobile?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] text-[14px] cursor-pointer"
          >
            <Search className="w-[18px] h-[18px] text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
            <span className="truncate">{language === "fa" ? "جستجو" : "Search"}</span>
          </button>

          {/* Chats (Favorites, Pinned, Archived filters live here) */}
          <button
            type="button"
            onClick={() => {
              onOpenChats?.("all");
              if (isMobile) onCloseMobile?.();
            }}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] transition-colors duration-[150ms] text-[14px] cursor-pointer ${
              isChatsActive
                ? "bg-[var(--sidebar-active)] text-[var(--text)] font-medium"
                : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)]"
            }`}
          >
            <MessageSquare
              className={`w-[18px] h-[18px] shrink-0 ${isChatsActive ? "text-[var(--text)]" : "text-[var(--text-3)]"}`}
              strokeWidth={1.6}
            />
            <span className="truncate">{language === "fa" ? "گفتگوها" : "Chats"}</span>
          </button>

          {/* Folders */}
          <button
            type="button"
            onClick={() => {
              onOpenChats?.("folders");
              if (isMobile) onCloseMobile?.();
            }}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] transition-colors duration-[150ms] text-[14px] cursor-pointer ${
              isFoldersActive
                ? "bg-[var(--sidebar-active)] text-[var(--text)] font-medium"
                : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)]"
            }`}
          >
            <Folder
              className={`w-[18px] h-[18px] shrink-0 ${isFoldersActive ? "text-[var(--text)]" : "text-[var(--text-3)]"}`}
              strokeWidth={1.6}
            />
            <span className="truncate">{t("folders")}</span>
          </button>
        </nav>

        {/* Scrollable History: Pinned (only if non-empty) + Recents */}
        <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-5 custom-scrollbar">
          {pinnedChats.length > 0 && (
            <section>
              <h2 className="px-2.5 pb-1.5 text-sm sm:text-xs font-medium text-[var(--text-3)]">
                {t("pinnedChats")}
              </h2>
              <div className="space-y-0.5">
                {pinnedChats.map((c) => renderConversationRow(c, isMobile))}
              </div>
            </section>
          )}

          <section>
            <h2 className="px-2.5 pb-1.5 text-sm sm:text-xs font-medium text-[var(--text-3)]">
              {language === "fa" ? "اخیر" : "Recents"}
            </h2>
            {recentChats.length === 0 && pinnedChats.length === 0 ? (
              <p className="px-2.5 py-2 text-[13px] text-[var(--text-3)]">
                {language === "fa" ? "هنوز گفتگویی ندارید" : "No chats yet"}
              </p>
            ) : recentChats.length === 0 ? (
              <p className="px-2.5 py-1 text-[13px] text-[var(--text-3)]">
                {language === "fa" ? "همه گفتگوها سنجاق شده‌اند" : "All chats are pinned"}
              </p>
            ) : (
              <div className="space-y-0.5">
                {recentChats.map((c) => renderConversationRow(c, isMobile))}
              </div>
            )}
          </section>
        </div>

        {/* Footer: Account + Settings pinned at bottom */}
        <div className="px-2 py-2.5 border-t border-[var(--sidebar-border)] shrink-0 space-y-0.5">
          {onOpenAccount && (
            <button
              type="button"
              onClick={() => {
                onOpenAccount();
                if (isMobile) onCloseMobile?.();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] transition-colors duration-[150ms] text-[14px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] cursor-pointer"
              title={accountLabel || (language === "fa" ? "حساب کاربری" : "Account")}
            >
              <User className="w-[18px] h-[18px] text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
              <span className="truncate">{accountLabel || (language === "fa" ? "حساب کاربری" : "Account")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              if (isMobile) onCloseMobile?.();
            }}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] transition-colors duration-[150ms] text-[14px] cursor-pointer ${
              activeViewType === "settings"
                ? "bg-[var(--sidebar-active)] text-[var(--text)] font-medium"
                : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)]"
            }`}
            title={t("settings")}
          >
            <Settings className="w-[18px] h-[18px] text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
            <span className="truncate">{t("settings")}</span>
          </button>
        </div>
      </>
    );
  };

  if (isCollapsed) {
    return (
      <>
        {/* Desktop Collapsed Rail */}
        <aside className="hidden md:flex relative h-full bg-[var(--sidebar-bg)] border-e border-[var(--sidebar-border)] flex-col items-center justify-between py-3 w-14 shrink-0 select-none z-20 transition-all duration-[180ms]">
          <div className="flex flex-col items-center gap-1.5 w-full px-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-2 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={t("expandSidebar")}
              aria-label={t("expandSidebar")}
            >
              <PanelLeft className="w-[18px] h-[18px] rtl:rotate-180" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={onNewConversation}
              className="p-2 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={t("newChat")}
              aria-label={t("newChat")}
            >
              <Plus className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="p-2 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={language === "fa" ? "جستجو" : "Search"}
              aria-label={language === "fa" ? "جستجو" : "Search"}
            >
              <Search className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={() => onOpenChats?.("all")}
              className="p-2 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={language === "fa" ? "گفتگوها" : "Chats"}
              aria-label={language === "fa" ? "گفتگوها" : "Chats"}
            >
              <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-1 w-full px-2">
            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="p-2 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
                title={accountLabel || (language === "fa" ? "حساب کاربری" : "Account")}
                aria-label={accountLabel || (language === "fa" ? "حساب کاربری" : "Account")}
              >
                <User className="w-[18px] h-[18px]" strokeWidth={1.6} />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-2 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
              title={t("settings")}
              aria-label={t("settings")}
            >
              <Settings className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>
          </div>
        </aside>

        {/* Mobile Sidebar Drawer */}
        {isMobileOpen && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/60 md:hidden animate-fadeIn"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <aside className="fixed inset-y-0 start-0 z-50 h-full w-[var(--sidebar-width)] max-w-[85vw] bg-[var(--sidebar-bg)] border-e border-[var(--sidebar-border)] flex flex-col md:hidden select-none">
              {renderSidebarBody(true)}
            </aside>
          </>
        )}
      </>
    );
  }

  return (
    <>
      {/* Desktop Expanded Sidebar */}
      <aside className="hidden md:flex relative h-full bg-[var(--sidebar-bg)] border-e border-[var(--sidebar-border)] flex-col transition-all duration-[180ms] shrink-0 select-none z-20 w-[var(--sidebar-width)]">
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {isMobileOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/60 md:hidden animate-fadeIn"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 start-0 z-50 h-full w-[var(--sidebar-width)] max-w-[85vw] bg-[var(--sidebar-bg)] border-e border-[var(--sidebar-border)] flex flex-col md:hidden select-none">
            {renderSidebarBody(true)}
          </aside>
        </>
      )}
    </>
  );
};
