module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    [
      // Injects .env values at build time: `import { DOG_API_BASE_URL } from '@env'`.
      // Types live in src/types/env.d.ts. Restart Metro with --reset-cache after editing .env.
      'module:react-native-dotenv',
      {
        moduleName: '@env',
        path: '.env',
        safe: false,
        allowUndefined: true,
      },
    ],
  ],
};
