ALTER TABLE "skill_versions" ADD COLUMN "message" text;--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN "vetted_at" timestamp with time zone;