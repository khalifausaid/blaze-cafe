import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, useWindowDimensions, Animated, StyleSheet, Text, View } from 'react-native';

export function useMotion() {
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (current) setMotion(!reduce);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduce) =>
      setMotion(!reduce),
    );
    return () => {
      current = false;
      sub.remove();
    };
  }, []);
  return motion;
}

export function Reveal({
  children,
  enabled,
  index = 0,
}: React.PropsWithChildren<{ enabled: boolean; index?: number }>) {
  const [progress] = useState(() => new Animated.Value(enabled ? 0 : 1));
  useEffect(() => {
    if (!enabled || index >= 5) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const move = Animated.timing(progress, {
      toValue: 1,
      duration: 420,
      delay: index * 55,
      useNativeDriver: true,
      isInteraction: false,
    });
    move.start();
    return () => move.stop();
  }, [progress, enabled, index]);
  return (
    <Animated.View
      style={{
        opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
        transform: [
          { perspective: 850 },
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
          { rotateX: progress.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '0deg'] }) },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function MenuArt({ motion }: { motion: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!motion) return;
    const movement = Animated.spring(spin, {
      toValue: 1,
      useNativeDriver: true,
      friction: 9,
      tension: 55,
      isInteraction: false,
    });
    movement.start();
    return () => movement.stop();
  }, [motion, spin]);
  return (
    <View
      style={[
        styles.banner,
        width / fontScale < 355 && { flexDirection: 'column', alignItems: 'flex-start', gap: 14 },
      ]}
    >
      <View style={[styles.copy, width / fontScale < 355 && { flex: 0 }]}>
        <Text style={styles.kicker}>BLAZE KITCHEN</Text>
        <Text style={styles.heading}>Fresh food.{'\n'}Bold flavour.</Text>
      </View>
      <Animated.View
        accessible={false}
        style={[
          styles.crust,
          motion && {
            transform: [
              { perspective: 420 },
              { rotateX: spin.interpolate({ inputRange: [0, 1], outputRange: ['52deg', '22deg'] }) },
              { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['-65deg', '12deg'] }) },
            ],
          },
        ]}
      >
        <View style={styles.cheese}>
          {[0, 45, 90, 135].map((a) => (
            <View
              key={a}
              style={[styles.cut, { transform: [{ rotate: (a + 'deg') as `${number}deg` }] }]}
            />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = ((i + 0.5) * Math.PI) / 4;
            return (
              <View
                key={i}
                style={[
                  styles.tomato,
                  {
                    left: 39 + Math.cos(a) * 31,
                    top: 39 + Math.sin(a) * 31,
                  },
                ]}
              />
            );
          })}
          <View style={styles.leaf} />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#81263b',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#ab4352',
    padding: 17,
    minHeight: 157,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  copy: { flex: 1, zIndex: 2, paddingRight: 5 },
  kicker: { color: '#ffcb77', fontWeight: '900', fontSize: 11, letterSpacing: 2 },
  heading: { color: '#fff1d8', fontWeight: '900', fontSize: 25, letterSpacing: -0.8, marginTop: 7 },
  crust: {
    width: 119,
    height: 119,
    borderRadius: 60,
    backgroundColor: '#f09032',
    borderWidth: 4,
    borderColor: '#a74919',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 0,
    boxShadow: '0px 7px 0px #782e10, 0px 14px 16px #230c07',
  },
  cheese: {
    width: 99,
    height: 99,
    borderRadius: 50,
    borderWidth: 4,
    borderColor: '#cf471a',
    backgroundColor: '#ffcf5e',
  },
  cut: { width: 2, height: 91, backgroundColor: '#bf5e1d', position: 'absolute', left: 45 },
  tomato: {
    width: 15,
    height: 15,
    borderWidth: 2,
    borderColor: '#fa6226',
    borderRadius: 8,
    position: 'absolute',
    backgroundColor: '#bf2811',
  },
  leaf: {
    width: 13,
    height: 25,
    position: 'absolute',
    left: 42,
    top: 31,
    borderTopLeftRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: '#38602e',
    transform: [{ rotate: '34deg' }],
  },
});
