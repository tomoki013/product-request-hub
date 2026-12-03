import { WorkerEntrypoint } from "cloudflare:workers";
import { DiscordApiError, DiscordRest } from "@prh/discord";
import type { Bindings } from "../env";
import { opsCommand, ZAKKARY_BOT_NAME, ZAKKARY_GUILD } from "./zakkary";

/** Allows the Cloudflare release operator to apply the fixed guild settings via a private binding. */
export class OperationsRegistration extends WorkerEntrypoint<Bindings> {
  async configure() {
    const discord = new DiscordRest({
      botToken: this.env.DISCORD_BOT_TOKEN,
      applicationId: this.env.DISCORD_APPLICATION_ID,
      fetch: (input, init) => fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) }),
    });
    const [command, member] = await Promise.allSettled([
      discord.upsertGuildCommand(ZAKKARY_GUILD, opsCommand),
      discord.setOwnGuildNickname(ZAKKARY_GUILD, ZAKKARY_BOT_NAME),
    ]);
    const reason = (error: unknown) => error instanceof DiscordApiError ? error.status : "unavailable";
    return {
      command: command.status === "fulfilled" ? command.value : { error: reason(command.reason) },
      nickname: member.status === "fulfilled" ? member.value : { error: reason(member.reason) },
    };
  }
}
