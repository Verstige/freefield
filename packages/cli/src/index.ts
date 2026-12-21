#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, CommanderError, Option } from 'commander';

import { createFreeField } from '@freefield/core';

import {
  CommandFailure,
  adCreateCommand,
  adGetCommand,
  adRenderCommand,
  adsCommand,
  artifactsCommand,
  characterCreateCommand,
  characterSheetCommand,
  charactersCommand,
  generateCommand,
  jobCancelCommand,
  jobGetCommand,
  jobWaitCommand,
  jobsCommand,
  keysListCommand,
  keysRemoveCommand,
  keysSetCommand,
  keysValidateCommand,
  modelsCommand,
  projectAssembleCommand,
  projectCreateCommand,
  projectRenderCommand,
  projectsCommand,
  providersCommand,
  statsCommand,
  stylesCommand,
} from './commands.js';
import { formatError } from './format.js';

export function resolveDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.FREEFIELD_DATA_DIR;
  if (configured !== undefined && configured.trim().length > 0) {
    return configured;
  }
  return join(homedir(), '.freefield');
}

function packageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

export function buildProgram(): Command {
  const program = new Command();

  program
    .name('freefield')
    .description(
      'FreeField - a bring-your-own-key studio for AI video, imagery and anime.',
    )
    .version(packageVersion(), '--version, -V', 'Print the version and exit')
    .showHelpAfterError('(run `freefield --help` for usage)');

  program
    .command('models')
    .description('List the model catalogue')
    .option('--operation <operation>', 'Only models that support this operation')
    .option('--provider <provider>', 'Only models from this provider')
    .option('--anime', 'Only models tuned for anime')
    .option('--modality <image|video>', 'Only image or only video models')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await modelsCommand(api, options);
    });

  program
    .command('providers')
    .description('List the provider adapters and key status')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await providersCommand(api, options);
    });

  const keys = program.command('keys').description('Manage stored provider keys');

  keys
    .command('list')
    .description('List stored keys as redacted records')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await keysListCommand(api, options);
    });

  keys
    .command('set')
    .description('Store a provider key')
    .argument('<provider>', 'Provider id')
    .argument('[secret]', 'The key itself')
    .option('--stdin', 'Read the key from stdin instead of the argument')
    .action(async (provider: string, secret: string | undefined, options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await keysSetCommand(api, provider, secret, options.stdin === true);
    });

  keys
    .command('remove')
    .description('Delete a stored provider key')
    .argument('<provider>', 'Provider id')
    .action(async (provider: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await keysRemoveCommand(api, provider);
    });

  keys
    .command('validate')
    .description('Check a stored provider key against the provider')
    .argument('<provider>', 'Provider id')
    .action(async (provider: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await keysValidateCommand(api, provider);
    });

  program
    .command('generate')
    .description('Start one image or video generation')
    .requiredOption('--prompt <text>', 'What to generate')
    .option('--operation <operation>', 'Operation to run', 'image.generate')
    .option('--model <id>', 'Model id to use')
    .option('--fallback <ids>', 'Comma separated fallback model ids')
    .option('--duration <seconds>', 'Clip duration in seconds', Number.parseFloat)
    .option('--ratio <ratio>', 'Aspect ratio, for example 16:9')
    .option('--resolution <resolution>', 'Resolution, for example 1080p')
    .option('--seed <seed>', 'Seed', Number.parseInt)
    .option('--style <id>', 'Anime style preset id')
    .addOption(
      new Option('--intent <intent>', 'Bias model choice toward a kind of work').choices([
        'general',
        'anime',
      ]),
    )
    .option('--ref <path>', 'Reference image path, repeatable', collect, [])
    .option('--negative <text>', 'Negative prompt')
    .option('--camera-movement <movement>', 'Camera movement')
    .option('--camera-lens <lens>', 'Lens')
    .option('--camera-framing <framing>', 'Framing')
    .option('--extra <json>', 'Provider specific extras as a JSON object')
    .option('--label <text>', 'Label stored on the job')
    .option('--wait', 'Wait for the job to finish')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await generateCommand(api, options);
    });

  program
    .command('jobs')
    .description('List recent jobs')
    .option('--state <state>', 'Only jobs in this state')
    .option('--limit <count>', 'How many jobs to show', Number.parseInt)
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await jobsCommand(api, options);
    });

  const job = program.command('job').description('Work with one job');

  job
    .command('get')
    .description('Show one job with its artifacts')
    .argument('<id>', 'Job id')
    .action(async (id: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await jobGetCommand(api, id);
    });

  job
    .command('wait')
    .description('Wait for a job to finish and print the result')
    .argument('<id>', 'Job id')
    .action(async (id: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await jobWaitCommand(api, id);
    });

  job
    .command('cancel')
    .description('Cancel a running job')
    .argument('<id>', 'Job id')
    .action(async (id: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await jobCancelCommand(api, id);
    });

  program
    .command('artifacts')
    .description('List produced artifacts')
    .option('--limit <count>', 'How many artifacts to show', Number.parseInt)
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await artifactsCommand(api, options);
    });

  program
    .command('characters')
    .description('List the character identities this studio knows')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await charactersCommand(api, options);
    });

  const character = program.command('character').description('Work with characters');

  character
    .command('create')
    .description('Create a reusable character identity')
    .requiredOption('--name <name>', 'Character name')
    .requiredOption('--kind <kind>', 'human, anime, product or creature')
    .requiredOption('--description <text>', 'What the character looks like')
    .option('--style <id>', 'Anime style preset id')
    .option('--ref-artifact <id>', 'Reference artifact id, repeatable', collect, [])
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await characterCreateCommand(api, options);
    });

  character
    .command('sheet')
    .description('Render a character sheet across five angles')
    .argument('<id>', 'Character id')
    .requiredOption('--style <styleId>', 'Anime style preset id')
    .action(async (id: string, options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await characterSheetCommand(api, id, options.style);
    });

  program
    .command('projects')
    .description('List the projects this studio knows')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await projectsCommand(api, options);
    });

  const project = program.command('project').description('Work with projects');

  project
    .command('create')
    .description('Create a multi-shot project')
    .requiredOption('--title <title>', 'Project title')
    .option('--shot <prompt>', 'Shot prompt, repeatable', collect, [])
    .option('--ratio <ratio>', 'Aspect ratio, for example 16:9')
    .option('--resolution <resolution>', 'Resolution, for example 1080p')
    .option('--character <id>', 'Character id to condition every shot on')
    .option('--style <id>', 'Anime style preset id')
    .option('--model <id>', 'Model id to use')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await projectCreateCommand(api, options);
    });

  project
    .command('render')
    .description('Render every shot of a project')
    .argument('<id>', 'Project id')
    .action(async (id: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await projectRenderCommand(api, id);
    });

  project
    .command('assemble')
    .description('Stitch the rendered shots into one video file')
    .argument('<id>', 'Project id')
    .action(async (id: string) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await projectAssembleCommand(api, id);
    });

  program
    .command('ads')
    .description('List the ad campaigns this studio knows')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await adsCommand(api, options);
    });

  const ad = program.command('ad').description('Work with ad campaigns');

  ad
    .command('create')
    .description('Create an ad campaign from a product description and hook lines')
    .option('--name <name>', 'Campaign name')
    .requiredOption('--product <description>', 'What the campaign is selling')
    .requiredOption(
      '--variant <hook>',
      'Hook line, repeatable. Use "hook::angle" to give one variant its own angle',
      collect,
      [],
    )
    .option('--angle <angle>', 'Angle applied to every variant without its own')
    .option('--ref <path>', 'Product image path, repeatable', collect, [])
    .option('--ratio <ratio>', 'Aspect ratio, for example 9:16')
    .option('--style <id>', 'Anime style preset id')
    .option('--model <id>', 'Model id to use')
    .addOption(
      new Option('--mode <mode>', 'Render a still or a clip')
        .choices(['image', 'video'])
        .default('video'),
    )
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await adCreateCommand(api, options);
    });

  ad
    .command('render')
    .description('Render every variant of an ad campaign')
    .argument('<id>', 'Campaign id')
    .option('--json', 'Emit machine JSON')
    .action(async (id: string, options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await adRenderCommand(api, id, options);
    });

  ad
    .command('get')
    .description('Show one ad campaign with its variants and their state')
    .argument('<id>', 'Campaign id')
    .option('--json', 'Emit machine JSON')
    .action(async (id: string, options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await adGetCommand(api, id, options);
    });

  program
    .command('styles')
    .description('List the anime style presets')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await stylesCommand(api, options);
    });

  program
    .command('stats')
    .description('Report job counts, success rate and spend by provider')
    .option('--json', 'Emit machine JSON')
    .action(async (options) => {
      const api = await createFreeField({ dataDir: resolveDataDir() });
      await statsCommand(api, options);
    });

  return program;
}

export async function main(argv: readonly string[] = process.argv): Promise<void> {
  const program = buildProgram();
  program.exitOverride((error) => {
    throw error;
  });
  try {
    await program.parseAsync([...argv]);
  } catch (cause) {
    if (cause instanceof CommandFailure) {
      process.stderr.write(`${formatError(cause.error)}\n`);
      process.exitCode = 1;
      return;
    }
    if (cause instanceof CommanderError) {
      process.exitCode = cause.exitCode;
      return;
    }
    process.stderr.write(
      `unexpected: ${cause instanceof Error ? cause.message : String(cause)}\n`,
    );
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (invokedDirectly) {
  void main();
}
