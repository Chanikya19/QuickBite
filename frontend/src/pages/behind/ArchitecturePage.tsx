import React from "react";
import { useTheme } from "../../hooks/useTheme";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { PageTransition } from "../../components/MotionPrimitives";
import { BehindTheScenesNav } from "../../components/BehindTheScenesNav";

export function ArchitecturePage() {
  const { selectedOrderId } = useQuickBiteState();
  const { tokens } = useTheme();

  return (
    <PageTransition>
      <div className="space-y-6">
        <BehindTheScenesNav orderId={selectedOrderId} />

        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">System architecture</h1>
          <p className="mt-1 text-sm text-secondary">
            End-to-end flow across browser UI, FastAPI traced inference, SQLite persistence, and offline ML training.
          </p>
        </div>

        <div className="rounded-card border border-border bg-surface p-5">
          <svg
            viewBox="0 0 840 380"
            className="w-full h-auto"
            role="img"
            aria-label="QuickBite system architecture diagram"
          >
            {/* Browser */}
            <rect x="24" y="32" width="220" height="140" rx="12" fill={tokens.background} stroke={tokens.border} strokeWidth="1.5" />
            <text x="42" y="58" fill={tokens.accent} fontSize="12" fontWeight="500">BROWSER (:5173)</text>
            <text x="42" y="82" fill={tokens.text} fontSize="14" fontWeight="500">React 18 + Vite UI</text>
            <text x="42" y="106" fill={tokens.secondary} fontSize="12">• Customer app (/)</text>
            <text x="42" y="126" fill={tokens.secondary} fontSize="12">• Behind the scenes (/behind-the-scenes)</text>
            <text x="42" y="146" fill={tokens.secondary} fontSize="12">• Demo tour & wide-screen dock</text>

            {/* FastAPI */}
            <rect x="304" y="32" width="240" height="140" rx="12" fill={tokens.background} stroke={tokens.accent} strokeWidth="1.5" />
            <text x="322" y="58" fill={tokens.accent} fontSize="12" fontWeight="500">API SERVER (:8000)</text>
            <text x="322" y="82" fill={tokens.text} fontSize="14" fontWeight="500">FastAPI + Pydantic v2</text>
            <text x="322" y="106" fill={tokens.secondary} fontSize="12">• /restaurants (live ETA badges)</text>
            <text x="322" y="126" fill={tokens.secondary} fontSize="12">• /orders (traced Keras inference)</text>
            <text x="322" y="146" fill={tokens.secondary} fontSize="12">• /advance, /events, /what-if</text>

            {/* Runtime Models & Storage */}
            <rect x="604" y="32" width="212" height="140" rx="12" fill={tokens.background} stroke={tokens.border} strokeWidth="1.5" />
            <text x="622" y="58" fill={tokens.accent} fontSize="12" fontWeight="500">RUNTIME & STORAGE</text>
            <text x="622" y="82" fill={tokens.text} fontSize="14" fontWeight="500">Keras + SHAP + SQLite</text>
            <text x="622" y="106" fill={tokens.secondary} fontSize="12">• eta_dnn.keras + sub-model</text>
            <text x="622" y="126" fill={tokens.secondary} fontSize="12">• KernelExplainer (cached bg)</text>
            <text x="622" y="146" fill={tokens.secondary} fontSize="12">• SQLModel orders & traces</text>

            {/* Offline ML Pipeline */}
            <rect x="140" y="232" width="560" height="118" rx="12" fill={tokens.accentTint} stroke={tokens.accent} strokeWidth="1.25" />
            <text x="160" y="258" fill={tokens.accentTintText} fontSize="12" fontWeight="500">OFFLINE TRAINING PIPELINE (python -m ml.run_pipeline)</text>
            <text x="160" y="284" fill={tokens.text} fontSize="13" fontWeight="500">
              Simulator (24k+ synthetic rows) → Leak-free 80:10:10 & OOF Cleaning → ETA-DNN + 3 Baselines
            </text>
            <text x="160" y="308" fill={tokens.secondary} fontSize="12">
              Quality Gate (MAE & R² vs baselines) → Saved preprocessor_bundle.joblib, eta_dnn.keras, model_metadata.json
            </text>
            <text x="160" y="330" fill={tokens.muted} fontSize="11">
              Every runtime ETA, badge, what-if, and trace activation comes directly from these saved artifacts.
            </text>

            {/* Arrows */}
            <line x1="244" y1="102" x2="300" y2="102" stroke={tokens.accent} strokeWidth="2" />
            <polygon points="300,102 292,97 292,107" fill={tokens.accent} />

            <line x1="544" y1="102" x2="600" y2="102" stroke={tokens.accent} strokeWidth="2" />
            <polygon points="600,102 592,97 592,107" fill={tokens.accent} />

            <line x1="710" y1="232" x2="710" y2="176" stroke={tokens.secondary} strokeWidth="1.5" strokeDasharray="4 4" />
            <polygon points="710,176 705,184 715,184" fill={tokens.secondary} />
          </svg>
        </div>
      </div>
    </PageTransition>
  );
}
