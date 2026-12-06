import { useEffect, useState } from "react";

/** მარტივი hash-როუტერი (GitHub Pages-ზე სერვერული fallback არ გვჭირდება). */
export function useRoute(): [string, URLSearchParams] {
  const read = () => {
    const h = location.hash.replace(/^#/, "");
    if (h.includes("access_token=") || h.includes("error=")) return ["/", new URLSearchParams()] as [string, URLSearchParams];
    const [path, q] = (h || "/").split("?");
    return [path || "/", new URLSearchParams(q ?? "")] as [string, URLSearchParams];
  };
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export const go = (path: string) => { location.hash = `#${path}`; };
