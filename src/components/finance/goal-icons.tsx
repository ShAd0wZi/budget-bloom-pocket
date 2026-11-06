import { type SVGProps } from "react";
import { IconEducation, IconHome, IconTransport, type AppIcon } from "./icons";

function GoalDrawing({ children, ...props }: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{children}</svg>;
}

export const IconGoal: AppIcon = (props) => <GoalDrawing {...props}><circle cx="11" cy="13" r="8" fill="currentColor" fillOpacity=".12" /><circle cx="11" cy="13" r="4" /><path d="m11 13 9-9m-5 0h5v5" /></GoalDrawing>;
const IconIsland: AppIcon = (props) => <GoalDrawing {...props}><path d="M3 19c5-4 13-4 18 0" fill="currentColor" fillOpacity=".16" /><path d="M12 17c2-4 2-8 1-11M13 6c-4-4-7-1-8 2 3-2 5-2 8-2Zm0 0c3-4 6-2 7 1-3-1-5-1-7-1ZM13 6c-2 0-4 2-4 5M3 21h18" /></GoalDrawing>;
const IconLaptop: AppIcon = (props) => <GoalDrawing {...props}><rect x="5" y="4" width="14" height="12" rx="2" fill="currentColor" fillOpacity=".16" /><path d="M5 16h14l3 4H2l3-4Zm5 2h4M9 8h6" /></GoalDrawing>;
const IconRing: AppIcon = (props) => <GoalDrawing {...props}><circle cx="12" cy="15" r="6.5" /><path d="m7 5 2-3h6l2 3-5 6-5-6Z" fill="currentColor" fillOpacity=".16" /><path d="M7 5h10M9 2l3 9 3-9" /></GoalDrawing>;
const IconShield: AppIcon = (props) => <GoalDrawing {...props}><path d="M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6l-8-3Z" fill="currentColor" fillOpacity=".16" /><path d="m8 12 3 3 5-6" /></GoalDrawing>;
export const IconGoalPlus: AppIcon = (props) => <GoalDrawing {...props}><path d="M12 5v14M5 12h14" /></GoalDrawing>;
export const IconGoalMinus: AppIcon = (props) => <GoalDrawing {...props}><path d="M5 12h14" /></GoalDrawing>;
export const IconGoalDelete: AppIcon = (props) => <GoalDrawing {...props}><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" /></GoalDrawing>;
export const IconGoalAward: AppIcon = (props) => <GoalDrawing {...props}><circle cx="12" cy="9" r="6" fill="currentColor" fillOpacity=".16" /><path d="m8 14-2 7 6-3 6 3-2-7m-7-5 2 2 4-4" /></GoalDrawing>;

// Keep existing saved identifiers intact: this is artwork, not a data migration.
export const GOAL_ICONS = [
  { value: "🎯", label: "Personal goal", Icon: IconGoal },
  { value: "🏝️", label: "Holiday", Icon: IconIsland },
  { value: "🚗", label: "Vehicle", Icon: IconTransport },
  { value: "🏠", label: "Home", Icon: IconHome },
  { value: "💻", label: "Technology", Icon: IconLaptop },
  { value: "🎓", label: "Education", Icon: IconEducation },
  { value: "💍", label: "Wedding", Icon: IconRing },
  { value: "🛡️", label: "Emergency fund", Icon: IconShield },
] as const;

export function GoalIcon({ value, ...props }: SVGProps<SVGSVGElement> & { value?: string | undefined }) {
  const Icon = GOAL_ICONS.find((option) => option.value === value)?.Icon ?? IconGoal;
  return <Icon {...props} />;
}