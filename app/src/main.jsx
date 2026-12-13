import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "./index.css";

export const Application =
  import.meta.env.VITE_USE_MOCK === "true"
    ? lazy(() => import("./MockApp"))
    : lazy(() => import("./connected/Application"));

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<p>Loading…</p>}>
        <Application />
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
