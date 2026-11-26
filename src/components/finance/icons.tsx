import type { SVGProps, ReactElement } from "react";

/**
 * Ledgerly's own duotone icon set: a soft tinted fill layer plus a rounded
 * stroke, drawn for this app so it doesn't look like a stock icon pack.
 */
export type AppIcon = (props: SVGProps<SVGSVGElement>) => ReactElement;

function make(name: string, fill: ReactElement, stroke: ReactElement): AppIcon {
  const Icon: AppIcon = ({ className, ...rest }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} {...rest}>
      <g fill="currentColor" stroke="none" opacity={0.22}>{fill}</g>
      {stroke}
    </svg>
  );
  (Icon as { displayName?: string }).displayName = name;
  return Icon;
}

export const IconHome = make("Home",
  <path d="M5 10.5 12 5l7 5.5V19a1 1 0 0 1-1 1h-3.5v-5h-5v5H6a1 1 0 0 1-1-1z" />,
  <><path d="M3.5 11.5 12 4.5l8.5 7" /><path d="M5.5 10v8.5A1.5 1.5 0 0 0 7 20h3v-4.5a2 2 0 0 1 4 0V20h3a1.5 1.5 0 0 0 1.5-1.5V10" /></>);

export const IconLedger = make("Ledger",
  <rect x="4.5" y="3.5" width="15" height="17" rx="3" />,
  <><rect x="4.5" y="3.5" width="15" height="17" rx="3" /><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" /></>);

export const IconInsights = make("Insights",
  <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z" />,
  <><path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" /><path d="M15 3.9A8.5 8.5 0 0 1 20.1 9H15z" /></>);

export const IconSavings = make("Savings",
  <circle cx="12" cy="13" r="6.5" />,
  <><circle cx="12" cy="13" r="7" /><path d="M12 9.5v7M14 11c-.4-.7-1.2-1-2-1-1.1 0-2 .6-2 1.5s.9 1.3 2 1.5 2 .6 2 1.5-.9 1.5-2 1.5c-.8 0-1.6-.3-2-1" /><path d="M9 3.5h6" /></>);

export const IconPlans = make("Plans",
  <rect x="4" y="5.5" width="16" height="14.5" rx="3" />,
  <><rect x="4" y="5.5" width="16" height="14.5" rx="3" /><path d="M8 3.5v4M16 3.5v4M4 10.5h16" /><path d="m9.5 15 1.8 1.8 3.4-3.6" /></>);

export const IconSettings = make("Settings",
  <circle cx="12" cy="12" r="3" />,
  <><path d="M5 7h7M16 7h3M5 17h3M12 17h7" /><circle cx="14" cy="7" r="2" /><circle cx="10" cy="17" r="2" /><path d="M5 12h11M19 12h0" /></>);

export const IconWallet = make("Wallet",
  <rect x="3.5" y="6.5" width="17" height="13" rx="3" />,
  <><path d="M17 6.5V5a1.5 1.5 0 0 0-1.9-1.4L5 6.5" /><rect x="3.5" y="6.5" width="17" height="13" rx="3" /><path d="M16 13h1.5" /></>);

// Categories
export const IconFood = make("Food",
  <path d="M5 11h14a7 7 0 0 1-14 0z" />,
  <><path d="M4 11h16a8 8 0 0 1-16 0z" /><path d="M9 7.5c0-1 1-1.5 1-2.5M13 7.5c0-1 1-1.5 1-2.5" /></>);
export const IconGroceries = make("Groceries",
  <path d="M5 9h14l-1.3 9.2A2 2 0 0 1 15.7 20H8.3a2 2 0 0 1-2-1.8z" />,
  <><path d="M4 9h16l-1.4 9.3A2 2 0 0 1 16.6 20H7.4a2 2 0 0 1-2-1.7z" /><path d="M8.5 9 11 4M15.5 9 13 4M10 13v3M14 13v3" /></>);
export const IconTransport = make("Transport",
  <path d="M5 12h14v4.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" />,
  <><path d="m5 12 1.6-4.3A2 2 0 0 1 8.5 6.5h7a2 2 0 0 1 1.9 1.2L19 12" /><rect x="4" y="12" width="16" height="5.5" rx="1.5" /><path d="M6.5 17.5V19M17.5 17.5V19M7.5 14.8h1M15.5 14.8h1" /></>);
export const IconShopping = make("Shopping",
  <path d="M5 8h14l-1 12H6z" />,
  <><path d="M5 8h14l-.9 11.1A1 1 0 0 1 17.1 20H6.9a1 1 0 0 1-1-.9z" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></>);
export const IconBills = make("Bills",
  <path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z" />,
  <><path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z" /><path d="M9 8h6M9 11.5h6M9 15h3" /></>);
export const IconFun = make("Fun",
  <path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" />,
  <path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" />);
export const IconHealth = make("Health",
  <path d="M12 20s-7.5-4.3-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.7-7.5 10-7.5 10z" />,
  <><path d="M12 20s-7.5-4.3-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.7-7.5 10-7.5 10z" /><path d="M8 12.5h2l1-2 2 4 1-2h2" /></>);
export const IconTravel = make("Travel",
  <path d="M10 4.5h4v3h-4z" />,
  <><rect x="5" y="7.5" width="14" height="11.5" rx="2.5" /><path d="M10 7.5v-2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2M9 11v4.5M15 11v4.5M8 19v1M16 19v1" /></>);
export const IconEducation = make("Education",
  <path d="M12 5 3 9.5 12 14l9-4.5z" />,
  <><path d="M12 5 3 9.5 12 14l9-4.5z" /><path d="M7 11.5v4c1.5 1.5 3.2 2 5 2s3.5-.5 5-2v-4M21 9.5v5" /></>);
export const IconSalary = make("Salary",
  <rect x="3.5" y="6.5" width="17" height="11" rx="2.5" />,
  <><rect x="3.5" y="6.5" width="17" height="11" rx="2.5" /><circle cx="12" cy="12" r="2.3" /><path d="M7 9.5v0M17 14.5v0" /></>);
export const IconOther = make("Other",
  <rect x="4" y="4" width="16" height="16" rx="5" />,
  <><rect x="4" y="4" width="16" height="16" rx="5" /><path d="M8.5 12h0M12 12h0M15.5 12h0" strokeWidth={2.4} /></>);
export const IconSubscriptions = make("Subscriptions",
  <circle cx="12" cy="12" r="7" />,
  <><path d="M17.5 8.5A6.5 6.5 0 0 0 6 9" /><path d="M6.5 15.5A6.5 6.5 0 0 0 18 15" /><path d="M6 5.5V9h3.5M18 18.5V15h-3.5" /></>);
export const IconGift = make("Gift",
  <rect x="4.5" y="10.5" width="15" height="9" rx="2" />,
  <><rect x="4" y="10" width="16" height="9.5" rx="2" /><path d="M3.5 7.5h17v2.5h-17zM12 7.5v12M12 7.5c-1.8 0-3-1-3-2.2S10.2 3.5 12 6c1.8-2.5 3-.7 3 .3S13.8 7.5 12 7.5" /></>);
export const IconRefund = make("Refund",
  <circle cx="12" cy="12" r="6.5" />,
  <><path d="M8 7H4.5v3.5" /><path d="M4.8 10.2A7.5 7.5 0 1 1 6 16.5" /><path d="M12 8.5v7M14 10c-.4-.6-1-.8-2-.8-1.1 0-2 .5-2 1.4s.9 1.2 2 1.4 2 .5 2 1.4-.9 1.4-2 1.4c-.9 0-1.6-.3-2-.8" /></>);
export const IconCarryover = make("Carryover",
  <rect x="4" y="5.5" width="16" height="13" rx="3" />,
  <><path d="M12 4.5v15" strokeDasharray="2 2" /><path d="M5 12h13M14.5 8.5 18.5 12l-4 3.5" /></>);
