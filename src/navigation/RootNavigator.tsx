import { createNativeStackNavigator } from '@react-navigation/native-stack';

import type { RootStackParamList } from './types';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { BreedDetailScreen } from '../screens/BreedDetailScreen';
import { BreedListScreen } from '../screens/BreedListScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const SafeList = withErrorBoundary(BreedListScreen, 'Breed list');
const SafeDetail = withErrorBoundary(BreedDetailScreen, 'Breed details');

export function RootNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="BreedList" component={SafeList} options={{ title: 'Dog Breeds' }} />
      <Stack.Screen name="BreedDetail" component={SafeDetail} options={({ route }) => ({ title: route.params.name })} />
    </Stack.Navigator>
  );
}
