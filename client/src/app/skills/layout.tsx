import { SkillsLayout } from "./_components/SkillsLayout";

/* Layout of /skills and /skills/:id — the skill list stays while the page changes. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <SkillsLayout>{children}</SkillsLayout>;
}
