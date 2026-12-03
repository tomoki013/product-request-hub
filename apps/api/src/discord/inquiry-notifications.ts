import { WorkerEntrypoint } from "cloudflare:workers";
import { DiscordRest } from "@prh/discord";
import type { Bindings } from "../env";
import { sendInquiryNotice } from "./inquiry-delivery";

/** The inquiry Worker can post only a ticket reference to the configured channel. */
export class InquiryNotifications extends WorkerEntrypoint<Bindings> {
  async postInquiry(ticketNumber: string, jobId: string) {
    const discord = new DiscordRest({
      botToken: this.env.DISCORD_BOT_TOKEN,
      applicationId: this.env.DISCORD_APPLICATION_ID,
      fetch: (input, init) => fetch(input, { ...init, redirect: "manual", signal: AbortSignal.timeout(10_000) }),
    });
    return sendInquiryNotice(discord, ticketNumber, jobId, this.env.ZAKKARY_INQUIRY_CHANNEL_ID);
  }
}
