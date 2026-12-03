import type { DiscordRest, Interaction, InteractionResponse } from "@prh/discord";
import type { Bindings } from "../env";
import {
  ZAKKARY_ANALYTICS_URL, ZAKKARY_BOT_NAME, ZAKKARY_GUILD, ZAKKARY_SUPPORT_URL,
} from "./zakkary";

const privateReply = (content: string) => ({ type: 4, data: { content, flags: 64 } });
const number = (count: number) => count.toLocaleString("ja-JP");

export function operations(
  interaction: Interaction,
  env: Bindings,
  dependencies: {
    rest: DiscordRest;
    defer: (task: Promise<unknown>) => void;
    countRequests: () => Promise<number>;
  },
): InteractionResponse {
  const permissions = interaction.member?.permissions ?? "";
  if (interaction.type !== 2 || interaction.guild_id !== ZAKKARY_GUILD ||
    interaction.application_id !== env.DISCORD_APPLICATION_ID ||
    !/^\d{1,24}$/.test(permissions) || !(BigInt(permissions) & 8n)) {
    return privateReply("このコマンドはZakkaryサーバーの管理者が利用できます。");
  }

  const { rest, defer, countRequests } = dependencies;
  defer((async () => {
    const [inquiries, requests, weekly] = await Promise.allSettled([
      Promise.resolve().then(() => env.INQUIRY_OPERATIONS?.countUntriagedInquiries()),
      Promise.resolve().then(countRequests),
      Promise.resolve().then(() => env.WEEKLY_REPORTS?.latestWeeklyReport()),
    ]);
    const inquiryCount = inquiries.status === "fulfilled" ? inquiries.value : undefined;
    const requestCount = requests.status === "fulfilled" ? requests.value : undefined;
    const weeklyReport = weekly.status === "fulfilled" ? weekly.value : undefined;
    const requestLink = new URL("/requests", env.WEB_BASE_URL);
    const content = [
      `**${ZAKKARY_BOT_NAME}**`,
      `**未受付の問い合わせ** ${inquiryCount === undefined ? "取得できませんでした" : `${number(inquiryCount)}件`} · [問い合わせ管理](${ZAKKARY_SUPPORT_URL})`,
      `**確認待ちの機能要望** ${requestCount === undefined ? "取得できませんでした" : `${number(requestCount)}件`} · [要望一覧](${requestLink})`,
      weeklyReport ? `**最新の週次レポート** [${weeklyReport.start}〜${weeklyReport.end}](${weeklyReport.url})` :
        `**最新の週次レポート** ${weeklyReport === null ? "配信済みレポートなし" : "取得できませんでした"} · [分析画面](${ZAKKARY_ANALYTICS_URL})`,
    ].join("\n");
    try {
      await rest.editOriginalResponse(interaction.token, { content, allowed_mentions: { parse: [] } });
    } catch {
      console.warn("zakkary_ops_response_failed");
    }
  })());
  return { type: 5, data: { flags: 64 } };
}
