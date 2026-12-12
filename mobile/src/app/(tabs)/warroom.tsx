import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Divider, Input, Panel, Row, T } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { getBoard } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Campaign, FeedItem } from '@/lib/types';

const TREND = { up: '▲', down: '▼', flat: '■' } as const;

export default function WarRoomScreen() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    getBoard().then((b) => {
      setCampaigns(b.campaigns);
      setFeed(b.recent);
    });
  }, []);

  const totalReports = campaigns.reduce((n, c) => n + c.reports, 0);
  const totalAccounts = campaigns.reduce((n, c) => n + c.linked_accounts, 0);
  const filtered = q.trim()
    ? campaigns.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()))
    : campaigns;

  return (
    <Screen title="WAR ROOM" code="FILE 05 // THREAT BOARD">
      <View style={styles.counters}>
        <Counter label="Campaigns" value={campaigns.length} />
        <Counter label="Reports" value={totalReports} />
        <Counter label="Mule accts" value={totalAccounts} />
      </View>

      <Input value={q} onChangeText={setQ} placeholder="Search a number, URL, email or campaign…" />

      <Panel label="Active campaigns">
        {filtered.length === 0 && <T variant="small">No match on the board.</T>}
        {filtered.map((c, i) => (
          <View key={c.id}>
            {i > 0 && <Divider />}
            <Row
              title={c.name}
              subtitle={`${c.reports} reports · ${c.linked_accounts} linked accounts · ${timeAgo(c.last_seen)}`}
              right={
                <T variant="label" color={c.trend === 'up' ? Colors.red : Colors.textDim}>
                  {TREND[c.trend]}
                </T>
              }
            />
          </View>
        ))}
      </Panel>

      <Panel label="Live feed">
        {feed.map((f, i) => (
          <View key={f.id}>
            {i > 0 && <Divider />}
            <Row title={f.summary} subtitle={`${f.campaign} · ${timeAgo(f.at)}`} />
          </View>
        ))}
      </Panel>
    </Screen>
  );
}

function Counter({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.counter}>
      <T style={styles.counterValue}>{value}</T>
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
