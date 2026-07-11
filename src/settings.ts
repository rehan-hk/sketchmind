const KEY = "sm_key";
const MODEL = "sm_model";
const DEFAULT_MODEL = "claude-opus-4-8";

export function getKey(): string {
  return localStorage.getItem(KEY) ?? "";
}
export function setKey(k: string): void {
  localStorage.setItem(KEY, k);
}
export function getModel(): string {
  return localStorage.getItem(MODEL) ?? DEFAULT_MODEL;
}
export function setModel(m: string): void {
  localStorage.setItem(MODEL, m);
}
