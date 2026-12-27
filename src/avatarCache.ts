import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";

const avatarCache = new Map<string, Promise<string>>();
export const avatarRevision = signal(0);

export function loadAvatar(id: string): Promise<string> {
  const cached = avatarCache.get(id);
  if (cached) return cached;
  const pending = Tavern.characterAvatar(id).then(
    (value) => {
      if (!value) avatarCache.delete(id);
      return value;
    },
    () => {
      avatarCache.delete(id);
      return "";
    },
  );
  avatarCache.set(id, pending);
  return pending;
}

export function invalidateAvatarCache(id?: string) {
  if (id) avatarCache.delete(id);
  else avatarCache.clear();
  avatarRevision.update((value) => value + 1);
}
