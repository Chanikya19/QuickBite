import React from "react";
import { Link } from "react-router-dom";
import { Clock, Cpu, Route, ShieldCheck, ArrowRight } from "lucide-react";
import { PageTransition } from "../../components/MotionPrimitives";

export const AboutPage: React.FC = () => {
  return (
    <PageTransition className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-3xl border border-[#EAE7E2] bg-white p-8 shadow-card sm:p-10">
        <span className="rounded-full bg-[#FFF0EB] px-3 py-1 text-xs font-semibold text-[#E85D3F]">
          About QuickBite
        </span>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#20201E] sm:text-4xl">
          How QuickBite predicts delivery times with precision
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#77736D]">
          Traditional delivery apps rely on static distance averages. QuickBite combines a modern
          ordering storefront with a trained TensorFlow Quantile Deep Neural Network that learns
          kitchen preparation patterns, rider speeds, congestion, and weather impacts to deliver
          calibrated P10–P90 arrival windows.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-5">
            <Clock className="h-5 w-5 text-[#E85D3F]" />
            <h2 className="mt-3 text-base font-bold text-[#20201E]">Runtime Quantile Inference</h2>
            <p className="mt-1.5 text-sm text-[#77736D]">
              Every order placement executes live TensorFlow inference producing P10 optimistic, P50
              median, and P90 conservative arrival times.
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-5">
            <Route className="h-5 w-5 text-[#26845B]" />
            <h2 className="mt-3 text-base font-bold text-[#20201E]">Dynamic Condition Updates</h2>
            <p className="mt-1.5 text-sm text-[#77736D]">
              When simulated traffic, weather, or kitchen delays occur mid-delivery, QuickBite
              reruns the neural network to recalculate remaining minutes.
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-5">
            <Cpu className="h-5 w-5 text-[#20201E]" />
            <h2 className="mt-3 text-base font-bold text-[#20201E]">SHAP Explainability</h2>
            <p className="mt-1.5 text-sm text-[#77736D]">
              Post-delivery journey reports break down how route distance, traffic, weather, prep
              load, and driver speed shaped the final ETA.
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-5">
            <ShieldCheck className="h-5 w-5 text-[#D99A31]" />
            <h2 className="mt-3 text-base font-bold text-[#20201E]">Transparent Simulation</h2>
            <p className="mt-1.5 text-sm text-[#77736D]">
              Route maps, payments, and synthetic training records are clearly labelled as
              simulated for reliable academic and technical demonstration.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/restaurants"
            className="inline-flex items-center gap-2 rounded-full bg-[#E85D3F] px-6 py-3 text-sm font-semibold text-white hover:bg-[#D44D30]"
          >
            <span>Explore Restaurants</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/intelligence"
            className="inline-flex items-center gap-2 rounded-full border border-[#EAE7E2] bg-white px-6 py-3 text-sm font-semibold text-[#20201E] hover:bg-[#FAF9F6]"
          >
            <span>Open ML Intelligence Dashboard</span>
          </Link>
        </div>
      </div>
    </PageTransition>
  );
};
