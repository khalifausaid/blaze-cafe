import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';

export function RiderBanner({ online }: { online: boolean }) {
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let current = true;
    const disable = () => {
      progress.stopAnimation();
      progress.setValue(1);
    };
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce => {
      if (reduce) disable();
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!current || reduce) return;
      progress.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    }).catch(() => {});
    return () => { current = false; sub.remove(); disable(); };
  }, [online, progress]);

  return <View style={s.row}>
    <View style={s.copy}>
      <Text style={s.label}>DELIVERY DESK</Text>
      <Text style={s.title}>{online ? 'On shift' : 'Off shift'}</Text>
      <Text style={s.note}>{online ? 'Watching for new offers.' : 'Go online to receive offers.'}</Text>
    </View>
    <Animated.View accessible={false} style={[s.badge, {
      backgroundColor: online ? '#a1dfb8' : '#ffcd72',
      transform: [
        { perspective: 480 },
        { rotateY: progress.interpolate({ inputRange: [0,1], outputRange: ['-72deg','0deg'] }) },
        { rotate: '12deg' },
      ],
    }]}>
      <Text style={s.arrow}>{online ? '↗' : 'Ⅱ'}</Text>
    </Animated.View>
  </View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 8 },
  copy: { flex: 1, gap: 6 },
  label: { fontSize: 11, letterSpacing: 1.6, fontWeight: '900', color: '#ffcd72' },
  title: { fontSize: 30, fontWeight: '900', color: '#fff2dc' },
  note: { fontSize: 13, color: '#ffdec9' },
  badge: { width: 66, height: 66, borderRadius: 33, justifyContent: 'center', alignItems: 'center', boxShadow: '0px 5px 0px #9b4b25' },
  arrow: { color: '#2e150e', fontSize: 32, fontWeight: '900' },
});
