import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

const periods = { today: 'Today', week: 'This week', month: 'This month', all: 'All time' };
type Period = keyof typeof periods;
type History = {
  counts: Record<Exclude<Period, 'all'>, number>;
  deliveries: {
    id: string;
    orderNumber: string;
    deliveredAt: string | null;
    durationMinutes: number | null;
  }[];
  hasMore: boolean;
};

const date = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit',
});

function Action({ label, press, selected }: {
  label: string;
  press: () => void;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={press}
      style={[styles.button, selected && styles.selected]}>
      <Text style={styles.title}>{label}</Text>
    </Pressable>
  );
}

export default function DeliveryHistory({ request }: { request: (path: string) => Promise<History> }) {
  const [period, setPeriod] = useState<Period>('all');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    request: typeof request;
    period: Period;
    page: number;
    revision: number;
    data: History | null;
  }>();

  useEffect(() => {
    let current = true;
    const query = { request, period, page, revision };
    request(`/rider/history?period=${period}&page=${page}`)
      .then(result => {
        if (!result.counts || !Array.isArray(result.deliveries)) throw new Error('Invalid history');
        if (current) setResult({ ...query, data: result });
      })
      .catch(() => { if (current) setResult({ ...query, data: null }); });
    return () => { current = false; };
  }, [request, period, page, revision]);

  const refresh = () => {
    setPage(1);
    setRevision(value => value + 1);
  };
  if (result?.request !== request || result.period !== period || result.page !== page || result.revision !== revision) {
    return <ActivityIndicator accessibilityLabel="Loading deliveries" color="#72D6A1" />;
  }
  const { data } = result;
  if (!data) return <Action label="History unavailable · Retry" press={refresh} />;

  const times = data.deliveries.map(row => row.durationMinutes).filter(value => value !== null);
  const average = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  return (
    <View style={styles.stack}>
      <Text style={styles.detail}>Completed deliveries · India time · Weeks start Monday</Text>
      <View style={styles.controls}>
        {(Object.keys(periods) as Period[]).map(key => (
          <Action
            key={key}
            label={key === 'all' ? periods.all : `${periods[key]} · ${data.counts[key]}`}
            selected={key === period}
            press={() => { setPeriod(key); setPage(1); }}
          />
        ))}
      </View>
      {average !== null && (
        <Text style={styles.average}>
          Average pickup to delivery · {average} min ({times.length} timed on this page)
        </Text>
      )}
      {!data.deliveries.length && <Text style={styles.detail}>No completed deliveries in this period.</Text>}
      {data.deliveries.map(row => (
        <View key={row.id} style={styles.row}>
          <Text style={styles.title}>Order {row.orderNumber}</Text>
          <Text style={styles.detail}>
            {row.deliveredAt ? date.format(new Date(row.deliveredAt)) : 'Date unavailable'}
            {' · '}{row.durationMinutes === null ? 'Duration unavailable' : `${row.durationMinutes} min`}
          </Text>
        </View>
      ))}
      <View style={styles.controls}>
        {page > 1 && <Action label="Newer" press={() => setPage(page - 1)} />}
        <Action label="Refresh" press={refresh} />
        {data.hasMore && <Action label="Older" press={() => setPage(page + 1)} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { maxWidth:'100%', paddingVertical:10, minHeight: 46, justifyContent: 'center', backgroundColor: '#2b414d', borderRadius: 12, paddingHorizontal: 12 },
  selected: { backgroundColor: '#13745e' },
  title: { color: '#FAFAFC', fontWeight: '700' },
  detail: { color: '#C4C4CD', lineHeight: 21 },
  average: { color: '#72D6A1', fontWeight: '600' },
  row: { borderTopWidth: 1, borderTopColor: '#404047', paddingTop: 10, gap: 4 },
});
