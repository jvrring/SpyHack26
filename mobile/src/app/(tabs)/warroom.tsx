import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Divider, Input, Panel, Row, T } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { getBoard, searchBoard } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Board, BoardMatch } from '@/lib/types';

const FEED_LIMIT = 10;

type SearchState =
  | { status: 'idle' }
  | { status: 'loading'; q: string }
  | { status: 'done'; q: string; matches: BoardMatch[] }
  | { status: 'error'; q: string; message: string };

function errMsg(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Couldn't reach the Station";
}

export default function WarRoomScreen() {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });
  const searchSeq = useRef(0);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getBoard()
      .then((b) => {
        if (!cancelled) setBoard(b);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(errMsg(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Runs on first focus (mount) and every time the tab is focused again.
  useFocusEffect(load);

  const runSearch = useCallback(() => {
    const query = q.trim();
    if (!query) return;
    const seq = ++searchSeq.current;
    setSearch({ status: 'loading', q: query });
    searchBoard(query)
      .then((r) => {
        if (seq === searchSeq.current) setSearch({ status: 'done', q: query, matches: r.matches ?? [] });
      })
      .catch((e: unknown) => {
        if (seq === searchSeq.current) setSearch({ status: 'error', q: query, message: errMsg(e) });
      });
  }, [q]);

  const onChangeQ = (text: string) => {
    setQ(text);
    if (!text.trim()) {
      searchSeq.current++; // drop any in-flight search
      setSearch({ status: 'idle' });
    }
  };

  const totals = board?.totals;
  const campaigns = board?.campaigns ?? [];
  const recent = (board?.recent ?? []).slice(0, FEED_LIMIT);

  return (
    <Screen title="WAR ROOM" code="FILE 05 // THREAT BOARD">
      <View style={styles.counters}>
        <Counter label="Campaigns" value={totals?.campaigns} />
        <Counter label="Reports" value={totals?.reports} />
        <Counter label="Indicators" value={totals?.indicators} />
      </View>

      <Input
        value={q}
        onChangeText={onChangeQ}
        onSubmitEditing={runSearch}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Search a number, URL, email or campaign…"
      />

      {search.status !== 'idle' && (
        <Panel label="Search results">
          {search.status === 'loading' && <ActivityIndicator color={Colors.red} />}
          {search.status === 'error' && (
            <>
              <T variant="small" color={Colors.red}>
                {search.message}
              </T>
              <Button title="Retry" variant="ghost" onPress={runSearch} />
            </>
          )}
          {search.status === 'done' && search.matches.length === 0 && (
            <T variant="small">No match on the board.</T>
          )}
          {search.status === 'done' &&
            search.matches.map((m, i) => (
              <View key={`${m.campaign}|${m.indicator}|${i}`}>
                {i > 0 && <Divider />}
                <Row
                  title={`${m.campaign} · ${m.indicator}`}
                  subtitle={`${m.report_count} ${m.report_count === 1 ? 'report' : 'reports'}`}
                />
              </View>
            ))}
        </Panel>
      )}

      {error && (
        <Panel label="Lost contact">
          <T variant="small" color={Colors.red}>
            {error}
          </T>
          <Button title="Retry" variant="ghost" onPress={load} loading={loading} />
        </Panel>
      )}

      {!board && loading && !error && (
        <Panel label="Active campaigns">
          <ActivityIndicator color={Colors.red} />
        </Panel>
      )}

      {board && (
        <>
          <Panel label="Active campaigns">
            {campaigns.length === 0 && <T variant="small">No campaigns on the board yet.</T>}
            {campaigns.map((c, i) => (
              <View key={c.id}>
                {i > 0 && <Divider />}
                <Row
                  title={c.name}
                  subtitle={`${c.reports} reports · ${c.indicator_count} indicators · ${
                    c.last_seen ? timeAgo(c.last_seen) : 'no recent activity'
                  }`}
                  right={
                    c.live ? (
                      <T variant="label" color={Colors.red}>
                        ● LIVE
                      </T>
                    ) : undefined
                  }
                />
              </View>
            ))}
          </Panel>

          <Panel label="Live feed">
            {recent.length === 0 && <T variant="small">Nothing reported yet.</T>}
            {recent.map((f, i) => (
              <View key={f.id}>
                {i > 0 && <Divider />}
                <Row title={f.indicator} subtitle={`${f.campaign} · ${timeAgo(f.reported_at)}`} />
              </View>
            ))}
          </Panel>
        </>
      )}
    </Screen>
  );
}

function Counter({ label, value }: { label: string; value: number | undefined }) {
  return (
    <View style={styles.counter}>
      <T style={styles.counterValue}>{value ?? '—'}</T>
      <T variant="label">{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  counters: { flexDirection: 'row', gap: Spacing.two },
  counter: {
    flex: 1,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.three,
    alignItems: 'center',
    gap: 2,
  },
  counterValue: { fontFamily: Fonts.monoBold, fontSize: 24, color: Colors.red },
});
