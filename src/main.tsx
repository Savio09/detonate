import React from "react";
import ReactDOM from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import App from "./App.tsx";
import "./index.css";

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;

function MissingConvexConfig() {
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-sm space-y-3">
        <h1 className="text-lg font-semibold text-slate-900">
          Connect Convex to run Detonate
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">
            VITE_CONVEX_URL
          </code>{" "}
          is not set yet. Start your local Convex backend first so it populates{" "}
          <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">
            .env.local
          </code>
          :
        </p>
        <pre className="rounded-lg bg-slate-900 p-3 font-mono text-xs text-stone-100 overflow-x-auto">
          npx convex dev
        </pre>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {convexUrl ? (
      <ConvexProvider client={new ConvexReactClient(convexUrl)}>
        <App />
      </ConvexProvider>
    ) : (
      <MissingConvexConfig />
    )}
  </React.StrictMode>,
);
