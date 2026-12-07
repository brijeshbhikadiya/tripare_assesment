module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      // Build/dev tooling scripts run in Node, not React Native.
      files: ['scripts/**/*.js'],
      env: { node: true },
      rules: { 'no-bitwise': 'off', 'no-console': 'off' },
    },
    {
      files: ['*.ts', '*.tsx'],
      rules: {
        // Assessment rule: no `any` anywhere — use `unknown` + type guards.
        '@typescript-eslint/no-explicit-any': 'error',
        'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
        // `void promise()` marks an intentional fire-and-forget (errors handled inside).
        'no-void': 'off',
      },
    },
  ],
};
