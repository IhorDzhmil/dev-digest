# Business logic: component → hook → pure function

| Part | Does | Does not |
|------|------|----------|
| Pure function | Rules, calculations, filtering, mapping | Import React, `next/*`, the API client; read the clock or storage |
| Hook | State, effects, queries; calls pure functions | Contain long rules; return JSX |
| Component | Calls hooks, picks loading/error/empty/content, renders | Fetch, compute rules, hold magic numbers |
| Page | Reads route params, composes components | Any of the above beyond wiring |

## Example

Before - fetching, a rule, a constant and markup in one place:

```tsx
export function OverdueInvoices({ customerId }: { customerId: string }) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  useEffect(() => {
    fetch(`/api/customers/${customerId}/invoices`).then((r) => r.json()).then(setInvoices);
  }, [customerId]);

  const overdue = invoices.filter(
    (i) => !i.paidAt && Date.now() - Date.parse(i.dueAt) > 14 * 86_400_000,
  );
  return <p>{overdue.length} overdue, {overdue.reduce((sum, i) => sum + i.amount, 0)} total</p>;
}
```

After:

```ts
// constants.ts
/** Days after the due date before an invoice counts as overdue. */
export const GRACE_DAYS = 14;

// helpers.ts - the rule, no React; `now` is passed in, so tests need no fake timers
export function overdueInvoices(invoices: Invoice[], now: number): Invoice[] {
  const limit = now - GRACE_DAYS * 86_400_000;
  return invoices.filter((i) => !i.paidAt && Date.parse(i.dueAt) < limit);
}

export function totalAmount(invoices: Invoice[]): number {
  return invoices.reduce((sum, i) => sum + i.amount, 0);
}
```

```tsx
// data layer
export function useInvoices(customerId: string) {
  return useQuery({
    queryKey: ["invoices", customerId],
    queryFn: () => api.get<Invoice[]>(`/customers/${customerId}/invoices`),
  });
}

// OverdueInvoices.tsx
export function OverdueInvoices({ customerId }: { customerId: string }) {
  const { data, isLoading, isError } = useInvoices(customerId);
  if (isLoading) return <Skeleton />;
  if (isError || !data) return <ErrorState />;

  const overdue = overdueInvoices(data, Date.now());
  return <p>{overdue.length} overdue, {totalAmount(overdue)} total</p>;
}
```

There is no `useOverdueInvoices` here: the component makes one query and one call, so a hook would
only pass values through. Add one when several components need the same combination, or when the
component also juggles state (filters, selection) around it.

## Refactoring an existing component

Go in this order and keep the behavior the same at each step. Behavior includes what the user sees:
move colors, texts and number formats as they are. If a value should become a design token or a
label looks wrong, say so instead of changing it along the way.

1. Constants: name the magic values.
2. Pure rules: move them to `helpers.ts`, with tests. This is usually most of the benefit.
3. Fetching: move it to the data layer.
4. State with its handlers: move to a hook, only if it obscures the rendering.
5. Split the JSX, only if a part has its own responsibility.

Stop when the component is easy to read. Not every component needs all five.

## Where the rule should really live

- The server must enforce it (permissions, prices, limits) → the server decides; the client may
  only mirror it to improve the UI. Prefer a field in the response over repeating the rule.
- Only affects display (sorting, grouping, labels) → the client.
