import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider, createHashHistory } from "@tanstack/react-router";
import { getRouter } from "./router";
import "./styles.css";

// On mobile (Capacitor), hash history guarantees offline route resolution and avoids 404s on page resume/reload
const router = getRouter();
router.update({
  history: createHashHistory(),
  context: router.options.context,
});

const rootElement = document.getElementById("root");
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <RouterProvider router={router} />
    </React.StrictMode>,
  );
}
