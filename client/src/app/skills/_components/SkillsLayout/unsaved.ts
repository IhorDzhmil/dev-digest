"use client";

import React from "react";

/** The open editor reports unsaved changes here; the list asks before leaving them. */
export const UnsavedContext = React.createContext<React.RefObject<boolean> | null>(null);

export function useReportUnsaved(unsaved: boolean): void {
  const ref = React.useContext(UnsavedContext);
  React.useEffect(() => {
    if (!ref) return;
    ref.current = unsaved;
    return () => {
      ref.current = false;
    };
  }, [ref, unsaved]);
}
