"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Palette, Tag, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  CATEGORY_ICON_GROUPS,
  CATEGORY_PRESET_COLORS,
} from "@/lib/category-icons";
import {
  getBackdropMotionClass,
  getSheetMotionClass,
  useAnimatedPresence,
} from "@/lib/use-animated-presence";
import type { Category, CategoryFormInput } from "@/types/ledger";
import { cn } from "@/lib/utils";

interface CategoryModalProps {
  open: boolean;
  editingCategory?: Category | null;
  onClose: () => void;
  onSave: (input: CategoryFormInput, editingId?: string) => Promise<void> | void;
}

export function CategoryModal({
  open,
  editingCategory,
  onClose,
  onSave,
}: CategoryModalProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);

  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🐾");
  const [color, setColor] = useState(CATEGORY_PRESET_COLORS[0]);
  const [activeGroupId, setActiveGroupId] = useState(CATEGORY_ICON_GROUPS[0].id);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingCategory) {
      setName(locale === "zh-TW" ? editingCategory.nameZh : editingCategory.nameEn);
      setEmoji(editingCategory.emoji || "✨");
      setColor(editingCategory.color || CATEGORY_PRESET_COLORS[0]);
      const matchedGroup = CATEGORY_ICON_GROUPS.find((g) =>
        g.icons.includes(editingCategory.emoji)
      );
      setActiveGroupId(matchedGroup?.id ?? CATEGORY_ICON_GROUPS[0].id);
    } else {
      setName("");
      setEmoji("🐾");
      setColor(CATEGORY_PRESET_COLORS[0]);
      setActiveGroupId(CATEGORY_ICON_GROUPS[0].id);
    }
  }, [open, editingCategory, locale]);

  const { rendered, visible } = useAnimatedPresence(open, 210);

  if (!rendered || !mounted) return null;

  const activeGroup =
    CATEGORY_ICON_GROUPS.find((g) => g.id === activeGroupId) ??
    CATEGORY_ICON_GROUPS[0];
  const isCustomColor = !CATEGORY_PRESET_COLORS.some(
    (c) => c.toLowerCase() === color.toLowerCase()
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(
        {
          name: trimmed,
          emoji: emoji.trim() || "✨",
          color,
        },
        editingCategory?.id
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : locale === "zh-TW"
            ? "儲存失敗，請確認已執行資料庫更新 0013。"
            : "Failed to save. Make sure SQL migration 0013 has been applied."
      );
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      className={cn(
        "fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center",
        getBackdropMotionClass(visible)
      )}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "max-h-[90dvh] w-full max-w-[420px] overflow-y-auto rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]",
          getSheetMotionClass(visible)
        )}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[var(--fl-accent)]" />
            <h2 className="text-base font-bold">
              {editingCategory ? t.settings.editCategory : t.settings.addCategory}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Live Badge Preview */}
          <div className="flex items-center gap-3 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl"
              style={{
                backgroundColor: `${color}22`,
                boxShadow: `inset 0 0 0 1.5px ${color}55`,
              }}
            >
              {emoji.trim() || "✨"}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--fl-text)]">
                {name.trim() || t.settings.categoryName}
              </p>
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {locale === "zh-TW" ? "消費列表與統計預覽" : "Feed & Stats preview"}
              </p>
            </div>
          </div>

          {/* Category Name */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.settings.categoryName} <span className="text-[var(--fl-danger)]">*</span>
            </span>
            <input
              type="text"
              required
              autoFocus
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.settings.categoryNamePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          {/* Curated Icon Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.settings.categoryIcon}
              </span>
              <input
                type="text"
                maxLength={8}
                value={emoji}
                onChange={(e) => setEmoji(e.target.value)}
                placeholder={t.settings.categoryCustomEmoji}
                aria-label={t.settings.categoryCustomEmoji}
                className="w-28 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1 text-center text-xs outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_ICON_GROUPS.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => setActiveGroupId(group.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                    activeGroupId === group.id
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                      : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                  )}
                >
                  <span>{group.badge}</span>
                  <span>{locale === "zh-TW" ? group.labelZh : group.labelEn}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-6 gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-2">
              {activeGroup.icons.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setEmoji(icon)}
                  className={cn(
                    "flex aspect-square items-center justify-center rounded-[var(--fl-radius-sm)] border text-lg transition active:scale-90",
                    emoji === icon
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)]"
                      : "border-transparent hover:bg-[var(--fl-surface-subtle)]"
                  )}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>

          {/* Color Palette + Custom Color Picker */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.settings.categoryColor}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={c}
                  className={cn(
                    "h-7 w-7 rounded-full border-2 transition",
                    color.toLowerCase() === c.toLowerCase()
                      ? "scale-110 border-[var(--fl-text)]"
                      : "border-transparent"
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
              <label
                title={locale === "zh-TW" ? "自訂顏色" : "Custom color"}
                className={cn(
                  "relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 transition",
                  isCustomColor
                    ? "scale-110 border-[var(--fl-text)]"
                    : "border-[var(--fl-border)] bg-[var(--fl-bg)]"
                )}
                style={isCustomColor ? { backgroundColor: color } : undefined}
              >
                <Palette
                  className={cn(
                    "h-3.5 w-3.5",
                    isCustomColor ? "text-white drop-shadow" : "text-[var(--fl-text-muted)]"
                  )}
                />
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--fl-danger)]">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-[0.99] disabled:opacity-50"
          >
            {saving ? "..." : t.settings.categorySave}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
