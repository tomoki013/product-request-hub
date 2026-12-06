import { bindings, defineConfig } from "cf/config";

// The API Worker's only deploy configuration (cf CLI). wrangler.config.ts holds the
// build settings cf delegates to wrangler.
// D1: plain SQL migrations live in ../../packages/database/migrations and are applied
// by `pnpm db:migrate` (`cf d1 migrations apply <id> --dir ...`); the id is also in
// package.json. Secrets (`cf workers secrets update <NAME> --worker
// product-request-hub-api --type secret_text`): DISCORD_PUBLIC_KEY,
// DISCORD_APPLICATION_ID, DISCORD_BOT_TOKEN.
// Cloudflare Access (Zero Trust) fronts the management app: CF_ACCESS_TEAM_DOMAIN is
// the team domain, CF_ACCESS_AUD the Access application's Audience (AUD) tag.

export default defineConfig({
	worker: {
		name: "product-request-hub-api",
		compatibilityDate: "2025-09-01",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "src/index.ts",
		observability: {
			enabled: true,
		},
		env: {
			ANALYTICS: bindings.worker({ worker: "zakkary-analytics" }),
			...(process.env.ZAKKARY_OPS_ENABLED === "true" ? {
				INQUIRY_OPERATIONS: bindings.worker({
					worker: "tomokichi-admin-core", exportName: "InquiryOperations", props: { project: "zakkary" },
				}),
				WEEKLY_REPORTS: bindings.worker({ worker: "zakkary-analytics", exportName: "WeeklyReportReader" }),
			} : {}),
			...(process.env.ZAKKARY_INQUIRY_CHANNEL_ID ? {
				ZAKKARY_INQUIRY_CHANNEL_ID: bindings.text(process.env.ZAKKARY_INQUIRY_CHANNEL_ID),
			} : {}),
			WEB_BASE_URL: bindings.text("https://product-request-hub-web.tomoki-ttttt.workers.dev"),
			CF_ACCESS_TEAM_DOMAIN: bindings.text("tomoki-ttttt.cloudflareaccess.com"),
			CF_ACCESS_AUD: bindings.text("c02841484d0af4ab8f318553ced2464fd998a3fd8b9f781a6edd18b76e4257f0"),
			DB: bindings.d1({
				name: "product-request-hub",
				id: "5df255d3-5631-43d9-a3e5-624dba61f99b",
			}),
		},
	},
});
