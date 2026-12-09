import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Surface, Text } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';

import { cardsApi, CardDealStatus, CARD_EMOJI, CARD_LABELS, CardKey } from '@/api/cards';
import { groupsApi } from '@/api/groups';
import { useAuth } from '@/context/AuthContext';
import { colors } from '@/config/theme';

type Deal = { user: string; card: CardKey; status: CardDealStatus; targetUser?: string };

// Cuántas veces le ha tocado cada carta a `uid` (repartida, jugada o no) y el % sobre su
// total — usado tanto para el perfil que se está viendo como, en comparación, para quien
// está mirando (si no es la misma persona).
function countsByCard(deals: Deal[], uid: string): { counts: Map<CardKey, number>; total: number } {
  const own = deals.filter((d) => d.user === uid);
  const counts = new Map<CardKey, number>();
  for (const d of own) counts.set(d.card, (counts.get(d.card) ?? 0) + 1);
  return { counts, total: own.length };
}

// Vista "Cartas" del perfil de usuario — todo referido a la persona que se está viendo:
// qué carta juega más, a quién le ha lanzado más cartas (de las que apuntan a un rival:
// Roja/Lesión/rueda de prensa/La Afición/Reto...), y el desglose de cuántas veces le ha
// tocado cada carta repartida (jugada o no) con el % sobre su total — y, si quien mira no
// es la misma persona, su propio desglose al lado para comparar. Un único fetch de
// /cards/stats por grupo+temporada basta para cualquier perfil que se abra.
export function CardStatsSection({ groupId, userId, season }: {
  groupId: string; userId: string; season: string;
}) {
  const { user: viewer } = useAuth();
  const viewerId = viewer?.id;
  const isOwnProfile = !!viewerId && viewerId === userId;

  const { data: statsData, isLoading } = useQuery({
    queryKey: ['card-stats', groupId, season],
    queryFn: () => cardsApi.getCardStats(groupId, season),
    enabled: !!groupId && !!season,
    staleTime: 5 * 60 * 1000,
  });

  const { data: groupDetail } = useQuery({
    queryKey: ['group-detail', groupId],
    queryFn: () => groupsApi.get(groupId),
    enabled: !!groupId,
    staleTime: 5 * 60 * 1000,
  });

  const aliasById = useMemo(() => {
    const map = new Map<string, string>();
    groupDetail?.members.forEach((m) => map.set(m._id, m.alias));
    return map;
  }, [groupDetail]);

  const deals = useMemo(() => statsData?.deals ?? [], [statsData]);

  const { mostPlayedCard, topTarget, personal } = useMemo(() => {
    const myDeals = deals.filter((d) => d.user === userId);
    const myPlayedDeals = myDeals.filter((d) => d.status === 'played');

    const cardCounts = new Map<CardKey, number>();
    for (const d of myPlayedDeals) cardCounts.set(d.card, (cardCounts.get(d.card) ?? 0) + 1);
    let mostPlayedCard: { card: CardKey; count: number } | null = null;
    for (const [card, count] of cardCounts) {
      if (!mostPlayedCard || count > mostPlayedCard.count) mostPlayedCard = { card, count };
    }

    const targetCounts = new Map<string, number>();
    for (const d of myPlayedDeals) {
      if (!d.targetUser) continue;
      targetCounts.set(d.targetUser, (targetCounts.get(d.targetUser) ?? 0) + 1);
    }
    let topTarget: { userId: string; count: number } | null = null;
    for (const [uid, count] of targetCounts) {
      if (!topTarget || count > topTarget.count) topTarget = { userId: uid, count };
    }

    const profile = countsByCard(deals, userId);
    const comparing = !isOwnProfile && viewerId ? countsByCard(deals, viewerId) : null;

    const cards = new Set<CardKey>([...profile.counts.keys(), ...(comparing?.counts.keys() ?? [])]);
    const personal = Array.from(cards).map((card) => {
      const count = profile.counts.get(card) ?? 0;
      const pct = profile.total > 0 ? Math.round((count / profile.total) * 100) : 0;
      const myCount = comparing?.counts.get(card) ?? 0;
      const myPct = comparing && comparing.total > 0 ? Math.round((myCount / comparing.total) * 100) : 0;
      return { card, count, pct, myCount, myPct };
    }).sort((a, b) => b.count - a.count || b.myCount - a.myCount);

    return { mostPlayedCard, topTarget, personal };
  }, [deals, userId, viewerId, isOwnProfile]);

  if (isLoading) return <ActivityIndicator style={{ marginTop: 24 }} />;

  if (deals.length === 0) {
    return (
      <Text variant="bodyMedium" style={styles.empty}>
        Sin cartas repartidas en esta peña todavía.
      </Text>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.groupStatsRow}>
        {mostPlayedCard && (
          <Surface style={styles.groupStatCard} elevation={1}>
            <Text variant="labelSmall" style={styles.groupStatLabel}>Su carta más jugada</Text>
            <Text variant="titleMedium" style={styles.groupStatValue}>
              {CARD_EMOJI[mostPlayedCard.card]} {CARD_LABELS[mostPlayedCard.card]}
            </Text>
            <Text variant="labelSmall" style={styles.groupStatSub}>{mostPlayedCard.count} veces</Text>
          </Surface>
        )}
        {topTarget && (
          <Surface style={styles.groupStatCard} elevation={1}>
            <Text variant="labelSmall" style={styles.groupStatLabel}>Víctima favorita</Text>
            <Text variant="titleMedium" style={styles.groupStatValue}>
              {aliasById.get(topTarget.userId) ?? '?'}
            </Text>
            <Text variant="labelSmall" style={styles.groupStatSub}>{topTarget.count} veces</Text>
          </Surface>
        )}
      </View>

      <Text variant="titleSmall" style={styles.title}>
        {isOwnProfile ? 'Cartas que te han tocado' : 'Cartas que le han tocado'}
      </Text>
      {personal.length === 0 ? (
        <Text variant="bodySmall" style={styles.empty}>Todavía no le ha tocado ninguna carta.</Text>
      ) : (
        <View style={styles.personalList}>
          {personal.map(({ card, count, pct, myCount, myPct }) => (
            <View key={card} style={styles.personalRow}>
              <Text variant="bodyMedium" style={styles.personalCardLabel}>
                {CARD_EMOJI[card]} {CARD_LABELS[card]}
              </Text>
              <View style={styles.personalBarTrack}>
                <View style={[styles.personalBarFill, { width: `${pct}%` }]} />
              </View>
              <Text variant="labelSmall" style={styles.personalPct}>{count}x · {pct}%</Text>
              {!isOwnProfile && (
                <>
                  <View style={[styles.personalBarTrack, styles.compareBarTrack]}>
                    <View style={[styles.personalBarFill, styles.compareBarFill, { width: `${myPct}%` }]} />
                  </View>
                  <Text variant="labelSmall" style={[styles.personalPct, styles.compareLabel]}>
                    Tú: {myCount}x · {myPct}%
                  </Text>
                </>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14, paddingHorizontal: 20 },
  empty: { opacity: 0.45, fontStyle: 'italic', textAlign: 'center', paddingVertical: 16, paddingHorizontal: 20 },
  groupStatsRow: { flexDirection: 'row', gap: 10 },
  groupStatCard: { flex: 1, borderRadius: 12, padding: 14, gap: 2, alignItems: 'center' },
  groupStatLabel: { opacity: 0.5 },
  groupStatValue: { fontWeight: '700', textAlign: 'center' },
  groupStatSub: { opacity: 0.45 },
  title: { fontWeight: '700', opacity: 0.7 },
  personalList: { gap: 10 },
  personalRow: { gap: 4 },
  personalCardLabel: { fontWeight: '600' },
  personalBarTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  personalBarFill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
  personalPct: { opacity: 0.5 },
  compareBarTrack: { marginTop: 2, opacity: 0.8 },
  compareBarFill: { backgroundColor: colors.gold },
  compareLabel: { opacity: 0.45, marginTop: 1 },
});
