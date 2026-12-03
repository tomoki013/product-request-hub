import { WorkerEntrypoint } from "cloudflare:workers";
import type { DiscordGuildChannel } from "@prh/discord";
import type { Bindings } from "./env";
import { notificationChannel } from "./discord/notification-channel";
import { ZAKKARY_ANALYTICS_CHANNEL, ZAKKARY_GUILD as guildId } from "./discord/zakkary";

export function validReport(payload: any): boolean {
  if (!Array.isArray(payload?.embeds) || payload.embeds.length !== 1) return false;
  const embed = payload.embeds[0];
  try {
    const url = new URL(embed.url);
    return url.origin === "https://admin.zakkary.app" && url.pathname === "/admin/analytics/google"
      && typeof embed.title === "string" && embed.title.startsWith("Zakkary ")
      && JSON.stringify(payload).length < 10000;
  } catch { return false; }
}

// Private service RPC only. The Bot credential never leaves this Worker.
export class AnalyticsNotifications extends WorkerEntrypoint<Bindings> {
  async #discord(path: string, init: RequestInit = {}) {
    return fetch(`https://discord.com/api/v10${path}`, {
      ...init, headers: { authorization: `Bot ${this.env.DISCORD_BOT_TOKEN}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(15000), redirect: "manual",
    });
  }
  async inspect() {
    const [guildResponse, channelsResponse] = await Promise.all([
      this.#discord(`/guilds/${guildId}`),
      this.#discord(`/guilds/${guildId}/channels`),
    ]);
    if (!guildResponse.ok || !channelsResponse.ok) return {error:"analytics_channel_unavailable",guildStatus:guildResponse.status,channelStatus:channelsResponse.status};
    const guild=await guildResponse.json<any>();
    const channel = notificationChannel(await channelsResponse.json<DiscordGuildChannel[]>(), ZAKKARY_ANALYTICS_CHANNEL);
    return { applicationId: this.env.DISCORD_APPLICATION_ID, publicKey: this.env.DISCORD_PUBLIC_KEY,
      guildId, channelId: channel?.id ?? null, channelName: ZAKKARY_ANALYTICS_CHANNEL, ownerId: guild.owner_id,
      adminRoleIds: guild.roles.filter((r: any) => (BigInt(r.permissions) & 8n) !== 0n).map((r: any) => r.id) };
  }
  async register(command: any) {
    if (command?.name !== "analytics" || command.default_member_permissions !== "8") throw new Error("invalid_analytics_command");
    // Upsert one named guild command; preserve existing /request commands.
    const response = await this.#discord(`/applications/${this.env.DISCORD_APPLICATION_ID}/guilds/${guildId}/commands`, { method: "POST", body: JSON.stringify(command) });
    if (!response.ok) return { status: response.status };
    const result = await response.json<any>(); return { status: response.status, id: result.id, name: result.name };
  }
  async send(payload: any, jobId: string) {
    if (!validReport(payload) || typeof jobId !== "string" || jobId.length > 200) throw new Error("invalid_analytics_report");
    const channels = await this.#discord(`/guilds/${guildId}/channels`);
    if (channels.status === 429) return this.#rateLimit(channels);
    if (!channels.ok) return { status: channels.status };
    const target = notificationChannel(await channels.json<DiscordGuildChannel[]>(), ZAKKARY_ANALYTICS_CHANNEL);
    if (!target) return { status: 404, waitingForChannel: true };
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(jobId));
    const nonce = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("").slice(0,24);
    const response = await this.#discord(`/channels/${target.id}/messages`, {
      method: "POST", body: JSON.stringify({ embeds: payload.embeds, allowed_mentions: { parse: [] }, nonce, enforce_nonce: true }),
    });
    if (response.status === 429) return this.#rateLimit(response);
    if (!response.ok) return { status: response.status };
    const json = await response.json<any>(); return { status: response.status, id: json.id };
  }

  async #rateLimit(response: Response) {
    const json = await response.json<{ retry_after?: number }>();
    return { status: 429, retryAfter: Number(json.retry_after ?? 60) };
  }
}
