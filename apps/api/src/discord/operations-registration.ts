import { WorkerEntrypoint } from "cloudflare:workers";
import type { Bindings } from "../env";
import { opsCommand, ZAKKARY_BOT_NAME, ZAKKARY_GUILD } from "./zakkary";

/** Allows the Cloudflare release operator to apply the fixed guild settings via a private binding. */
export class OperationsRegistration extends WorkerEntrypoint<Bindings> {
  async configure() {
    const [command, member] = await Promise.allSettled([
      this.#write<{ id: string; name: string }>(
        `/applications/${this.env.DISCORD_APPLICATION_ID}/guilds/${ZAKKARY_GUILD}/commands`,
        "POST",
        opsCommand,
      ),
      this.#write<{ nick: string | null }>(
        `/guilds/${ZAKKARY_GUILD}/members/@me`,
        "PATCH",
        { nick: ZAKKARY_BOT_NAME },
      ),
    ]);
    const reason = (error: unknown) => error instanceof Error ? error.name : "unavailable";
    return {
      command: command.status === "fulfilled" ? command.value : { error: reason(command.reason) },
      nickname: member.status === "fulfilled" ? member.value : { error: reason(member.reason) },
    };
  }

  async #write<T>(path: string, method: string, body: object): Promise<T | { error: number }> {
    const response = await fetch(`https://discord.com/api/v10${path}`, {
      method,
      headers: { authorization: `Bot ${this.env.DISCORD_BOT_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
      redirect: "manual",
    });
    if (response.ok) return response.json<T>();
    await response.body?.cancel();
    return { error: response.status };
  }
}
