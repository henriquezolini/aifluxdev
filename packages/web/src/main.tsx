import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { AppRoutes } from "./AppRoutes.tsx";
import { createQueryClient } from "./api/query-client.ts";
import "./styles/index.css";
import { Toaster } from "./ui/Toast.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("Elemento #root ausente no index.html.");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient()}>
      <BrowserRouter>
        <AppRoutes />
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
