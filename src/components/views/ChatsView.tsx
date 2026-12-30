import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  Plus,
  MoreHorizontal,
  Edit2,
  Star,
  Pin,
  PinOff,
  FolderInput,
  Folder,
  FolderPlus,
  FolderOpen,
  Archive,
  RotateCcw,
  Copy,
  Trash2,
  Check,
  X,
  ChevronRight,
  ChevronDown,
  Menu,
} from "lucide-react";
import { ChatFolder, Conversation } from "../../types";
import { Language, getTranslation } from "../../lib/i18n";

export type ChatsFilterTab = "all" | "favorites" | "pinned" | "archived" | "folders";

interface ChatsViewProps {
  initialTab?: ChatsFilterTab;
  conversations: Conversation[];
  folders: ChatFolder[];
  activeConversationId: string | null;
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
  onOpenMobileSidebar?: () => void;
  language?: Language;
}

function formatRelativeDate(timestamp: number | undefined, language: Language): string {
  if (!timestamp) return "";
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return language === "fa" ? "همین الان" : "Just now";
  if (mins < 60) return language === "fa" ? `${mins} دقیقه پیش` : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return language === "fa" ? `${hours} ساعت پیش` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return language === "fa" ? `${days} روز پیش` : `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(language === "fa" ? "fa-IR" : "en-US", {
    month: "short",
    day: "numeric",
  });
}

export const ChatsView: React.FC<ChatsViewProps> = ({
  initialTab = "all",
  conversations,
  folders,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onRenameConversation,
  onTogglePinConversation,
  onToggleFavoriteConversation,
  onToggleArchiveConversation,
  onDuplicateConversation,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolderCollapse,
  onMoveConversationToFolder,
  onOpenMobileSidebar,
  language = "en",
}) => {
  const [activeTab, setActiveTab] = useState<ChatsFilterTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [movingToFolderChatId, setMovingToFolderChatId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null);

  // Folder management state
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".chats-menu-container")) {
        setOpenMenuId(null);
        setMovingToFolderChatId(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);

  const counts = useMemo(() => {
    const nonArchived = conversations.filter((c) => !c.isArchived);
    return {
      all: nonArchived.length,
      favorites: nonArchived.filter((c) => c.isFavorite).length,
      pinned: nonArchived.filter((c) => c.isPinned).length,
      archived: conversations.filter((c) => c.isArchived).length,
      folders: folders.length,
    };
  }, [conversations, folders]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations
      .filter((c) => {
        if (activeTab === "archived") {
          if (!c.isArchived) return false;
        } else {
          if (c.isArchived) return false;
          if (activeTab === "favorites" && !c.isFavorite) return false;
          if (activeTab === "pinned" && !c.isPinned) return false;
        }
        if (!q) return true;
        if (c.title.toLowerCase().includes(q)) return true;
        return c.messages.some((m) => m.content.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (activeTab === "all") {
          if (a.isPinned && !b.isPinned) return -1;
          if (!a.isPinned && b.isPinned) return 1;
        }
        return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
      });
  }, [conversations, activeTab, searchQuery]);

  const handleSaveRename = (id: string) => {
    if (editTitle.trim()) onRenameConversation(id, editTitle.trim());
    setEditingId(null);
  };

  const handleCreateFolderSubmit = () => {
    if (newFolderName.trim() && onCreateFolder) {
      onCreateFolder(newFolderName.trim());
    }
    setNewFolderName("");
    setIsCreatingFolder(false);
  };

  const handleSaveFolderRename = (folderId: string) => {
    if (editingFolderName.trim() && onRenameFolder) {
      onRenameFolder(folderId, editingFolderName.trim());
    }
    setEditingFolderId(null);
  };

  const tabs: Array<{ id: ChatsFilterTab; label: string; count: number }> = [
    { id: "all", label: language === "fa" ? "همه" : "All", count: counts.all },
    { id: "favorites", label: t("favorites"), count: counts.favorites },
    { id: "pinned", label: t("pinnedChats"), count: counts.pinned },
    { id: "archived", label: t("archivedChats"), count: counts.archived },
    { id: "folders", label: t("folders"), count: counts.folders },
  ];

  const renderChatRow = (c: Conversation) => {
    const isActive = c.id === activeConversationId;
    const isEditing = editingId === c.id;
    const isMenuOpen = openMenuId === c.id;
    const isMoving = movingToFolderChatId === c.id;
    const isConfirmDelete = confirmDeleteChatId === c.id;
    const folderName = c.folderId ? folders.find((f) => f.id === c.folderId)?.name : undefined;

    return (
      <div
        key={c.id}
        className={`group relative flex items-center justify-between gap-3 px-3 py-3 border-b border-[var(--border-subtle-token)] transition-colors duration-[150ms] cursor-pointer ${
          isActive
            ? "bg-[var(--sidebar-hover)]"
            : "hover:bg-[var(--sidebar-hover)]"
        }`}
        onClick={() => {
          if (!isEditing && !isConfirmDelete) {
            onSelectConversation(c.id);
          }
        }}
      >
        <div className="min-w-0 flex-1">
          {isEditing ? (
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <input
                type="text"
                dir="auto"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveRename(c.id);
                  if (e.key === "Escape") setEditingId(null);
                }}
                className="w-full bg-[var(--input-bg)] text-[var(--text)] text-[15px] px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border-strong-token)]"
                autoFocus
              />
              <button
                type="button"
                onClick={() => handleSaveRename(c.id)}
                className="p-1.5 rounded-[var(--radius-control)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                aria-label="Save title"
              >
                <Check className="w-4 h-4" strokeWidth={1.6} />
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Cancel rename"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <span
                  dir="auto"
                  className="text-[15px] font-medium text-[var(--text)] truncate"
                >
                  {c.title}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[13px] text-[var(--text-3)] truncate tabular-nums">
                <span>
                  {c.messages.length}{" "}
                  {language === "fa" ? "پیام" : c.messages.length === 1 ? "message" : "messages"}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeDate(c.updatedAt || c.createdAt, language)}</span>
                {folderName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{folderName}</span>
                  </>
                )}
                {c.isPinned && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t("pinnedChats")}</span>
                  </>
                )}
                {c.isFavorite && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t("favorites")}</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* Inline destructive confirmation */}
        {isConfirmDelete ? (
          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                onDeleteConversation(c.id);
                setConfirmDeleteChatId(null);
              }}
              className="px-2.5 py-1 text-[13px] font-medium rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              {t("deleteChat")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteChatId(null)}
              className="px-2 py-1 text-[13px] rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {language === "fa" ? "لغو" : "Cancel"}
            </button>
          </div>
        ) : !isEditing ? (
          <div className="relative chats-menu-container shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setOpenMenuId(isMenuOpen ? null : c.id);
                setMovingToFolderChatId(null);
              }}
              className={`p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-all duration-[150ms] cursor-pointer ${
                isMenuOpen ? "opacity-100 text-[var(--text)]" : "opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
              }`}
              aria-label={language === "fa" ? "عملیات چت" : "Chat actions"}
              title={language === "fa" ? "عملیات چت" : "Chat actions"}
            >
              <MoreHorizontal className="w-4 h-4" strokeWidth={1.6} />
            </button>

            {isMenuOpen && (
              <div className="glass-menu absolute end-0 top-8 w-48 bg-[var(--surface-raised)] border border-[var(--border)] rounded-[var(--radius-card)] py-1.5 z-50 text-[13px] animate-fadeIn">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(c.id);
                    setEditTitle(c.title);
                    setOpenMenuId(null);
                  }}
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
                    setConfirmDeleteChatId(c.id);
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
        ) : null}
      </div>
    );
  };

  return (
    <div className="settings-canvas flex-1 h-full overflow-y-auto bg-[var(--canvas)] text-[var(--text)] custom-scrollbar">
      <div className="mx-auto w-full max-w-[var(--chat-max-width)] px-4 sm:px-6 pt-6 pb-16">
        {/* Top Row */}
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-2 min-w-0">
            {onOpenMobileSidebar && (
              <button
                type="button"
                onClick={onOpenMobileSidebar}
                className="md:hidden p-2 -ms-2 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] cursor-pointer"
                aria-label="Open sidebar menu"
              >
                <Menu className="w-5 h-5" strokeWidth={1.6} />
              </button>
            )}
            <h1 className="font-serif-display text-[28px] sm:text-[32px] font-normal tracking-[-0.015em] text-[var(--text)] truncate">
              {activeTab === "folders"
                ? t("folders")
                : language === "fa"
                  ? "گفتگوها"
                  : "Chats"}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === "folders" && onCreateFolder ? (
              <button
                type="button"
                onClick={() => {
                  setIsCreatingFolder(true);
                  setNewFolderName("");
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-raised)] transition-colors duration-[150ms] whitespace-nowrap cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 text-[var(--text-2)]" strokeWidth={1.6} />
                <span>{t("createFolder")}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onNewConversation}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-raised)] transition-colors duration-[150ms] whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[var(--text-2)]" strokeWidth={1.6} />
                <span>{t("newChat")}</span>
              </button>
            )}
          </div>
        </div>

        {/* Search */}
        <div className="relative mb-5">
          <Search
            className="w-4 h-4 text-[var(--text-3)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.6}
          />
          <input
            type="text"
            dir="auto"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === "folders"
                ? language === "fa"
                  ? "جستجو در پوشه‌ها و گفتگوها..."
                  : "Search folders and chats..."
                : t("searchChats")
            }
            className="w-full ps-10 pe-9 py-2.5 bg-[var(--surface-raised)] text-[var(--text)] placeholder-[var(--text-3)] text-[15px] rounded-[var(--radius-control)] border border-[var(--border)] focus:border-[var(--focus-border)] transition-colors duration-[150ms]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" strokeWidth={1.6} />
            </button>
          )}
        </div>

        {/* Interactive Filter Tabs (underline style, no pills) */}
        <div
          className="flex items-center gap-5 border-b border-[var(--border-subtle-token)] mb-4 overflow-x-auto custom-scrollbar"
          role="tablist"
          aria-label="Chat filters"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={`relative pb-2.5 text-[14px] whitespace-nowrap shrink-0 transition-colors duration-[150ms] cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? "text-[var(--text)] font-medium"
                    : "text-[var(--text-3)] hover:text-[var(--text-2)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[12px] text-[var(--text-3)] tabular-nums">{tab.count}</span>
                {isSelected && (
                  <span
                    className="absolute inset-x-0 bottom-[-1px] h-[1.5px] bg-[var(--text)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Folders Tab */}
        {activeTab === "folders" ? (
          <div className="space-y-4">
            {isCreatingFolder && (
              <div className="flex items-center gap-2 py-2.5 border-b border-[var(--border-subtle-token)] animate-fadeIn">
                <Folder className="w-4 h-4 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                <input
                  type="text"
                  dir="auto"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreateFolderSubmit();
                    if (e.key === "Escape") setIsCreatingFolder(false);
                  }}
                  placeholder={t("folderNamePlaceholder")}
                  className="flex-1 bg-[var(--surface-raised)] text-[var(--text)] placeholder-[var(--text-3)] text-[14px] px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] focus:border-[var(--focus-border)]"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleCreateFolderSubmit}
                  className="px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface-raised)] border border-[var(--border)] text-[13px] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  {language === "fa" ? "ایجاد" : "Create"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCreatingFolder(false)}
                  className="p-1.5 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                  aria-label="Cancel"
                >
                  <X className="w-4 h-4" strokeWidth={1.6} />
                </button>
              </div>
            )}

            {folders.length === 0 && !isCreatingFolder ? (
              <div className="py-16 text-center space-y-3">
                <p className="text-[15px] text-[var(--text-2)]">
                  {t("noFoldersCreated")}
                </p>
                {onCreateFolder && (
                  <button
                    type="button"
                    onClick={() => setIsCreatingFolder(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] border border-[var(--border)] text-[14px] text-[var(--text)] hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4 text-[var(--text-2)]" strokeWidth={1.6} />
                    <span>{t("createFolder")}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle-token)]">
                {folders.map((folder) => {
                  const q = searchQuery.trim().toLowerCase();
                  const folderChats = conversations
                    .filter((c) => !c.isArchived && c.folderId === folder.id)
                    .filter(
                      (c) =>
                        !q ||
                        folder.name.toLowerCase().includes(q) ||
                        c.title.toLowerCase().includes(q) ||
                        c.messages.some((m) => m.content.toLowerCase().includes(q))
                    )
                    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

                  const isEditingThisFolder = editingFolderId === folder.id;
                  const isConfirmDeleteFolder = confirmDeleteFolderId === folder.id;

                  return (
                    <section key={folder.id} className="py-2">
                      <div className="group flex items-center justify-between gap-2 py-2 px-2 rounded-[var(--radius-control)] hover:bg-[var(--sidebar-hover)] transition-colors">
                        <div
                          className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer"
                          onClick={() => !isEditingThisFolder && onToggleFolderCollapse?.(folder.id)}
                        >
                          {folder.isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-[var(--text-3)] rtl:rotate-180 shrink-0" strokeWidth={1.6} />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                          )}
                          <FolderOpen className="w-4 h-4 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />

                          {isEditingThisFolder ? (
                            <div className="flex items-center gap-1.5 flex-1" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                dir="auto"
                                value={editingFolderName}
                                onChange={(e) => setEditingFolderName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleSaveFolderRename(folder.id);
                                  if (e.key === "Escape") setEditingFolderId(null);
                                }}
                                className="flex-1 bg-[var(--input-bg)] text-[var(--text)] text-[14px] px-2 py-0.5 rounded-[var(--radius-control)] border border-[var(--border-strong-token)]"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveFolderRename(folder.id)}
                                className="p-1 text-[var(--text)] cursor-pointer"
                                aria-label="Save folder name"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={1.6} />
                              </button>
                            </div>
                          ) : (
                            <span dir="auto" className="text-[15px] font-medium text-[var(--text)] truncate">
                              {folder.name}
                            </span>
                          )}

                          <span className="text-[12px] text-[var(--text-3)] tabular-nums shrink-0">
                            {folderChats.length}
                          </span>
                        </div>

                        {isConfirmDeleteFolder ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteFolder?.(folder.id);
                                setConfirmDeleteFolderId(null);
                              }}
                              className="px-2.5 py-1 text-[12px] rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] cursor-pointer"
                            >
                              {language === "fa" ? "حذف" : "Delete"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFolderId(null)}
                              className="px-2 py-1 text-[12px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                            >
                              {language === "fa" ? "لغو" : "Cancel"}
                            </button>
                          </div>
                        ) : (
                          !isEditingThisFolder && (
                            <div className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity shrink-0">
                              {onRenameFolder && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingFolderId(folder.id);
                                    setEditingFolderName(folder.name);
                                  }}
                                  className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                                  title="Rename folder"
                                  aria-label="Rename folder"
                                >
                                  <Edit2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                                </button>
                              )}
                              {onDeleteFolder && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteFolderId(folder.id)}
                                  className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--danger)] cursor-pointer"
                                  title="Delete folder"
                                  aria-label="Delete folder"
                                >
                                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                                </button>
                              )}
                            </div>
                          )
                        )}
                      </div>

                      {!folder.isCollapsed && (
                        <div className="ps-7 mt-1">
                          {folderChats.length === 0 ? (
                            <p className="py-2.5 text-[13px] text-[var(--text-3)]">
                              {t("noChatsInFolder")}
                            </p>
                          ) : (
                            folderChats.map(renderChatRow)
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        ) : filteredChats.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-[15px] text-[var(--text-2)]">
              {searchQuery
                ? language === "fa"
                  ? "گفتگویی با این عبارت یافت نشد."
                  : "No conversations match your search."
                : activeTab === "favorites"
                  ? language === "fa"
                    ? "هنوز گفتگویی در علاقه‌مندی‌ها ندارید."
                    : "No favorite chats yet."
                  : activeTab === "pinned"
                    ? language === "fa"
                      ? "هنوز گفتگویی سنجاق نشده است."
                      : "No pinned chats yet."
                    : activeTab === "archived"
                      ? language === "fa"
                        ? "بایگانی شما خالی است."
                        : "No archived chats."
                      : language === "fa"
                        ? "هنوز گفتگویی ایجاد نشده است."
                        : "No conversations yet."}
            </p>
            {activeTab === "all" && !searchQuery && (
              <button
                type="button"
                onClick={onNewConversation}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] border border-[var(--border)] text-[14px] text-[var(--text)] hover:bg-[var(--surface-raised)] transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={1.6} />
                <span>{t("newChat")}</span>
              </button>
            )}
          </div>
        ) : (
          <div>{filteredChats.map(renderChatRow)}</div>
        )}
      </div>
    </div>
  );
};
