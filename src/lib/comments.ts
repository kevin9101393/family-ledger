import type {
  CommentReactionEmoji,
  CommentTargetType,
  ItemComment,
  Locale,
} from "@/types/ledger";

export const COMMENT_REACTION_EMOJIS: readonly string[] = [
  "👍",
  "❤️",
  "😂",
  "✅",
] as const;

export const EXTRA_REACTION_EMOJIS: readonly string[] = [
  "👍", "❤️", "😂", "✅", "🔥", "🎉", "👏", "🙌",
  "😍", "🤯", "😅", "😭", "🙏", "💯", "👀", "🤔",
  "😮", "😢", "😡", "🥳", "🫶", "👌", "🤝", "💪",
  "💰", "💸", "💳", "🧾", "🏠", "✈️", "🍜", "☕",
  "🛒", "🎁", "🚗", "🐶", "⭐", "✨", "📌", "⚠️",
] as const;

/** Extracts the first grapheme cluster (so multi-codepoint emojis stay intact) */
export function extractFirstEmojiToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    for (const part of seg.segment(trimmed)) {
      const token = part.segment.trim();
      if (token && token.length <= 16) return token;
    }
  }
  return Array.from(trimmed)[0] ?? "";
}

export function getCommentTargetKey(
  targetType: CommentTargetType,
  targetId: string
): string {
  return `${targetType}:${targetId}`;
}

export function normalizeCommentReactions(
  raw: unknown
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const emoji = key.trim();
    if (!emoji || emoji.length > 16 || !Array.isArray(val)) continue;
    const cleaned = Array.from(
      new Set(val.filter((id): id is string => typeof id === "string" && id.trim().length > 0))
    );
    if (cleaned.length > 0) {
      result[emoji] = cleaned;
    }
  }
  return result;
}

export function applyLocalReactionToggle(
  reactions: Record<string, string[]>,
  emoji: CommentReactionEmoji,
  userId: string
): Record<string, string[]> {
  const key = emoji.trim();
  if (!key || key.length > 16) return reactions;
  const next: Record<string, string[]> = { ...reactions };
  const existing = next[key] ?? [];
  if (existing.includes(userId)) {
    const filtered = existing.filter((id) => id !== userId);
    if (filtered.length === 0) {
      delete next[key];
    } else {
      next[key] = filtered;
    }
  } else {
    next[key] = [...existing, userId];
  }
  return next;
}

export function formatCommentTime(iso: string, locale: Locale): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.floor((Date.now() - ts) / 1000);

  if (diffSec < 45) {
    return locale === "zh-TW" ? "剛剛" : "Just now";
  }
  if (diffSec < 3600) {
    const mins = Math.max(1, Math.floor(diffSec / 60));
    return locale === "zh-TW" ? `${mins} 分鐘前` : `${mins}m ago`;
  }
  if (diffSec < 86_400) {
    const hrs = Math.floor(diffSec / 3600);
    return locale === "zh-TW" ? `${hrs} 小時前` : `${hrs}h ago`;
  }

  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");

  if (d.getFullYear() === now.getFullYear()) {
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  }
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

const READ_STORAGE_KEY = "fl-comments-read-v1";

export function loadCommentReadMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCommentReadMap(map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function isCommentUnread(
  comment: ItemComment,
  currentUserId: string,
  readMap: Record<string, string>
): boolean {
  if (!comment.authorId || comment.authorId === currentUserId) return false;
  const key = getCommentTargetKey(comment.targetType, comment.targetId);
  const lastReadIso = readMap[key];
  if (!lastReadIso) return true;
  const commentTs = Date.parse(comment.createdAt);
  const readTs = Date.parse(lastReadIso);
  if (!Number.isFinite(commentTs)) return false;
  if (!Number.isFinite(readTs)) return true;
  return commentTs > readTs;
}
