<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- FinanceProvider owns browser-local profile snapshots, keeps their financial data isolated, and gates first-use setup before the lock screen so profile changes cannot expose another profile's open forms.
- Password checks use browser Web Crypto digests with per-profile salts; they are demo locks, not real authentication or encrypted storage.
- Expense detail and profile setup are shared shell views rather than separate routes so they work from every transaction list and preserve the underlying page.
- Code.gs serves as the Google Apps Script Web App backend. The app uses offline-first architecture via `src/lib/finance/api.ts` to sync expenses, subscriptions, budgets, and splits to Google Sheets when configured, and operates seamlessly offline/locally when no backend URL is set.
- Preferences use separate accessible Settings, Profile, Budgets, and Data panels within the existing route; this keeps app settings focused without crowding the main navigation.
- The lock screen uses a viewport-height flex layout with its keypad bottom-aligned; profile and password controls remain above it for thumb-friendly unlocking.
- Goal artwork maps existing saved identifiers to a shared SVG icon registry so visual changes never require migrating goal data.
- Android widget display resources and presentation formatting remain separate from finance calculations and Apps Script synchronization so widget redesigns cannot change money or backend behavior.
- The balance and monthly-summary Android providers share one app-generated presentation snapshot and equal launcher dimensions; each updates only its own widget IDs so either can be added independently.
- Expenses spending summaries use all expense transactions in the profile currency, local calendar days and Monday–Sunday weeks, independently of list filters, so searches cannot misrepresent overall spending.
- Expense date groups use full local date keys and the shared daily presentation totals; secondary filters and attachment tools are disclosed on demand to keep primary workflows compact.
