import { useEffect } from "react";
import { APP_NAME } from "./config";

/** Sets the browser tab title for the current page. */
export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
