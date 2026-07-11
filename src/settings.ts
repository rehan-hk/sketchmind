const KEY = "sm_key";
const MODEL = "sm_model";

export function getKey(): string {
  return localStorage.getItem(KEY) ?? "";
}
export function setKey(k: string): void {
  localStorage.setItem(KEY, k);
}
export function getModel(fallback: string): string {
  return localStorage.getItem(MODEL) ?? fallback;
}
export function setModel(m: string): void {
  localStorage.setItem(MODEL, m);
}
