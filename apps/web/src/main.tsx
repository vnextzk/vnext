import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./i18n/index.js";
import App from "./App.js";
import { ThemeProvider } from "./lib/theme.js";
import "./index.css";

const queryClient = new QueryClient();

fetch("/api/site/traffic", {
  method: "POST",
  keepalive: true,
  credentials: "same-origin",
}).catch(() => {});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
