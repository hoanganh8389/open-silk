// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 (ADR-0014 D3) — an app command plugged into the core CLI.
export const commands = {
  'hello say': {
    describe: 'echo the words back with the app folder',
    run: async ({ args, app }) => {
      if (!args.length) throw Object.assign(new Error('nothing to say'), { code: 'HELLO_EMPTY', remedy: 'bizcity hello say <words>' });
      return { said: args.join(' '), app };
    },
  },
};
