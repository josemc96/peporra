import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Divider,
  List,
  Surface,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { cardsApi, CardKey, CARD_LABELS, CARD_DESCRIPTIONS, CARD_EMOJI, CardDeal, CardPlay } from '@/api/cards';
import { predictionsApi, Match } from '@/api/predictions';
import { groupsApi, GroupMember } from '@/api/groups';
import { ApiError } from '@/api/client';
import { useAuth } from '@/context/AuthContext';

// Cards that need the user to pick a match (same matchday, before kickoff)
const NEEDS_MATCH: CardKey[] = ['la_mina', 'el_autobus', 'el_doblete', 'la_roja', 'la_lesion', 'rueda_prensa', 'me_la_juego', 'el_espia', 'el_var', 'espejo', 'comodin', 'borracho'];
// Cards that need a rival picked
const NEEDS_RIVAL: CardKey[] = ['la_roja', 'la_lesion', 'rueda_prensa', 'la_aficion', 'borracho', 'reto'];
// Cards that need a finished match
const NEEDS_FINISHED_MATCH: CardKey[] = [];

// Describe dónde/a quién se jugó una carta, en vez de un genérico "carta jugada" — se usa
// tanto en el mensaje de éxito justo al jugarla como en la nota persistente al volver a
// entrar en la pantalla ("ya jugaste esta carta").
function formatPlayLocation(params: {
  card: CardKey;
  matchLabel?: string | null;
  rivalAlias?: string | null;
  secondAlias?: string | null;
  amount?: number | null;
}): string | null {
  const { card, matchLabel, rivalAlias, secondAlias, amount } = params;
  if (card === 'dupla') {
    return rivalAlias && secondAlias ? `Entre ${rivalAlias} y ${secondAlias}` : null;
  }
  const parts: string[] = [];
  if (matchLabel) parts.push(matchLabel);
  if (rivalAlias) {
    if (card === 'la_aficion') parts.push(`Apoyando a ${rivalAlias}`);
    else if (card === 'reto') parts.push(`Retando a ${rivalAlias}${amount != null ? ` por ${amount} pts` : ''}`);
    else parts.push(`A ${rivalAlias}`);
  } else if (card === 'me_la_juego' && amount != null) {
    parts.push(`Apostando ${amount} pts`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

// ── Match picker list ───────────────────────────────────────────────────────

function MatchPicker({
  matches,
  selectedId,
  onSelect,
}: {
  matches: Match[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.pickerBox}>
      {matches.map((m) => (
        <List.Item
          key={m._id}
          title={`${m.homeTeam} vs ${m.awayTeam}`}
          description={new Date(m.startTime).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}
          onPress={() => onSelect(m._id)}
          right={() => selectedId === m._id ? <List.Icon icon="check-circle" color={theme.colors.primary} /> : null}
          style={selectedId === m._id ? { backgroundColor: theme.colors.primaryContainer, borderRadius: 8 } : undefined}
        />
      ))}
    </View>
  );
}

// ── Rival picker list ───────────────────────────────────────────────────────

function RivalPicker({
  members,
  selectedId,
  onSelect,
  excludeId,
}: {
  members: GroupMember[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  excludeId: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.pickerBox}>
      {members.filter((m) => m._id !== excludeId).map((m) => (
        <List.Item
          key={m._id}
          title={m.alias}
          description={m.email}
          onPress={() => onSelect(m._id)}
          right={() => selectedId === m._id ? <List.Icon icon="check-circle" color={theme.colors.primary} /> : null}
          style={selectedId === m._id ? { backgroundColor: theme.colors.primaryContainer, borderRadius: 8 } : undefined}
        />
      ))}
    </View>
  );
}

// ── Main screen ─────────────────────────────────────────────────────────────

export default function CardPlayScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { season, matchday } = useLocalSearchParams<{ season: string; matchday: string }>();
  const { user } = useAuth();
  const theme = useTheme();
  const qc = useQueryClient();

  const matchdayNum = parseInt(matchday ?? '1', 10);

  // Inputs
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [selectedRivalId, setSelectedRivalId] = useState<string | null>(null);
  const [selectedSecondUserId, setSelectedSecondUserId] = useState<string | null>(null);
  const [betAmount, setBetAmount] = useState('');
  const [retoAmount, setRetoAmount] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // ── Data fetches ──────────────────────────────────────────────────────────

  const { data: dealData, isLoading: dealLoading } = useQuery({
    queryKey: ['my-deal', groupId, season, matchday],
    queryFn: () => cardsApi.getMyDeal(groupId, season, matchdayNum),
    enabled: !!groupId && !!season && !!matchday,
  });

  const deal = dealData?.deal ?? null;
  const play = dealData?.play ?? null;
  const card = deal?.card ?? null;

  const needsMatch = card ? NEEDS_MATCH.includes(card) : false;
  const needsRival = card ? NEEDS_RIVAL.includes(card) : false;
  const needsFinished = card ? NEEDS_FINISHED_MATCH.includes(card) : false;

  // Sin filtrar por fecha/estado — hace falta tanto para elegir partido (mientras la carta
  // sigue pendiente) como para resolver en qué partido se jugó ya una carta (puede haber
  // empezado o terminado para cuando se vuelve a esta pantalla).
  const { data: matchdayMatchesData } = useQuery({
    queryKey: ['matches-matchday', season, matchdayNum],
    queryFn: () => predictionsApi.listMatches(season).then((ms) =>
      ms.filter((m) => m.competition === 'la_liga' && m.matchday === matchdayNum)
    ),
    enabled: !!season && needsMatch,
  });
  const matchdayMatches = matchdayMatchesData ?? [];
  const availableMatches = matchdayMatches.filter((m) =>
    needsFinished ? m.status === 'finished' : new Date() < new Date(m.startTime)
  );

  const { data: groupData } = useQuery({
    queryKey: ['group-detail', groupId],
    queryFn: () => groupsApi.get(groupId),
    enabled: !!groupId && !!deal && (needsRival || card === 'mimo' || card === 'dupla' || !!deal.mimicked),
  });

  const { data: cardConfig } = useQuery({
    queryKey: ['card-config', groupId, season],
    queryFn: () => cardsApi.getConfig(groupId, season),
    enabled: card === 'me_la_juego' && deal?.status === 'pending',
  });

  const melaLimit = cardConfig?.config?.melaJuegoLimit ?? 5;

  // ── Unlock mutation ───────────────────────────────────────────────────────

  const { mutate: unlock, isPending: unlocking } = useMutation({
    mutationFn: () => {
      if (!deal) throw new Error('Sin carta');
      return cardsApi.unlockCard(groupId, deal._id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-deal', groupId, season, matchday] });
    },
    onError: (e) => {
      setErrorMsg(e instanceof ApiError ? e.message : 'Error al desbloquear la carta');
    },
  });

  // ── Mimo: elegir a ciegas a quién copiar ────────────────────────────────────

  const { mutate: revealMimic, isPending: revealingMimic } = useMutation({
    mutationFn: () => {
      if (!deal || !selectedRivalId) throw new Error('Elige un rival');
      return cardsApi.revealMimic(groupId, deal._id, selectedRivalId);
    },
    onSuccess: () => {
      setSelectedRivalId(null);
      qc.invalidateQueries({ queryKey: ['my-deal', groupId, season, matchday] });
    },
    onError: (e) => {
      setErrorMsg(e instanceof ApiError ? e.message : 'Error al copiar la carta');
    },
  });

  // ── Play mutation ─────────────────────────────────────────────────────────

  const { mutate: playCard, isPending: playing } = useMutation({
    mutationFn: () => {
      if (!deal) throw new Error('Sin carta');
      const body: Parameters<typeof cardsApi.playCard>[1] = { dealId: deal._id };
      if (selectedMatchId) body.matchId = selectedMatchId;
      if (selectedRivalId) body.targetUserId = selectedRivalId;

      if (card === 'me_la_juego') body.params = { amount: parseInt(betAmount, 10) };
      if (card === 'dupla' && selectedSecondUserId) body.params = { secondUserId: selectedSecondUserId };
      if (card === 'reto' && retoAmount != null) body.params = { amount: retoAmount };

      return cardsApi.playCard(groupId, body);
    },
    onSuccess: () => {
      const matchLabel = selectedMatch ? `${selectedMatch.homeTeam} vs ${selectedMatch.awayTeam}` : null;
      const rivalAlias = selectedRivalId ? (groupData?.members.find((m) => m._id === selectedRivalId)?.alias ?? null) : null;
      const secondAlias = selectedSecondUserId ? (groupData?.members.find((m) => m._id === selectedSecondUserId)?.alias ?? null) : null;
      const amount = card === 'me_la_juego' ? parseInt(betAmount, 10) : card === 'reto' ? retoAmount : null;
      const location = card ? formatPlayLocation({ card, matchLabel, rivalAlias, secondAlias, amount }) : null;
      setSuccessMsg(location ? `Carta jugada: ${location}` : 'Carta jugada con éxito');
      setErrorMsg(null);
      qc.invalidateQueries({ queryKey: ['my-deal', groupId, season, matchday] });
    },
    onError: (e) => {
      setErrorMsg(e instanceof ApiError ? e.message : 'Error al jugar la carta');
    },
  });

  // ── Can play validation ───────────────────────────────────────────────────

  function canPlay(): boolean {
    if (!card || !deal || deal.status !== 'pending') return false;
    if (needsMatch && !selectedMatchId) return false;
    if (needsRival && !selectedRivalId) return false;
    if (card === 'el_var') return !!selectedMatchId;
    if (card === 'me_la_juego') {
      const n = parseInt(betAmount, 10);
      return !!selectedMatchId && !isNaN(n) && n >= 1 && n <= melaLimit && n % 2 === 0;
    }
    if (card === 'rueda_prensa') return !!selectedMatchId && !!selectedRivalId;
    if (card === 'el_espia') return !!selectedMatchId;
    if (card === 'dupla') {
      return !!selectedRivalId && !!selectedSecondUserId && selectedRivalId !== selectedSecondUserId;
    }
    if (card === 'reto') return !!selectedRivalId && retoAmount != null;
    return true;
  }

  // ── Render helpers ────────────────────────────────────────────────────────

  const selectedMatch = availableMatches.find((m) => m._id === selectedMatchId);
  const mimicSourceAlias = deal?.mimicSource
    ? groupData?.members.find((m) => m._id === deal.mimicSource)?.alias
    : undefined;

  // Dónde se jugó ya esta carta (para la nota persistente al volver a entrar) — se resuelve
  // a partir del CardPlay guardado, no del estado local del formulario (que se pierde al
  // salir de la pantalla).
  const playedMatch = play?.targetMatch ? matchdayMatches.find((m) => m._id === play.targetMatch) : undefined;
  const playedRivalAlias = play?.targetUser ? groupData?.members.find((m) => m._id === play.targetUser)?.alias ?? null : null;
  const playedSecondAlias = play?.params?.secondUserId
    ? groupData?.members.find((m) => m._id === play.params?.secondUserId)?.alias ?? null
    : null;
  const playedLocation = card && play
    ? formatPlayLocation({
        card,
        matchLabel: playedMatch ? `${playedMatch.homeTeam} vs ${playedMatch.awayTeam}` : null,
        rivalAlias: playedRivalAlias,
        secondAlias: playedSecondAlias,
        amount: play.params?.amount ?? null,
      })
    : null;

  if (dealLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!deal) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.container}>
        <View style={styles.centered}>
          <Text variant="bodyLarge" style={{ opacity: 0.5 }}>
            Sin carta en J{matchdayNum}
          </Text>
          <Text variant="bodySmall" style={{ opacity: 0.4, marginTop: 8, textAlign: 'center' }}>
            Las cartas se reparten automáticamente antes de cada jornada.
          </Text>
        </View>
      </ScrollView>
    );
  }

  const statusColor = deal.status === 'played'
    ? theme.colors.primary
    : deal.status === 'expired'
      ? theme.colors.onSurfaceDisabled
      : deal.status === 'locked'
        ? theme.colors.secondary
        : theme.colors.onSurface;

  const statusLabel =
    deal.status === 'played' ? 'Jugada'
    : deal.status === 'expired' ? 'Expirada'
    : deal.status === 'locked' ? 'Bloqueada'
    : 'Sin jugar';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.container}>
      {/* ── Card display ── */}
      {deal.status === 'locked' ? (
        <Surface style={[styles.cardSurface, styles.lockedSurface]} elevation={3}>
          <Text style={styles.cardEmoji}>🔒</Text>
          <Text variant="headlineSmall" style={styles.cardName}>Carta bloqueada</Text>
          <Text variant="bodyMedium" style={styles.cardDesc}>
            Tienes una carta para la jornada {matchdayNum}. Desbloqueala para ver qué carta es y poder jugarla antes del último partido.
          </Text>
          <View style={styles.statusRow}>
            <Text variant="labelMedium" style={{ color: statusColor }}>● {statusLabel}</Text>
            <Text variant="labelSmall" style={{ opacity: 0.5 }}>J{matchdayNum}</Text>
          </View>
        </Surface>
      ) : (
        <Surface style={styles.cardSurface} elevation={3}>
          <Text style={styles.cardEmoji}>{CARD_EMOJI[deal.card]}</Text>
          <Text variant="headlineSmall" style={styles.cardName}>{CARD_LABELS[deal.card]}</Text>
          <Text variant="bodyMedium" style={styles.cardDesc}>{CARD_DESCRIPTIONS[deal.card]}</Text>
          {deal.mimicked && (
            <Text variant="labelMedium" style={{ color: theme.colors.secondary }}>
              🎭 Copiada con Mimo{mimicSourceAlias ? ` de ${mimicSourceAlias}` : ''}
            </Text>
          )}
          <View style={styles.statusRow}>
            <Text variant="labelMedium" style={{ color: statusColor }}>● {statusLabel}</Text>
            <Text variant="labelSmall" style={{ opacity: 0.5 }}>J{matchdayNum}</Text>
          </View>
        </Surface>
      )}

      {/* ── Locked: unlock button ── */}
      {deal.status === 'locked' && (
        <>
          {errorMsg && (
            <Text variant="bodySmall" style={{ color: theme.colors.error, textAlign: 'center' }}>{errorMsg}</Text>
          )}
          <Button
            mode="contained"
            icon="lock-open"
            onPress={() => { setErrorMsg(null); unlock(); }}
            loading={unlocking}
            disabled={unlocking}
            style={styles.playBtn}
          >
            Desbloquear carta
          </Button>
        </>
      )}

      {/* ── Already played / expired ── */}
      {deal.status === 'played' && (
        <Text variant="bodyMedium" style={styles.playedNote}>
          Ya jugaste esta carta para la jornada {matchdayNum}.
          {playedLocation ? ` ${playedLocation}` : ''}
        </Text>
      )}
      {deal.status === 'expired' && (
        <Text variant="bodyMedium" style={[styles.playedNote, { color: theme.colors.onSurfaceDisabled }]}>
          Se pasó el plazo para jugar esta carta sin que la jugaras.
        </Text>
      )}

      {successMsg && (
        <Text variant="bodyMedium" style={[styles.playedNote, { color: theme.colors.primary }]}>
          ✓ {successMsg}
        </Text>
      )}

      {/* ── Mimo: elige a ciegas a quién copiar ── */}
      {deal.status === 'pending' && !successMsg && card === 'mimo' && (
        <>
          <Text variant="titleSmall" style={styles.sectionTitle}>
            Elige un rival a ciegas — copiarás su carta, sea la que sea
          </Text>
          {!groupData ? <ActivityIndicator style={{ marginTop: 8 }} /> : (
            <RivalPicker
              members={groupData.members}
              selectedId={selectedRivalId}
              onSelect={setSelectedRivalId}
              excludeId={user?.id ?? ''}
            />
          )}

          {errorMsg && (
            <Text variant="bodySmall" style={{ color: theme.colors.error, marginTop: 4 }}>{errorMsg}</Text>
          )}

          <Button
            mode="contained"
            icon="drama-masks"
            onPress={() => { setErrorMsg(null); revealMimic(); }}
            loading={revealingMimic}
            disabled={revealingMimic || !selectedRivalId}
            style={styles.playBtn}
          >
            Copiar carta
          </Button>
        </>
      )}

      {/* ── Play form (only si ya se resolvió a una carta real) ── */}
      {deal.status === 'pending' && !successMsg && card !== 'mimo' && (
        <>
          {/* Dupla: 2 jugadores (pueden ser 2 rivales, no hace falta ser uno de los dos) */}
          {card === 'dupla' && (
            <>
              <Text variant="bodySmall" style={{ opacity: 0.6, marginBottom: 4 }}>
                Al acabar la jornada, los dos quedarán con la media de sus puntos.
              </Text>
              <Text variant="titleSmall" style={styles.sectionTitle}>Jugador 1</Text>
              {!groupData ? <ActivityIndicator style={{ marginTop: 8 }} /> : (
                <RivalPicker
                  members={groupData.members}
                  selectedId={selectedRivalId}
                  onSelect={setSelectedRivalId}
                  excludeId={selectedSecondUserId ?? ''}
                />
              )}
              <Text variant="titleSmall" style={[styles.sectionTitle, { marginTop: 8 }]}>Jugador 2</Text>
              {!groupData ? <ActivityIndicator style={{ marginTop: 8 }} /> : (
                <RivalPicker
                  members={groupData.members}
                  selectedId={selectedSecondUserId}
                  onSelect={setSelectedSecondUserId}
                  excludeId={selectedRivalId ?? ''}
                />
              )}
              <Divider style={styles.divider} />
            </>
          )}

          {/* Rival picker */}
          {needsRival && (
            <>
              <Text variant="titleSmall" style={styles.sectionTitle}>
                {card === 'la_aficion' ? 'Apoya a...' : card === 'el_var' ? 'Rival a corregir' : card === 'reto' ? 'Reta a...' : 'Rival objetivo'}
              </Text>
              {!groupData ? <ActivityIndicator style={{ marginTop: 8 }} /> : (
                <RivalPicker
                  members={groupData.members}
                  selectedId={selectedRivalId}
                  onSelect={setSelectedRivalId}
                  excludeId={user?.id ?? ''}
                />
              )}
              <Divider style={styles.divider} />
            </>
          )}

          {/* Reto: cuánto te juegas (no es optativo para el rival — en cuanto se juega la
              carta, el reto queda en marcha) */}
          {card === 'reto' && (
            <>
              <Text variant="titleSmall" style={styles.sectionTitle}>¿Cuánto te juegas?</Text>
              <View style={styles.retoAmountRow}>
                {[2, 3, 4].map((n) => (
                  <Button
                    key={n}
                    mode={retoAmount === n ? 'contained' : 'outlined'}
                    onPress={() => setRetoAmount(n)}
                    style={styles.retoAmountBtn}
                  >
                    {n} pts
                  </Button>
                ))}
              </View>
              <Divider style={styles.divider} />
            </>
          )}

          {/* Match picker */}
          {needsMatch && (
            <>
              <Text variant="titleSmall" style={styles.sectionTitle}>
                {needsFinished ? 'Partido a revisar (terminado)' : card === 'el_espia' ? 'Partido a espiar' : 'Partido objetivo'}
              </Text>
              {availableMatches.length === 0 ? (
                <Text style={{ opacity: 0.5 }}>
                  {needsFinished
                    ? 'Sin partidos terminados en esta jornada.'
                    : 'Sin partidos disponibles (todos han comenzado o la jornada no ha llegado).'}
                </Text>
              ) : (
                <MatchPicker
                  matches={availableMatches}
                  selectedId={selectedMatchId}
                  onSelect={(id) => setSelectedMatchId(id)}
                />
              )}
              <Divider style={styles.divider} />
            </>
          )}

          {/* me_la_juego: bet amount */}
          {card === 'me_la_juego' && selectedMatchId && (
            <>
              <Text variant="titleSmall" style={styles.sectionTitle}>Apuesta (par, máx. {melaLimit} pts)</Text>
              <TextInput
                label="Puntos a apostar"
                value={betAmount}
                onChangeText={setBetAmount}
                keyboardType="numeric"
                mode="outlined"
                dense
                placeholder={`2 – ${melaLimit}`}
              />
              {betAmount !== '' && !isNaN(parseInt(betAmount, 10)) && parseInt(betAmount, 10) % 2 !== 0 && (
                <Text variant="bodySmall" style={{ color: theme.colors.error, marginTop: 4 }}>
                  Solo se admiten números pares
                </Text>
              )}
              <Divider style={styles.divider} />
            </>
          )}

          {/* el_espia: se juega directamente, sin previsualizar antes — verás las
              predicciones de la peña para este partido después, desde Predicciones. */}
          {card === 'el_espia' && selectedMatchId && (
            <>
              <Text variant="bodySmall" style={{ opacity: 0.6, marginBottom: 8 }}>
                Verás las predicciones de tus rivales para este partido después de jugar la carta.
              </Text>
              <Divider style={styles.divider} />
            </>
          )}

          {/* Error */}
          {errorMsg && (
            <Text variant="bodySmall" style={{ color: theme.colors.error, marginTop: 4 }}>{errorMsg}</Text>
          )}

          {/* Play button */}
          <Button
            mode="contained"
            icon="cards-playing"
            onPress={() => { setErrorMsg(null); playCard(); }}
            loading={playing}
            disabled={playing || !canPlay()}
            style={styles.playBtn}
          >
            Jugar carta
          </Button>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  cardSurface: { borderRadius: 16, padding: 20, alignItems: 'center', gap: 6 },
  retoAmountRow: { flexDirection: 'row', gap: 8 },
  retoAmountBtn: { flex: 1 },
  lockedSurface: { opacity: 0.85 },
  cardEmoji: { fontSize: 48 },
  cardName: { fontWeight: '700', textAlign: 'center' },
  cardDesc: { textAlign: 'center', opacity: 0.7 },
  statusRow: { flexDirection: 'row', gap: 16, alignItems: 'center', marginTop: 4 },
  playedNote: { textAlign: 'center', opacity: 0.7, marginVertical: 4 },
  sectionTitle: { fontWeight: '600', marginTop: 4 },
  divider: { marginVertical: 8 },
  pickerBox: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#1F2540', borderRadius: 8, overflow: 'hidden' },
  playBtn: { marginTop: 8 },
});
