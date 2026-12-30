# Test Quality Reviewer: control experiment

Shows that skills change a review: the same agent reviews the same pull request without and
with its skills. The result depends on the model, so this is a manual check, not a test.

## 1. Prepare a pull request
Use any test repository that DevDigest can import. On a new branch add the two files below
and open a pull request. The test covers only the happy path on purpose.

`src/shipping.ts`
```ts
export function shippingCost(weightKg: number, country: string, isMember: boolean): number {
  if (weightKg <= 0) throw new Error('Weight must be positive');
  let cost = country === 'UA' ? 50 : 200;
  if (weightKg > 20) cost += (weightKg - 20) * 10;
  if (isMember) cost = cost * 0.9;
  return cost;
}
```

`src/shipping.test.ts`
```ts
import { expect, it } from 'vitest';
import { shippingCost } from './shipping';

it('calculates the shipping cost', () => {
  expect(shippingCost(5, 'UA', false)).toBe(50);
});
```

## 2. Create the agent
**Agents → New agent.** Name: `Test Quality Reviewer`. Description: `Finds gaps and weak spots in
tests`. System prompt: the full text of [test-quality-reviewer.md](test-quality-reviewer.md).
Choose a provider and a model (see [choosing-a-model.md](choosing-a-model.md)).

## 3. Create the skills
| Skill | How |
|---|---|
| [uncovered-branches](skills/uncovered-branches.md) | Add Skill → Create |
| [edge-cases](skills/edge-cases.md) | Add Skill → Create |
| [over-mocking](skills/over-mocking.md) | Add Skill → Create |
| [flaky-tests](skills/flaky-tests.md) | Add Skill → Import from file, choose the `.md` file |

- For Create, copy `name` and `description` from the block between the `---` lines into their
  fields, and only the text **below** that block into Skill body. Type: `rubric`.
- The imported skill is disabled and marked "needs vetting". Read it in Preview, then enable it.

## 4. Run and compare
1. **Control run:** link no skills to the agent and review the pull request.
2. **Run with skills:** link all four in the Skills tab of the agent and review it again.
3. Open the traces of both runs and fill in the table.

| | Without skills | With skills |
|---|---|---|
| Log line `skills: …` | | |
| Tokens of the skills block | none | |
| `tokens_in` | | |
| Reports the `throw` branch, the other country, the weight surcharge, the member discount | | |
| Reports the boundary 20 kg | | |

**Expected:** the first run misses some or all of these gaps, and the second one names them with
the branch and the missing input. Keep the model the same. If the first run already finds
everything, compare how precise the findings are, or repeat with a weaker model.

## 5. Check the switch
Disable `edge-cases` on the Skills page and run again. The skill must be missing from the log line
and from the skills block in the trace, although it is still linked to the agent.
