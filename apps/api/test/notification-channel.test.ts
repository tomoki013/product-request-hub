import { DiscordRest, type DiscordGuildChannel } from "@prh/discord";
import { expect, it, vi } from "vitest";
import { sendInquiryNotice } from "../src/discord/inquiry-delivery";
import { notificationChannel } from "../src/discord/notification-channel";
import { ZAKKARY_ANALYTICS_CHANNEL, ZAKKARY_GUILD, ZAKKARY_INQUIRY_CHANNEL } from "../src/discord/zakkary";

const inquiry: DiscordGuildChannel = {
  id: "123456789012345678",
  guild_id: ZAKKARY_GUILD,
  type: 0,
  name: ZAKKARY_INQUIRY_CHANNEL,
  permission_overwrites: [{ type: 0, id: ZAKKARY_GUILD, deny: "1024", allow: "0" }],
};
const analytics: DiscordGuildChannel = { ...inquiry, id: "223456789012345678", name: ZAKKARY_ANALYTICS_CHANNEL };
const shared: DiscordGuildChannel = { ...inquiry, id: "323456789012345678", name: "全体共有チャンネル", permission_overwrites: [] };

it("looks up the channel again when the next inquiry arrives after it is created", async () => {
  let channels = [shared, analytics];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => (
    init?.method === "GET" ? Response.json(channels) : Response.json({ id: "message", channel_id: inquiry.id })
  ));
  const discord = new DiscordRest({ applicationId: "bot", botToken: "test", fetch });
  expect(await sendInquiryNotice(discord, "TK-000001", "before")).toBe("waiting_for_channel");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[0]).toBe(`https://discord.com/api/v10/guilds/${ZAKKARY_GUILD}/channels`);
  channels = [shared, analytics, inquiry];
  expect(await sendInquiryNotice(discord, "TK-000002", "after")).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[2]?.[0]).toBe(`https://discord.com/api/v10/channels/${inquiry.id}/messages`);
  expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toMatchObject({
    content: "新着問い合わせ TK-000002\n<https://admin.zakkary.app/admin/support?ticket=TK-000002>",
    allowed_mentions: { parse: [] },
    enforce_nonce: true,
  });
});

it("requires distinct, explicitly private destinations for inquiry and analytics posts", () => {
  expect(notificationChannel([shared, inquiry, analytics], ZAKKARY_ANALYTICS_CHANNEL)).toBe(analytics);
  expect(notificationChannel([shared, inquiry], ZAKKARY_ANALYTICS_CHANNEL)).toBeUndefined();
  expect(notificationChannel([{ ...analytics, permission_overwrites: [] }], ZAKKARY_ANALYTICS_CHANNEL)).toBeUndefined();
  expect(notificationChannel([analytics, { ...analytics, id: shared.id }], ZAKKARY_ANALYTICS_CHANNEL)).toBeUndefined();
  expect(notificationChannel([shared, inquiry, analytics], ZAKKARY_INQUIRY_CHANNEL, shared.id)).toBeUndefined();
});
