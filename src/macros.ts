export function renderMacros(
  text: string,
  charName: string,
  userName = "User",
): string {
  const name = charName.trim() || "角色";
  const user = userName.trim() || "User";
  return text.replace(/\{\{\s*(user|char)\s*\}\}/gi, (_, key: string) =>
    key.toLowerCase() === "user" ? user : name,
  );
}
