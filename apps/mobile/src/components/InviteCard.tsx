/**
 * "Bring a friend" at the end of the Friends page (referral programme, 0082).
 *
 * The offer, a key that shares the player's code, and how far along each friend they
 * brought is. Renders nothing until the server has answered with the programme switched
 * on, so an old server or a failed fetch leaves the page as it is without it.
 */

import { useEffect } from "react";
import { Share, Text, View } from "react-native";
import { HomePiece } from "./HomePiece";
import { Slab } from "./Slab";
import { WhiteKey } from "./WhiteKey";
import { useReferrals } from "../store/referralStore";
import { useFriends } from "../store/friendsStore";
import { useProfile } from "../store/profileStore";
import { cardRows, friendShareMessage, promoLastDay } from "../lib/referrals";
import { friendInviteUrl } from "../lib/inviteLinks";
import { tapLight } from "../lib/haptics";
import { font, palette } from "../theme";
import { useLocale, useT } from "../i18n";

/** Quieter words on violet. */
const SOFT = "#D5CCFF";

export function InviteCard({ scale }: { scale: number }) {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  const data = useReferrals((s) => s.data);
  const myCode = useFriends((s) => s.myCode);
  const displayName = useProfile((s) => s.displayName);

  useEffect(() => {
    void useFriends.getState().loadMyCode();
  }, []);

  if (!data || !data.config.enabled) return null;
  const { inviterCoins, inviteeCoins, gamesRequired } = data.config;
  const rows = cardRows(data, t);
  const promoUntil = promoLastDay(data.config.promoEndsAt, locale);

  const onShare = async () => {
    if (!myCode) return;
    tapLight();
    try {
      await Share.share({ message: friendShareMessage(t, displayName, myCode, friendInviteUrl(myCode), true) });
    } catch {
      // dismissed, or nothing to share to
    }
  };

  const line = { fontFamily: font.medium, fontSize: 13 * scale, color: SOFT };
  return (
    <Slab rad={20} edge={5} tone="violet" faceStyle={{ padding: 12, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <HomePiece name="gift" width={80 * scale} style={{ marginVertical: -5, marginLeft: -4 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.display, fontSize: 17 * scale, color: palette.porcelain }}>
            {t("referral.cardTitle", { inviterCoins })}
          </Text>
          <Text maxFontSizeMultiplier={1.4} style={line}>
            {t("referral.cardRule", { inviteeCoins, games: gamesRequired })}
          </Text>
          {/* The limited-time promo (0092): the amounts above are already the promo's. */}
          {promoUntil ? (
            <Text maxFontSizeMultiplier={1.4} style={{ ...line, fontFamily: font.semibold, color: "#FFD868" }}>
              {t("referral.promoUntil", { date: promoUntil })}
            </Text>
          ) : null}
        </View>
      </View>
      {myCode ? <WhiteKey height={49 * scale} rad={14} edge={5} textSize={16 * scale} label={t("referral.shareCode", { code: myCode })} onPress={() => void onShare()} /> : null}
      {rows.length === 0 ? (
        <Text maxFontSizeMultiplier={1.4} style={{ ...line, paddingHorizontal: 4 }}>
          {t("referral.empty")}
        </Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingHorizontal: 4 }}>
          {rows.map((row) => (
            <Text key={row.id} maxFontSizeMultiplier={1.4} style={line}>
              <Text style={{ fontFamily: font.semibold, color: palette.porcelain }}>{row.name}</Text>
              {"  "}
              {row.status}
            </Text>
          ))}
        </View>
      )}
    </Slab>
  );
}
