import { PERMISSION_LABELS, type Permission } from "@dahab/shared";

function searchKey(text: string) {
  return text
    .toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/[ىی]/g, "ي")
    .replace(/ة/g, "ه");
}

export function permissionMatches(query: string) {
  const words = searchKey(query).trim().split(/\s+/);
  return (p: Permission) => {
    const text = searchKey(PERMISSION_LABELS[p]);
    return words.every((word) => text.includes(word) || p.includes(word));
  };
}
