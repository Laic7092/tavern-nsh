import { Tavern } from "tavern-nsh-native";

export function renderMacros(
  text: string,
  charName: string,
  userName = "User",
): string {
  try {
    return Tavern.expandMacroNames(text, charName, userName);
  } catch {
    return text;
  }
}
