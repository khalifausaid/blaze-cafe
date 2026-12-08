import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';

export default function IndexRoute() {
  const [destination, setDestination] = useState<'/(tabs)' | '/login' | null>(null);
  useEffect(() => { void SecureStore.getItemAsync('blaze.customer.token').then(token => setDestination(token ? '/(tabs)' : '/login')); }, []);
  if (destination) return <Redirect href={destination} />;
  return <View style={{ flex: 1, backgroundColor: '#090909', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#7187ff" /></View>;
}
