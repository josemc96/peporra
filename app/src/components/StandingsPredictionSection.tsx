import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { List, Text } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';

import { standingsPredictionsApi } from '@/api/standingsPredictions';
import { colors } from '@/config/theme';

const PHASE_LABELS: Record<'ida' | 'vuelta', string> = { ida: 'Ida (J19)', vuelta: 'Vuelta (J38)' };

// El backend ya solo revela cada fase una vez bloqueada (ver getGroupStandingsPredictions
// en standingsPrediction.controller.ts) — aquí no hace falta repetir esa lógica, basta con
// filtrar por el usuario del perfil sobre lo que llegue.
export function StandingsPredictionSection({ groupId, userId, season }: {
  groupId: string; userId: string; season: string;
}) {
  const { data } = useQuery({
    queryKey: ['group-standings-predictions', groupId, season],
    queryFn: () => standingsPredictionsApi.getGroupPredictions(groupId, season),
    enabled: !!groupId && !!season,
    staleTime: 5 * 60 * 1000,
  });

  const mine = useMemo(
    () => (data ?? []).filter((p) => p.user._id === userId).sort((a, b) => a.phase.localeCompare(b.phase)),
    [data, userId]
  );

  if (mine.length === 0) {
    return (
      <Text variant="bodyMedium" style={styles.empty}>
        Sin predicción de clasificación todavía (o aún no revelada).
      </Text>
    );
  }

  return (
    <View style={styles.list}>
      {mine.map((pred) => (
        <List.Accordion
          key={pred.phase}
          title={`Predicción ${PHASE_LABELS[pred.phase]}`}
          description={`${pred.livePoints} pts ahora mismo`}
          style={styles.accordion}
          titleStyle={styles.accordionTitle}
          descriptionStyle={styles.accordionDescription}
        >
          {[...pred.predictedTable].sort((a, b) => a.position - b.position).map((row) => (
            <View key={row.position} style={styles.row}>
              <Text variant="bodySmall" style={styles.pos}>{row.position}.</Text>
              <Text variant="bodySmall" style={styles.team} numberOfLines={1}>{row.team}</Text>
            </View>
          ))}
        </List.Accordion>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { opacity: 0.45, fontStyle: 'italic', textAlign: 'center', paddingVertical: 16, paddingHorizontal: 20 },
  list: { marginHorizontal: 20, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface },
  accordion: { backgroundColor: colors.surface },
  accordionTitle: { fontWeight: '600' },
  accordionDescription: { opacity: 0.6 },
  row: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  pos: { width: 24, opacity: 0.5, fontWeight: '700' },
  team: { flex: 1 },
});
