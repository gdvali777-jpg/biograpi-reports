import { useEffect, useState } from "react";

/** მარტივი hash-როუტერი (GitHub Pages-ზე სერვერული fallback არ გვჭირდება). */
export function readRoute(hash: string): [string, URLSearchParams] {
  const h = hash.replace(/^#/, "");
  // ძველი იმპლიციტური ფრაგმენტი (#access_token / #error) მარშრუტი არ არის.
  if (h.includes("access_token=") || h.includes("error=")) return ["/", new URLSearchParams()];
  const [path, q] = (h || "/").split("?");
  return [path || "/", new URLSearchParams(q ?? "")];
}

export function useRoute(): [string, URLSearchParams] {
  const read = () => readRoute(location.hash);
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export const go = (path: string) => { location.hash = `#${path}`; };
