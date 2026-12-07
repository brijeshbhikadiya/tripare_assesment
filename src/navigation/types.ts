import type { MaterialTopTabScreenProps } from '@react-navigation/material-top-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  BreedList: undefined;
  BreedDetail: { breedId: string; name: string };
};

export type DetailTabParamList = {
  Overview: { breedId: string };
  Traits: { breedId: string };
  Gallery: { breedId: string };
};

export type RootScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
export type DetailTabProps<T extends keyof DetailTabParamList> = MaterialTopTabScreenProps<DetailTabParamList, T>;

// Makes useNavigation()/Link type-safe app-wide without passing generics everywhere.
declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
