"use client";
import { useEffect } from "react";

/** للاستعراض فقط: يمنع القائمة المختصرة واختصارات الحفظ والطباعة */
export function NoSave() {
  useEffect(() => {
    const menu = (e: Event) => e.preventDefault();
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["s", "p"].includes(e.key.toLowerCase())) e.preventDefault();
    };
    document.addEventListener("contextmenu", menu);
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("contextmenu", menu);
      document.removeEventListener("keydown", keys);
    };
  }, []);
  return null;
}
