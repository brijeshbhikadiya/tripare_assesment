/**
 * @format
 */

// Must stay first: starts the startup clock (src/perf/startup.ts).
import './src/perf/startup';
import { AppRegistry } from 'react-native';
import App from './src/App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
