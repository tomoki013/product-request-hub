import type { DiscordRest } from "@prh/discord";
import { notificationChannel } from "./notification-channel";
import { ZAKKARY_GUILD, ZAKKARY_INQUIRY_CHANNEL, ZAKKARY_SUPPORT_URL } from "./zakkary";

export async function sendInquiryNotice(
  discord: Pick<DiscordRest, "getGuildChannels" | "createMessage">,
  ticketNumber: string,
  jobId: string,
  configuredId?: string,
): Promise<boolean | "waiting_for_channel"> {
  if (typeof ticketNumber !== "string" || !/^TK-[0-9]{1,20}$/.test(ticketNumber) ||
    typeof jobId !== "string" || jobId.length === 0 || jobId.length > 200) return false;
  try {
    const channels = await discord.getGuildChannels(ZAKKARY_GUILD);
    const target = notificationChannel(channels, ZAKKARY_INQUIRY_CHANNEL, configuredId);
    if (!target) return "waiting_for_channel";

    const url = new URL(ZAKKARY_SUPPORT_URL);
    url.searchParams.set("ticket", ticketNumber);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`inquiry:${jobId}`));
    const nonce = Array.from(new Uint8Array(digest).subarray(0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
    await discord.createMessage(target.id, {
      content: `新着問い合わせ ${ticketNumber}\n<${url}>`,
      allowed_mentions: { parse: [] },
      flags: 4,
      nonce,
      enforce_nonce: true,
    });
    return true;
  } catch {
    return false;
  }
}
