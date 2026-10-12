import { WorkerEntrypoint } from "cloudflare:workers";
import type { Bindings } from "./env";

const guildId = "1554135150508511292";
const channelId = "1554135150986526903";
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
    const [guildResponse, channelResponse] = await Promise.all([
      this.#discord(`/guilds/${guildId}`),
      this.#discord(`/channels/${channelId}`),
    ]);
    if (!guildResponse.ok || !channelResponse.ok) return {error:"analytics_channel_unavailable",guildStatus:guildResponse.status,channelStatus:channelResponse.status};
    const guild=await guildResponse.json<any>(); const channel=await channelResponse.json<any>();
    if (!guild || !channel || channel.guild_id !== guildId) throw new Error("analytics_channel_unavailable");
    return { applicationId: this.env.DISCORD_APPLICATION_ID, publicKey: this.env.DISCORD_PUBLIC_KEY,
      guildId, channelId, channelName: channel.name, ownerId: guild.owner_id,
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
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(jobId));
    const nonce = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("").slice(0,24);
    const response = await this.#discord(`/channels/${channelId}/messages`, {
      method: "POST", body: JSON.stringify({ embeds: payload.embeds, allowed_mentions: { parse: [] }, nonce, enforce_nonce: true }),
    });
    if (response.status === 429) { const json = await response.json<any>(); return { status: 429, retryAfter: Number(json.retry_after ?? 60) }; }
    if (!response.ok) return { status: response.status };
    const json = await response.json<any>(); return { status: response.status, id: json.id };
  }
}
