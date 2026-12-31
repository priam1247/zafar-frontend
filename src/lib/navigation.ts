"use client";

import { useCallback, useEffect, useState } from "react";

const PREVIEW_PARAMS = ["demo", "admin", "maintenance"] as const;

export function preservePreviewParams(href: string, search: string): string {
  const hashIndex = href.indexOf("#");
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const queryIndex = withoutHash.indexOf("?");
  const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const params = new URLSearchParams(
    queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : "",
  );
  const current = new URLSearchParams(search);

  for (const key of PREVIEW_PARAMS) {
    if (current.get(key) === "1" && !params.has(key)) params.set(key, "1");
  }

  const query = params.toString();
  return `${path}${query ? `?${query}` : ""}${hash}`;
}

/** Keep local demo flags on app-internal links without server/client render drift. */
export function usePreviewHref() {
  const [search, setSearch] = useState("");

  useEffect(() => {
    setSearch(window.location.search);
  }, []);

  return useCallback((href: string) => preservePreviewParams(href, search), [search]);
}
