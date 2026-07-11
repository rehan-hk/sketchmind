// Per-provider settings, localStorage only (BYOK privacy posture).

export function getKey(providerId: string): string {
  const namespaced = localStorage.getItem(`sm_key_${providerId}`);
  if (namespaced !== null) return namespaced;
  // migrate the pre-namespacing slot, which only ever held an OpenAI key
  if (providerId === "openai") return localStorage.getItem("sm_key") ?? "";
  return "";
}

export function setKey(providerId: string, k: string): void {
  localStorage.setItem(`sm_key_${providerId}`, k);
}

export function getModel(providerId: string, allowed: readonly string[], fallback: string): string {
  const m = localStorage.getItem(`sm_model_${providerId}`);
  return m && allowed.includes(m) ? m : fallback;
}

export function setModel(providerId: string, m: string): void {
  localStorage.setItem(`sm_model_${providerId}`, m);
}

export function getTheme(): "light" | "dark" {
  return localStorage.getItem("sm_theme") === "dark" ? "dark" : "light";
}

export function setTheme(t: "light" | "dark"): void {
  localStorage.setItem("sm_theme", t);
}
