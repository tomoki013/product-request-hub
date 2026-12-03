import { opsCommand, ZAKKARY_BOT_NAME, ZAKKARY_GUILD, ZAKKARY_INQUIRY_CHANNEL } from "../apps/api/src/discord/zakkary.ts";

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) throw new Error("DISCORD_BOT_TOKEN must be set in the process environment.");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const channel = process.env.ZAKKARY_INQUIRY_CHANNEL_ID;
if (args.some((arg) => arg !== "--apply") || (channel && !/^\d{17,20}$/.test(channel))) {
  throw new Error("Usage: node scripts/configure-zakkary-ops.mts [--apply]");
}

async function discord<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    method,
    headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Discord returned HTTP ${response.status} for ${method} ${path}`);
  return response.json() as Promise<T>;
}

const guildPath = `/guilds/${ZAKKARY_GUILD}`;
const bot = await discord<{ id: string }>("/users/@me");
const [guild, member] = await Promise.all([
  discord<{ roles: { id: string; permissions: string }[] }>(guildPath),
  discord<{ roles: string[]; nick?: string }>(`${guildPath}/members/${bot.id}`),
]);
const everyone = BigInt(guild.roles.find((role) => role.id === ZAKKARY_GUILD)?.permissions ?? "0");
const botPermissions = guild.roles.reduce((permissions, role) => (
  member.roles.includes(role.id) ? permissions | BigInt(role.permissions) : permissions
), everyone);
const administrator = Boolean(botPermissions & 8n);
const canCreateChannel = administrator || Boolean(botPermissions & 16n);
const canChangeNickname = administrator || Boolean(botPermissions & (1n << 26n));

console.log(JSON.stringify({ nickname: member.nick ?? null, canCreateChannel, canChangeNickname }));

if (channel) {
  const destination = await discord<{
    guild_id: string;
    name: string;
    type: number;
    permission_overwrites?: { id: string; type: number; allow: string; deny: string }[];
  }>(`/channels/${channel}`);
  const view = 1n << 10n;
  const send = 1n << 11n;
  const overwrite = (permissions: bigint, entry?: { allow: string; deny: string }) =>
    entry ? (permissions & ~BigInt(entry.deny)) | BigInt(entry.allow) : permissions;
  const overwrites = destination.permission_overwrites ?? [];
  const everyoneRule = overwrites.find(
    (entry) => entry.type === 0 && entry.id === ZAKKARY_GUILD,
  );
  const publicView = Boolean(overwrite(everyone, everyoneRule) & view);
  const roles = overwrites.filter((entry) => entry.type === 0 && member.roles.includes(entry.id));
  const denied = roles.reduce((mask, role) => mask | BigInt(role.deny), 0n);
  const allowed = roles.reduce((mask, role) => mask | BigInt(role.allow), 0n);
  const memberRule = overwrites.find((entry) => entry.type === 1 && entry.id === bot.id);
  const effective = overwrite((overwrite(botPermissions, everyoneRule) & ~denied) | allowed, memberRule);
  if (destination.guild_id !== ZAKKARY_GUILD || destination.type !== 0 ||
    destination.name !== ZAKKARY_INQUIRY_CHANNEL || publicView ||
    (!administrator && (effective & (view | send)) !== (view | send))) {
    throw new Error("The destination must be a private Zakkary text channel the bot can post in.");
  }
  console.log("The configured inquiry channel is private and writable by the bot.");
}

if (apply) {
  if (member.nick !== ZAKKARY_BOT_NAME) {
    if (!canChangeNickname) throw new Error("The bot needs Change Nickname in the Zakkary server.");
    await discord(`${guildPath}/members/@me`, "PATCH", { nick: ZAKKARY_BOT_NAME });
  }
  const command = await discord<{ name: string }>(`/applications/${bot.id}/guilds/${ZAKKARY_GUILD}/commands`, "POST", opsCommand);
  console.log(`Registered /${command.name} as ${ZAKKARY_BOT_NAME}.`);
}
