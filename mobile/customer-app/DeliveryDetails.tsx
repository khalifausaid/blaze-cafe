import { useState, useEffect } from 'react';
import { Animated, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { coordinates, label, milestones, money, type Order, type Tracking } from './delivery';
import { Reveal } from './MenuArt';

function open(url: string) {
  void Linking.openURL(url).catch(() =>
    Alert.alert('Unable to open link', 'Check the available apps on this phone.'),
  );
}
const when = (time: string) => new Date(time).toLocaleString();

function RouteLine({ status, motion }: { status: string; motion: boolean }) {
  const [width, setWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(0));
  const stage = [
    'PLACED',
    'CONFIRMED',
    'PREPARING',
    'READY',
    'RIDER_ASSIGNED',
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
  ].indexOf(status);
  useEffect(() => {
    const target = Math.max(0, stage) / 7;
    if (!motion) {
      position.setValue(target);
      return;
    }
    const animation = Animated.timing(position, {
      toValue: target,
      duration: 620,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [stage, position, motion]);
  if (stage < 0) return null;
  return (
    <View accessible={false} style={s.route} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {Array.from({ length: 8 }, (_, i) => (
        <View key={i} style={[s.stop, i <= stage && { backgroundColor: '#85edbe' }]} />
      ))}
      <Animated.View
        style={[
          s.scooter,
          {
            transform: [
              {
                translateX: position.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, Math.max(0, width - 35)],
                }),
              },
            ],
          },
        ]}
      >
        <View style={s.box} />
        <View style={s.base} />
        <View style={s.stem} />
        <View style={[s.wheel, { left: 2 }]} />
        <View style={[s.wheel, { right: 1 }]} />
      </Animated.View>
    </View>
  );
}

export function Delivery({ order, data, motion }: { order: Order; data: Tracking; motion: boolean }) {
  const { address, rider, latestLocation: fix, orderStatus } = data;
  const point = coordinates(fix);
  const done = ['DELIVERED', 'CANCELLED', 'REJECTED'].includes(orderStatus);
  const phone = rider?.phone?.replace(/[^+0-9]/g, '');
  const events = milestones(data.statusHistory ?? []);
  return (
    <Reveal enabled={motion}>
      <View style={s.stack}>
        <View style={s.hero}>
          <Text style={s.kicker}>DELIVERY / #{order.orderNumber}</Text>
          <Text accessibilityLiveRegion="polite" style={s.head}>
            {label(orderStatus)}
          </Text>
          <RouteLine status={orderStatus} motion={motion} />
          {!!data.deliveryStatus && data.deliveryStatus !== orderStatus && (
            <Text style={s.body}>{label(data.deliveryStatus)}</Text>
          )}
          {data.deliveredAt && <Text style={s.body}>Delivered {when(data.deliveredAt)}</Text>}
        </View>
        <Text style={s.kicker}>DELIVERY ADDRESS</Text>
        <Text style={s.body}>
          {address
            ? [
                address.label,
                address.addressLine,
                address.landmark,
                address.city,
                address.state,
                address.postalCode,
              ]
                .filter(Boolean)
                .join(', ')
            : 'Address unavailable'}
        </Text>
        {!!address?.instructions && <Text style={s.note}>{address.instructions}</Text>}
        {!!order.specialInstructions && <Text style={s.note}>{order.specialInstructions}</Text>}
        <Text style={s.kicker}>DELIVERY PARTNER</Text>
        {rider ? (
          <>
            <Text style={s.body}>
              {[rider.name, rider.vehicleType, rider.vehicleNumber].filter(Boolean).join(' · ')}
            </Text>
            {!!phone && !done && (
              <Pressable
                accessibilityRole="button"
                style={s.action}
                onPress={() => open('tel:' + phone)}
              >
                <Text style={s.body}>Call rider · {rider.phone}</Text>
              </Pressable>
            )}
            {data.assignedAt && <Text style={s.note}>Assigned {when(data.assignedAt)}</Text>}
            {data.pickedUpAt && <Text style={s.note}>Picked up {when(data.pickedUpAt)}</Text>}
            {!done &&
              (point && fix ? (
                <>
                  <Text style={s.note}>
                    Last location · {when(fix.recordedAt)} · {point}
                  </Text>
                  <Pressable
                    accessibilityRole="link"
                    style={s.action}
                    onPress={() =>
                      open(
                        'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point),
                      )
                    }
                  >
                    <Text style={s.body}>Open last location in Maps ↗</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={s.note}>Waiting for a location update.</Text>
              ))}
          </>
        ) : (
          <Text style={s.note}>
            {done ? 'No rider details available.' : 'Waiting for a delivery partner.'}
          </Text>
        )}
        <Text style={s.kicker}>ORDER TIMELINE</Text>
        {events.map((event, i) => (
          <View key={i} style={s.event}>
            <View style={[s.dot, i === events.length - 1 && { backgroundColor: '#ff9976' }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.body}>{label(event.status)}</Text>
              <Text style={s.note}>{when(event.createdAt)}</Text>
            </View>
          </View>
        ))}
        <Text style={s.kicker}>YOUR BILL</Text>
        {order.items?.map((item, i) => (
          <Text key={i} style={s.body}>
            {item.quantity} × {item.productName} · {money(item.itemTotal)}
          </Text>
        ))}
        <Text style={s.note}>
          Subtotal {money(order.subtotal)} · Delivery {money(order.deliveryFee)} · Tax{' '}
          {money(order.taxAmount)}
        </Text>
        {Number(order.discount) > 0 && <Text style={s.note}>Discount −{money(order.discount)}</Text>}
        <Text style={s.body}>Total {money(order.totalAmount)}</Text>
        <Text style={s.note}>
          {label(order.paymentMethod)} · {label(order.paymentStatus)}
        </Text>
      </View>
    </Reveal>
  );
}
const s = StyleSheet.create({
  route: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 42 },
  stop: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#977e95' },
  scooter: { position: 'absolute', top: 1, left: 0, width: 35, height: 26 },
  wheel: {
    position: 'absolute',
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 3,
    borderColor: '#fff2d9',
    backgroundColor: '#382037',
  },
  box: {
    position: 'absolute',
    left: 2,
    top: 2,
    width: 14,
    height: 11,
    borderRadius: 3,
    backgroundColor: '#ffb96b',
  },
  base: {
    position: 'absolute',
    left: 1,
    top: 14,
    width: 30,
    height: 5,
    borderRadius: 4,
    backgroundColor: '#ff7957',
  },
  stem: {
    position: 'absolute',
    right: 6,
    top: 1,
    width: 4,
    height: 17,
    borderRadius: 2,
    backgroundColor: '#ff7957',
    transform: [{ rotate: '-15deg' }],
  },
  stack: { gap: 9 },
  hero: { backgroundColor: '#382037', padding: 16, borderRadius: 18, gap: 6 },
  head: { color: '#fff4ec', fontSize: 23, fontWeight: '900' },
  kicker: { color: '#ffad8c', fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 8 },
  body: { color: '#fff4ef', fontSize: 15, fontWeight: '700' },
  note: { color: '#cec6d4', fontSize: 14, lineHeight: 21 },
  action: { padding: 14, backgroundColor: '#423349', borderRadius: 14, minHeight: 48 },
  event: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dot: { marginTop: 4, width: 11, height: 11, borderRadius: 6, backgroundColor: '#76e2bb' },
});
