import type { DiscordGuildChannel } from "@prh/discord";
import { ZAKKARY_GUILD } from "./zakkary";

const viewChannel = 1n << 10n;

/** Resolve only an unambiguous private text channel in the Zakkary guild. */
export function notificationChannel(
  channels: DiscordGuildChannel[],
  name: string,
  configuredId?: string,
): DiscordGuildChannel | undefined {
  const matches = channels.filter((channel) => channel.name === name && (!configuredId || channel.id === configuredId));
  const [channel] = matches;
  if (matches.length !== 1 || !channel || channel.type !== 0 ||
    (channel.guild_id && channel.guild_id !== ZAKKARY_GUILD) || !/^\d{17,20}$/.test(channel.id)) return;
  const everyone = channel.permission_overwrites?.find((rule) => rule.type === 0 && rule.id === ZAKKARY_GUILD);
  if (!everyone || !/^\d+$/.test(everyone.deny) || !/^\d+$/.test(everyone.allow) ||
    !(BigInt(everyone.deny) & viewChannel) || (BigInt(everyone.allow) & viewChannel)) return;
  return channel;
}
