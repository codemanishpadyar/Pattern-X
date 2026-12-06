import { HelpCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export const GLOSSARY = {
  anomaly: "An unusual record that behaves differently from most others. It needs review – it is not proof of a problem.",
  score: "A number from 0 (very typical) to 1 (the most unusual record in this dataset).",
  sensitivity: "The share of records you expect to be unusual. Higher sensitivity flags more records.",
  feature: "A column the model uses to learn what 'normal' looks like.",
  scaling: "Putting numbers on a similar range so large values don't dominate distance-based models.",
  encoding: "Turning text categories into numbers a model can use.",
  onehot: "Creates a 0/1 column for each category (e.g. Country_UK, Country_FR).",
  label: "Replaces each category with a number (A=0, B=1…). Compact, but implies an order.",
  missing: "Empty cells. You can keep them, remove those rows, or fill them with a typical value.",
  duplicate: "Rows that are exact copies of another row.",
  correlation: "How strongly two numeric columns move together, from -1 (opposite) to +1 (together).",
  deviation: "How far a value is from the typical (median) value, in units of the usual spread.",
  investigate: "Records just below the anomaly threshold – worth a second look.",
};

export default function InfoTip({ term, text, className = "" }) {
  const body = text || GLOSSARY[term];
  if (!body) return null;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label={`What does ${term || "this"} mean?`} data-testid={`infotip-${term || "custom"}`}
            className={`inline-flex align-middle text-[#087D8C]/70 transition-colors hover:text-[#087D8C] ${className}`}>
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs border border-[#CDEFE6] bg-white text-xs leading-relaxed text-[#203959] shadow-lg">{body}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
