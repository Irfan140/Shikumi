# Installation

Shikumi runs on [Bun](https://bun.sh/). Install Bun 1.0 or later and check that your shell can find it.

```bash
bun --version
```

## Install the CLI

Install [the Shikumi package](https://www.npmjs.com/package/@irfan140/shikumi) globally so you can launch it from any project.

```bash
bun add -g @irfan140/shikumi
```

```bash
shikumi --help
```

If the command is missing, run `bun pm bin -g` and add the printed directory to your shell’s `PATH`.

## Run from source

Use this route if you want to work on the harness or try changes on the development branch.

```bash
git clone https://github.com/Irfan140/Shikumi.git
cd Shikumi
bun install
bun run dev
```

From the repository root, replace `shikumi` in these docs with `bun run dev`. For example, `bun run dev setup` opens the provider wizard.

## Verify a checkout

```bash
bun run typecheck
bun run lint
bun run build
```

The build produces `dist/index.js`. To preview this documentation locally, run `bun run docs:dev` and open the local URL printed by Vite.

[Start your first session](#/docs/quick-start).
