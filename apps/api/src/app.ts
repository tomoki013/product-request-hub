import { createDb, type Database } from "@prh/database";
import { DiscordRest, verifyDiscordRequest, type Interaction } from "@prh/discord";
import type { ApiErrorBody } from "@prh/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { requireUser } from "./auth";
import { handleInteraction } from "./discord/interactions";
import { operations } from "./discord/operations";
import { DiscordSync } from "./discord/sync";
import { ZAKKARY_GUILD, ZAKKARY_REQUEST_CHANNEL } from "./discord/zakkary";
import type { AppEnv, Bindings } from "./env";
import { AppError } from "./errors";
import { adminRoutes } from "./routes/admin";
import { requestRoutes } from "./routes/requests";
import { createServices, type Services } from "./services";

export interface AppDeps {
  /** Overrides for tests. */
  db?: (env: Bindings) => Database;
  fetch?: typeof fetch;
}

export function createApp(deps: AppDeps = {}) {
  const app = new Hono<AppEnv>();

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json<ApiErrorBody>(
        { error: { code: err.code, message: err.message, details: err.details } },
        err.status,
      );
    }
    console.error(err);
    return c.json<ApiErrorBody>({ error: { code: "internal", message: "Internal Server Error" } }, 500);
  });

  // Per-request wiring.
  app.use("*", async (c, next) => {
    const db = deps.db ? deps.db(c.env) : createDb(c.env.DB);
    const defer = (task: Promise<unknown>) => {
      try {
        c.executionCtx.waitUntil(task);
      } catch {
        // No ExecutionContext (e.g. unit tests): let the promise run on its own.
        void task;
      }
    };
    const rest = new DiscordRest({
      botToken: c.env.DISCORD_BOT_TOKEN,
      applicationId: c.env.DISCORD_APPLICATION_ID,
      fetch: deps.fetch,
    });
    let services: Services | undefined;
    const sync = new DiscordSync({ rest, services: () => services!, webBaseUrl: c.env.WEB_BASE_URL, defer });
    services = createServices(db, sync);

    c.set("db", db);
    c.set("services", services);
    c.set("discord", { rest, sync, defer });
    await next();
  });

  app.get("/health", (c) => c.json({ ok: true }));

  app.post("/discord/interactions", async (c) => {
    const body = await c.req.text();
    const valid = await verifyDiscordRequest(
      body,
      c.req.header("x-signature-ed25519"),
      c.req.header("x-signature-timestamp"),
      c.env.DISCORD_PUBLIC_KEY,
    );
    if (!valid) return c.text("invalid request signature", 401);

    const interaction = JSON.parse(body) as Interaction;
    if (interaction.data?.name === "analytics" && c.env.ANALYTICS) {
      return c.env.ANALYTICS.fetch(new Request("https://analytics.internal/discord/interactions", {
        method: "POST", body, headers: {
          "content-type": "application/json",
          "x-signature-ed25519": c.req.header("x-signature-ed25519")!,
          "x-signature-timestamp": c.req.header("x-signature-timestamp")!,
        },
      }));
    }

    const { rest, sync, defer } = c.get("discord");
    const services = c.get("services");
    if (interaction.data?.name === "ops") {
      return c.json(operations(interaction, c.env, {
        rest, defer,
        countRequests: () => services.requests.countNeedsReview(ZAKKARY_GUILD, ZAKKARY_REQUEST_CHANNEL),
      }));
    }
    const response = await handleInteraction(interaction, {
      services,
      rest,
      sync,
      defer,
    });
    return c.json(response);
  });

  const api = new Hono<AppEnv>();
  api.use("*", async (c, next) => {
    const origin = c.env.WEB_BASE_URL;
    return cors({ origin, credentials: true, allowHeaders: ["cf-access-jwt-assertion", "content-type"] })(c, next);
  });
  api.use("*", requireUser);
  api.route("/requests", requestRoutes);
  api.route("/", adminRoutes);
  app.route("/api", api);

  return app;
}

export type App = ReturnType<typeof createApp>;
